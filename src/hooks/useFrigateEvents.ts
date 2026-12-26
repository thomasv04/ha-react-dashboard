import { useEffect, useState } from 'react';
import { useHass } from '@hakit/core';
import { parseEvents, type FrigateEvent } from '@/lib/frigate';

/** Une minute : un nouvel événement apparaît vite, sans harceler Frigate. */
const REFRESH_MS = 60_000;
/** Passé ce délai sans un mot, Frigate est dit injoignable. Plus court que l'intervalle : jamais deux demandes à la fois. */
const TIMEOUT_MS = 15_000;
/** Assez pour 12 vignettes et une chronologie par caméra. */
const DEFAULT_LIMIT = 50;

interface FrigateEventsState {
  events: FrigateEvent[];
  status: 'loading' | 'ready' | 'error';
}

/** Même liste : mêmes événements, mêmes fins — un événement en cours finit. */
const sameEvents = (a: FrigateEvent[], b: FrigateEvent[]) =>
  a.length === b.length && a.every((e, i) => e.id === b[i].id && e.end_time === b[i].end_time);

/**
 * Les événements des dernières `hours` heures, du plus récent au plus ancien.
 *
 * `instanceId` : l'identifiant de l'instance dans l'intégration Frigate,
 * `frigate` par défaut. `cameras` : noms Frigate séparés par des virgules ;
 * vide, toutes. Une chaîne et non une liste : stable d'un rendu à l'autre.
 */
export function useFrigateEvents({
  instanceId,
  cameras,
  hours,
  limit = DEFAULT_LIMIT,
  enabled = true,
}: {
  instanceId: string;
  cameras: string;
  hours: number;
  /** Nombre d'événements au plus : une journée d'une maison animée en compte des centaines. */
  limit?: number;
  /** `false` : la caméra ne vient pas de Frigate, rien à lui demander. */
  enabled?: boolean;
}): FrigateEventsState {
  const connection = useHass(s => s.connection);
  const [state, setState] = useState<FrigateEventsState>({ events: [], status: 'loading' });

  useEffect(() => {
    if (!enabled) return;
    if (!connection || typeof connection.sendMessagePromise !== 'function') {
      setState({ events: [], status: 'error' });
      return;
    }
    const names = cameras
      .split(',')
      .map(c => c.trim())
      .filter(Boolean);
    let alive = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const answer = connection.sendMessagePromise({
          type: 'frigate/events/get',
          instance_id: instanceId,
          ...(names.length > 0 && { cameras: names }),
          after: Math.floor(Date.now() / 1000) - hours * 3600,
          limit,
          // Pas de `decode_json` : des versions de l'intégration ne le connaissent pas et refusent
          // alors toute la demande (« not a valid option »). La réponse arrive en texte JSON, que
          // `parseEvents` lit.
        });
        // Une demande peut aussi rester sans réponse, ni refus : au-delà du délai, une réponse tardive ne compte plus.
        const raw = await Promise.race([
          answer,
          new Promise<never>((_, reject) => {
            timeout = setTimeout(() => reject(new Error('Frigate ne répond pas')), TIMEOUT_MS);
          }),
        ]);
        const events = parseEvents(raw);
        // Rien de neuf à la minute : la card et ses vignettes ne se re-rendent pas.
        if (alive) setState(s => (s.status === 'ready' && sameEvents(s.events, events) ? s : { events, status: 'ready' }));
      } catch {
        if (alive) setState(s => ({ events: s.events, status: 'error' }));
      } finally {
        clearTimeout(timeout);
      }
    };
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
      clearTimeout(timeout);
    };
  }, [connection, instanceId, cameras, hours, limit, enabled]);

  return state;
}
