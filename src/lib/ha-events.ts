import type { Modal, ModalAction } from '@/context/ModalContext';
import type { Toast } from '@/context/ToastContext';
import type { NotificationAction, useNotifications } from '@/context/NotificationContext';
import { callHAService } from '@/lib/ha-service';

/**
 * Les trois événements Home Assistant que le dashboard écoute, et ce que chacun
 * affiche. Les hooks `useHA*` s'y abonnent ; le bac à sable des Outils de
 * développement passe par les mêmes fonctions pour son aperçu local, qui montre
 * donc exactement ce qu'afficherait l'événement.
 */
export const HA_EVENT_TYPES = {
  modal: 'ha_dashboard_modal',
  toast: 'ha_dashboard_toast',
  notification: 'ha_dashboard_notification',
  /** On sonne : l'écran d'appel de la caméra `camera` s'ouvre sur les dashboards ouverts. */
  doorbell: 'ha_dashboard_doorbell',
} as const;

/** Commun aux trois événements. */
export interface HAEventAudience {
  /** Comptes HA destinataires (id ou nom, casse ignorée). Absent : tous les écrans. */
  users?: string | string[];
}

/** L'événement vise-t-il ce compte ? Même règle que `_is_for` (`websocket.py`). */
export function isForUser(data: unknown, user: { id?: string; name?: string } | null | undefined): boolean {
  const users = (data as HAEventAudience | null | undefined)?.users;
  // Une liste vide (modèle qui ne désigne personne) n'est pas « tout le monde ».
  if (users === undefined || users === null || users === '') return true;
  const mine = [user?.id, user?.name].flatMap(v => (v ? [v.trim().toLowerCase()] : []));
  return (Array.isArray(users) ? users : [users]).some(u => mine.includes(String(u).trim().toLowerCase()));
}

export interface HAEventAction {
  label: string;
  /** Service complet, `domaine.service`. */
  service?: string;
  service_data?: Record<string, unknown>;
  variant?: 'default' | 'primary' | 'danger';
}

export interface HAModalEvent extends HAEventAudience {
  title?: string;
  content?: string;
  content_type?: 'markdown' | 'html' | 'plain';
  /** `screen` : tout l'écran, sans marge ni coins. */
  width?: 'sm' | 'md' | 'lg' | 'full' | 'screen';
  sound?: string | false;
  dismissible?: boolean;
  /** Se ferme seule après ce délai, même bloquante. Absent : reste affichée. */
  duration_ms?: number;
  actions?: HAEventAction[];
  /**
   * Ouvre une modale du dashboard à la place : `custom:<id>` (la référence de
   * son éditeur), l'id seul, ou son nom. Seuls `duration_ms` et `sound`
   * comptent alors.
   */
  panel?: string;
}

/** La modale du dashboard que désigne `panel` : référence `custom:<id>`, id, ou nom (casse ignorée). */
export function findPanel<P extends { id: string; name: string }>(ref: unknown, panels: P[]): P | undefined {
  const r = asText(ref)?.trim();
  if (!r) return undefined;
  const id = r.replace(/^custom:/, '');
  return panels.find(p => p.id === id) ?? panels.find(p => p.name.trim().toLowerCase() === r.toLowerCase());
}

export interface HAToastEvent extends HAEventAudience {
  title: string;
  description?: string;
  persistent?: boolean;
  duration_ms?: number;
  /** 'notification' | 'alert' | 'success' | 'warning', une URL, ou false pour couper */
  sound?: string | false;
  actions?: HAEventAction[];
}

export interface HANotificationEvent extends HAEventAudience {
  id?: string;
  title?: string;
  message?: string;
  content_type?: 'plain' | 'html' | 'markdown';
  level?: 'info' | 'success' | 'warning' | 'error';
  icon?: string;
  actions?: NotificationAction[];
  /** Retire la notification `id`, ou vide la liste si `id` est absent. */
  dismiss?: boolean;
}

/**
 * Un champ texte venu d'une automatisation.
 *
 * Home Assistant rend `{{ … }}` en **valeur native** : `{{ trigger.payload_json }}`
 * arrive comme objet, `{{ states('sensor.x') | float }}` comme nombre. Passé tel
 * quel à React, un objet est une erreur de rendu (« Objects are not valid as a
 * React child ») et la modale n'apparaissait jamais. On l'écrit en texte : un
 * objet ou une liste en JSON indenté, le reste par `String`. Vide, absent ou
 * `null` (variable sans valeur) : rien.
 */
export function asText(value: unknown): string | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'string') return value;
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value);
}

type Helpers = { callService: unknown };
type NotificationStore = Pick<ReturnType<typeof useNotifications>, 'notify' | 'dismiss' | 'dismissAll'>;

function eventActions(actions: HAEventAction[] | undefined, helpers: Helpers): ModalAction[] | undefined {
  return actions?.map(a => ({
    label: asText(a.label) ?? '',
    variant: a.variant ?? 'default',
    onClick: () => {
      const [domain, service, ...rest] = a.service?.split('.') ?? [];
      if (domain && service && rest.length === 0) callHAService(helpers, domain, service, {}, a.service_data);
    },
  }));
}

export function modalFromEvent(data: HAModalEvent, helpers: Helpers): Omit<Modal, 'id'> {
  const { content_type, width, sound, dismissible, actions } = data;
  const content = asText(data.content);
  // Un modèle `{{ … }}` peut rendre la durée en texte.
  const durationMs = Number(data.duration_ms);
  return {
    title: asText(data.title),
    content: content && content_type && content_type !== 'plain' ? { type: content_type, value: content } : content,
    width: width ?? 'md',
    sound: sound === undefined ? 'notification' : sound,
    dismissible: dismissible ?? true,
    durationMs: durationMs > 0 ? durationMs : undefined,
    actions: eventActions(actions, helpers),
  };
}

export function toastFromEvent(data: HAToastEvent, helpers: Helpers): Omit<Toast, 'id'> {
  const { persistent, duration_ms, sound, actions } = data;
  return {
    title: asText(data.title) ?? '',
    description: asText(data.description),
    persistent: persistent ?? false,
    durationMs: duration_ms ?? 5000,
    sound: sound === undefined ? 'notification' : sound,
    actions: eventActions(actions, helpers),
  };
}

export function applyNotificationEvent(data: HANotificationEvent | undefined, store: NotificationStore) {
  const { content_type, level, icon, actions, dismiss } = data ?? {};
  const id = asText(data?.id);
  const title = asText(data?.title);
  const message = asText(data?.message);

  if (dismiss) {
    if (id) store.dismiss(id);
    else store.dismissAll();
    return;
  }

  // Une notification sans texte n'a rien à montrer : l'ignorer vaut mieux
  // qu'une ligne vide impossible à interpréter dans le tiroir.
  if (!message && !title) return;

  store.notify({ id, title, message: message ?? '', content_type, level, icon, actions });
}
