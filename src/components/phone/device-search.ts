/** Les domaines que la recherche du téléphone propose, dans l'ordre de leurs rubriques. */
export const SEARCH_DOMAINS = [
  'light',
  'switch',
  'cover',
  'fan',
  'climate',
  'lock',
  'media_player',
  'vacuum',
  'input_boolean',
  'scene',
  'script',
] as const;
export type SearchDomain = (typeof SEARCH_DOMAINS)[number];

/** Les domaines qu'un interrupteur pilote depuis la liste des résultats. */
export const TOGGLE_DOMAINS: readonly string[] = ['light', 'switch', 'fan', 'input_boolean'];

export interface SearchItem {
  id: string;
  name: string;
  area: string;
  domain: SearchDomain;
}

/** En minuscules, sans accents : « Lumière » se trouve en tapant « lumiere ». */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/**
 * Les appareils dont le nom, la pièce ou le domaine contiennent chaque mot
 * tapé (« lampe salon », « volet »), par rubrique dans l'ordre de
 * `SEARCH_DOMAINS`, puis par nom. `keywords` : les mots qui désignent un domaine
 * (« lampe lumière » pour `light`). Pure : vérifiable sans Home Assistant.
 */
export function searchDevices(items: SearchItem[], query: string, keywords: Record<string, string>): SearchItem[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return items
    .filter(item => {
      const text = fold(`${item.name} ${item.area} ${item.id} ${keywords[item.domain] ?? ''}`);
      return words.every(w => text.includes(w));
    })
    .sort((a, b) => SEARCH_DOMAINS.indexOf(a.domain) - SEARCH_DOMAINS.indexOf(b.domain) || a.name.localeCompare(b.name));
}

/** Les recherches récentes, la dernière en tête, sans doublon ; `max` au plus. */
export function pushRecent(recent: string[], query: string, max = 5): string[] {
  const q = query.trim();
  if (!q) return recent;
  return [q, ...recent.filter(r => fold(r) !== fold(q))].slice(0, max);
}
