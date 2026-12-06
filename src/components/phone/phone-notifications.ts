import { useCallback, useEffect, useMemo, useState } from 'react';
import { useHass } from '@hakit/core';
import { useNotifications, type DashboardNotification } from '@/context/NotificationContext';
import { callHAService } from '@/lib/ha-service';

/** `home` : les notifications du dashboard ; `system` : celles de Home Assistant. */
export type NotificationSource = 'home' | 'system';

export interface PhoneNotification extends DashboardNotification {
  source: NotificationSource;
}

/** Une notification persistante de HA, telle que `persistent_notification/subscribe` l'envoie. */
export interface PersistentNotification {
  notification_id: string;
  title?: string | null;
  message: string;
  created_at: string;
}

interface PersistentMessage {
  type: 'current' | 'added' | 'updated' | 'removed';
  notifications: Record<string, PersistentNotification>;
}

/** L'heure du dernier passage dans le centre : ce qui arrive après est « non lu ». */
const SEEN_KEY = 'ha-dashboard-notifications-seen';

/** Applique un message de l'abonnement : la liste complète d'abord, puis les changements. */
export function applyPersistent(prev: Record<string, PersistentNotification>, { type, notifications }: PersistentMessage) {
  if (type === 'current') return { ...notifications };
  const next = { ...prev };
  for (const [id, n] of Object.entries(notifications)) {
    if (type === 'removed') delete next[id];
    else next[id] = n;
  }
  return next;
}

/** Les deux sources en une liste, la plus récente en tête. */
export function mergeNotifications(home: DashboardNotification[], system: PersistentNotification[]): PhoneNotification[] {
  return [
    ...home.map(n => ({ ...n, source: 'home' as const })),
    ...system.map(n => ({
      id: `ha:${n.notification_id}`,
      title: n.title ?? undefined,
      message: n.message,
      created_at: n.created_at,
      source: 'system' as const,
    })),
  ].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

export const isUnread = (item: PhoneNotification, seen: number) => Date.parse(item.created_at) > seen;

/** Les notifications persistantes de HA, tenues à jour par le WebSocket. */
function usePersistentNotifications() {
  const connection = useHass(s => s.connection);
  const [byId, setById] = useState<Record<string, PersistentNotification>>({});
  useEffect(() => {
    if (!connection) return;
    let cancelled = false;
    let unsubscribe: (() => unknown) | undefined;
    connection
      .subscribeMessage<PersistentMessage>(msg => setById(prev => applyPersistent(prev, msg)), {
        type: 'persistent_notification/subscribe',
      })
      .then(unsub => {
        if (cancelled) unsub();
        else unsubscribe = unsub;
      });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [connection]);
  return useMemo(() => Object.values(byId), [byId]);
}

/**
 * Le centre de notifications du téléphone : celles du dashboard
 * (`ha_dashboard_notification`) et celles de Home Assistant, avec l'heure du
 * dernier passage pour compter les non lues.
 */
export function usePhoneNotifications() {
  const { notifications, dismiss } = useNotifications();
  const system = usePersistentNotifications();
  const helpers = useHass(s => s.helpers);
  const items = useMemo(() => mergeNotifications(notifications, system), [notifications, system]);
  const [seen, setSeen] = useState(() => Number(localStorage.getItem(SEEN_KEY)) || 0);

  const markSeen = useCallback(() => {
    const now = Date.now();
    localStorage.setItem(SEEN_KEY, String(now));
    setSeen(now);
  }, []);

  // Une notification de HA se retire dans HA : elle disparaît aussi des autres écrans.
  const remove = (item: PhoneNotification) =>
    item.source === 'system'
      ? callHAService(helpers, 'persistent_notification', 'dismiss', {}, { notification_id: item.id.slice('ha:'.length) })
      : dismiss(item.id);

  return { items, seen, unread: items.filter(n => isUnread(n, seen)).length, markSeen, remove };
}
