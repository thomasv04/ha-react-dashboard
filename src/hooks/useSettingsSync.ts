import { useEffect, useRef, useCallback } from 'react';
import { apiFetch } from '@/lib/api-base';

const DEVICE_ID_KEY = 'ha_dashboard_device_id';
// Réglages, pas de l'état temps réel : 4 s = ~21 k requêtes/jour sur une
// tablette murale allumée en permanence, pour une donnée qui bouge une fois
// par semaine. 15 s reste imperceptible pour la propagation multi-appareils.
const SYNC_INTERVAL_MS = 15_000;
const DEBOUNCE_MS = 3_500;

function getOrCreateDeviceId(): string {
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = crypto.randomUUID?.() ?? `device-${Date.now()}`;
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

/** Les réglages regroupés (`behaviourSettings`…) se comparent champ par champ ; une liste, en entier. */
const isGroup = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** `remote`, avec par-dessus ce que `local` a changé depuis `base`, la dernière version commune. */
export function mergeSettings<T extends object>(base: T, local: T, remote: T): T {
  const merged = { ...remote } as Record<string, unknown>;
  for (const [key, mine] of Object.entries(local)) {
    const before = (base as Record<string, unknown>)[key];
    if (same(mine, before)) continue;
    const theirs = merged[key];
    if (!isGroup(mine) || !isGroup(before) || !isGroup(theirs)) merged[key] = mine;
    else merged[key] = { ...theirs, ...Object.fromEntries(Object.entries(mine).filter(([k, v]) => !same(v, before[k]))) };
  }
  return merged as T;
}

/**
 * `fixedDeviceId` : un jeu partagé par plusieurs appareils (`phone`) au lieu de celui de cet appareil.
 * Renvoie l'envoi immédiat, pour qui va recharger la page avant la fin du délai : vrai une fois le serveur à jour.
 */
export function useSettingsSync<T extends object>(settings: T, onRemoteUpdate: (settings: T) => void, fixedDeviceId?: string) {
  const deviceId = useRef(fixedDeviceId ?? getOrCreateDeviceId());
  const lastRevisionRef = useRef<number>(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Track last pushed snapshot to avoid pushing unchanged data
  const lastPushedRef = useRef<string>('');
  // Track whether we've done the initial pull
  const initialPullDoneRef = useRef(false);
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  /**
   * Reprend la version du serveur si elle est plus récente. Ce qui a changé ici sans être encore envoyé est réappliqué
   * par-dessus : sinon le réglage de l'autre appareil effaçait celui-ci sans rien dire. `local` n'est lu qu'une fois la
   * réponse arrivée, pour ne pas perdre un choix fait pendant l'attente.
   */
  const pullFromServer = useCallback(
    async (local = () => settingsRef.current): Promise<T | undefined> => {
      try {
        const res = await apiFetch(`/api/settings/current?device_id=${deviceId.current}`);
        if (!res.ok) return;
        const { revision, data } = (await res.json()) as { revision?: number; data?: T };
        if (!data || revision === undefined || revision <= lastRevisionRef.current) return;
        const base = lastPushedRef.current;
        const merged = base ? mergeSettings(JSON.parse(base) as T, local(), data) : data;
        lastRevisionRef.current = revision;
        lastPushedRef.current = JSON.stringify(data);
        onRemoteUpdate(merged);
        return merged;
      } catch {
        // ignore network errors
      }
    },
    [onRemoteUpdate]
  );

  const pushToServer = useCallback(
    async (data: T): Promise<boolean> => {
      const send = async (next: T): Promise<number> => {
        const serialized = JSON.stringify(next);
        if (serialized === lastPushedRef.current) return 200;
        const res = await apiFetch('/api/settings/current', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            device_id: deviceId.current,
            data: next,
            expected_revision: lastRevisionRef.current,
          }),
        });
        if (res.ok) {
          const { revision } = (await res.json()) as { revision: number };
          lastRevisionRef.current = revision;
          lastPushedRef.current = serialized;
        }
        return res.status;
      };
      try {
        // Refusé parce qu'un autre appareil a écrit entre-temps : reprendre sa version, réappliquer la nôtre, renvoyer une fois.
        const atSend = settingsRef.current;
        let status = await send(data);
        if (status === 409) {
          const merged = await pullFromServer(() => mergeSettings(atSend, settingsRef.current, data));
          if (merged) status = await send(merged);
        }
        return status < 400;
      } catch {
        // network error — retry next debounce cycle
        return false;
      }
    },
    [pullFromServer]
  );

  // Initial pull on mount — load persisted settings from server
  useEffect(() => {
    if (initialPullDoneRef.current) return;
    initialPullDoneRef.current = true;
    pullFromServer();
  }, [pullFromServer]);

  // Debounce push local → server when settings change
  useEffect(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => pushToServer(settings), DEBOUNCE_MS);
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [settings, pushToServer]);

  // Poll server for changes from other devices
  useEffect(() => {
    syncIntervalRef.current = setInterval(() => void pullFromServer(), SYNC_INTERVAL_MS);
    return () => {
      if (syncIntervalRef.current) clearInterval(syncIntervalRef.current);
    };
  }, [pullFromServer]);

  return pushToServer;
}
