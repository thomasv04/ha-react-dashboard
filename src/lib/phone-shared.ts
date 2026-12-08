import type { BehaviourSettings } from '@/context/ThemeContext';

/**
 * Réglages du téléphone communs à tous les téléphones : rangés côté serveur sous
 * l'appareil `phone` au lieu de celui de chaque téléphone. La sonnerie de la
 * sonnette (`doorbellAlert`) reste propre à chaque appareil.
 */
export const SHARED_PHONE_KEYS = ['phoneHomePage', 'phoneTabs', 'phoneActions', 'phoneHomeRules', 'phoneCameras', 'phoneDoorLock'] as const;

export type SharedPhoneKey = (typeof SHARED_PHONE_KEYS)[number];
export type SharedPhoneSettings = Partial<Pick<BehaviourSettings, SharedPhoneKey>>;

/** L'appareil sous lequel le serveur range les réglages communs. */
export const SHARED_PHONE_DEVICE = 'phone';

/**
 * Les réglages communs lus dans ce que le serveur renvoie. `behaviourSettings` :
 * la recopie sur tous les appareils (Paramètres → Région) y écrit le jeu complet
 * d'un appareil, dont on ne garde que les clés communes.
 */
export function pickSharedPhone(data: { behaviourSettings?: Partial<BehaviourSettings> } | undefined): SharedPhoneSettings {
  const src = data?.behaviourSettings ?? {};
  const out: SharedPhoneSettings = {};
  for (const k of SHARED_PHONE_KEYS) if (src[k] !== undefined) Object.assign(out, { [k]: src[k] });
  return out;
}

/** Les réglages communs que `next` modifie par rapport à `prev` (la vue fusionnée). */
export function sharedPhoneChanges(prev: BehaviourSettings, next: BehaviourSettings): SharedPhoneSettings {
  const out: SharedPhoneSettings = {};
  for (const k of SHARED_PHONE_KEYS) if (next[k] !== prev[k]) Object.assign(out, { [k]: next[k] });
  return out;
}
