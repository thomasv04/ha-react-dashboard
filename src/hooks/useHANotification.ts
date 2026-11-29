import { useNotifications } from '@/context/NotificationContext';
import { useHAEvent } from '@/hooks/useHAEvent';
import { HA_EVENT_TYPES, applyNotificationEvent, type HANotificationEvent } from '@/lib/ha-events';

/**
 * Subscribes to the custom HA event `ha_dashboard_notification` over the
 * existing WebSocket connection and files it in the dashboard's own
 * notification drawer (swipe down on the wall panel).
 *
 * Fire from an automation:
 *   action:
 *     - event: ha_dashboard_notification
 *       event_data:
 *         id: "update-2.3.0"        # optional — same id replaces, none = new entry
 *         title: "Mise à jour disponible"
 *         message: "Une nouvelle version est prête à être installée."
 *         content_type: plain       # plain | html (sanitised) | markdown (raw)
 *         level: info               # info | success | warning | error
 *         icon: Download            # lucide icon name
 *         actions:
 *           - label: "Installer"
 *             variant: primary
 *             service: hassio.addon_update
 *             service_data:
 *               addon: ha-react-dashboard
 *           - label: "Plus tard"
 *
 * Retract it the same way — `dismiss: true` with the id, or without an id to
 * clear the whole drawer:
 *     - event: ha_dashboard_notification
 *       event_data:
 *         id: "update-2.3.0"
 *         dismiss: true
 */

export function useHANotification() {
  const { notify, dismiss, dismissAll } = useNotifications();

  useHAEvent<HANotificationEvent>(HA_EVENT_TYPES.notification, data => applyNotificationEvent(data, { notify, dismiss, dismissAll }));
}
