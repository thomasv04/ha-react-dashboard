import { useHass } from '@hakit/core';
import { useToast } from '@/context/ToastContext';
import { useHAEvent } from '@/hooks/useHAEvent';
import { HA_EVENT_TYPES, toastFromEvent, type HAToastEvent } from '@/lib/ha-events';

/**
 * Subscribes to the custom HA event `ha_dashboard_toast` over the existing
 * WebSocket connection and displays a toast notification.
 *
 * Fire from an automation:
 *   action:
 *     - event: ha_dashboard_toast
 *       event_data:
 *         title: "Le courrier est arrivé !"
 *         description: "Capteur boîte aux lettres déclenché"
 *         persistent: true          # optional, default false
 *         duration_ms: 8000         # optional, default 5000
 *         actions:                  # optional list of action buttons
 *           - label: "Voir sonnette"
 *             service: "input_boolean.turn_on"
 *             service_data:
 *               entity_id: input_boolean.show_camera_sonnette
 *           - label: "Ignorer"
 */

export function useHAToast() {
  const { addToast } = useToast();
  const helpers = useHass(s => s.helpers);

  useHAEvent<HAToastEvent>(HA_EVENT_TYPES.toast, data => addToast(toastFromEvent(data, helpers)));
}
