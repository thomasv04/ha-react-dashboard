import { Car, Cctv, Package, PawPrint, User, type LucideIcon } from 'lucide-react';
import { translateOr } from '@/i18n/translate-or';

/**
 * Événements Frigate, lus par l'intégration Frigate de Home Assistant :
 * `frigate/events/get` au WebSocket, vignettes et clips par son proxy.
 */

export interface FrigateEvent {
  id: string;
  /** Nom de la caméra côté Frigate (`entree`, pas `camera.entree`). */
  camera: string;
  label: string;
  /** Secondes depuis l'époque. */
  start_time: number;
  end_time?: number | null;
  has_clip?: boolean;
  /** Le nom reconnu (visage, plaque) ; un couple `[nom, score]` dans d'anciennes versions de Frigate. */
  sub_label?: string | [string, number] | null;
  /** `description` : la phrase de l'IA générative de Frigate (GenAI), quand elle est activée. */
  data?: { description?: string | null } | null;
}

/** Qui Frigate a reconnu (« Thomas »), ou rien. */
export function frigateWho(event: FrigateEvent): string | undefined {
  const sub = Array.isArray(event.sub_label) ? event.sub_label[0] : event.sub_label;
  return typeof sub === 'string' && sub.trim() ? sub.trim() : undefined;
}

/** Ce qui s'est passé, en une phrase : celle de GenAI, sinon qui a été reconnu, sinon l'étiquette. */
export function frigateTitle(t: (key: string) => string, event: FrigateEvent): string {
  const description = event.data?.description;
  return (typeof description === 'string' && description.trim()) || frigateWho(event) || frigateLabel(t, event.label);
}

/**
 * Vignette ou photo d'un événement, par le proxy de l'intégration ; son clip
 * se lit en HLS, par `RecordingVideo`.
 * Le chemin `notifications` ne demande pas de jeton : c'est celui des
 * notifications mobiles, et un `<img>` ne sait pas en porter.
 */
export const frigateMedia = (id: string, kind: 'thumbnail.jpg' | 'snapshot.jpg') =>
  `/api/frigate/notifications/${encodeURIComponent(id)}/${kind}`;

const LABEL_ICONS: Record<string, LucideIcon> = {
  person: User,
  package: Package,
  car: Car,
  dog: PawPrint,
  cat: PawPrint,
  animal: PawPrint,
};

/** L'icône d'une étiquette ; une caméra pour celles qui n'en ont pas. */
export const frigateIcon = (label: string): LucideIcon => LABEL_ICONS[label] ?? Cctv;

/** L'étiquette traduite (« Personne »), ou telle quelle si elle est inconnue. */
export const frigateLabel = (t: (key: string) => string, label: string) => translateOr(t, `widgets.camera_events.labels.${label}`, label);

/** Les étiquettes qui ont un compteur, dans l'ordre de l'Echo Show : personnes, puis colis, puis le reste. */
const COUNTED = ['person', 'package', 'car', 'animal', 'dog', 'cat'];

/** Combien d'événements par étiquette, les plus parlantes d'abord. */
export function countByLabel(events: FrigateEvent[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const e of events) counts.set(e.label, (counts.get(e.label) ?? 0) + 1);
  return [...counts].sort(([a, x], [b, y]) => {
    const ia = COUNTED.indexOf(a);
    const ib = COUNTED.indexOf(b);
    if (ia !== ib) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    return y - x;
  });
}

/** La réponse de `frigate/events/get` : une liste, ou sa forme JSON selon `decode_json`. */
export function parseEvents(raw: unknown): FrigateEvent[] {
  const list = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw;
  if (!Array.isArray(list)) return [];
  return list
    .filter((e): e is FrigateEvent => !!e && typeof e === 'object' && typeof e.id === 'string' && typeof e.start_time === 'number')
    .sort((a, b) => b.start_time - a.start_time);
}
