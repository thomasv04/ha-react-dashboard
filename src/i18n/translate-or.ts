/**
 * `t(key)`, ou `fallback` quand la clé n'existe pas — `t` renvoie alors la clé
 * elle-même. Pour les valeurs venues de Home Assistant (une étiquette Frigate,
 * un mode de thermostat) : les connues sont traduites, les autres restent
 * lisibles telles quelles.
 */
export function translateOr(t: (key: string) => string, key: string, fallback: string): string {
  const text = t(key);
  return text === key ? readableState(fallback, t) : text;
}

/** HA n'a pas de valeur pour cette entité : hors ligne, ou pas encore connue. */
export const isMissingState = (state: string | undefined): boolean => state === 'unavailable' || state === 'unknown';

/**
 * Texte venu de Home Assistant, sans mot technique anglais : `unavailable` et
 * `unknown` deviennent « Indisponible » et « Inconnu », et l'unité collée
 * derrière (« unavailable°C ») part avec, elle ne mesure plus rien.
 */
export const readableState = (text: string, t: (key: string) => string): string =>
  text.replace(/\b(unavailable|unknown)\b(\s?(°[CF]?|%|[kM]?Wh?\b))?/g, (_, word: string) => t(`common.${word}`));
