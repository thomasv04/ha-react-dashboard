type Entities = Record<string, { state: string }>;

/** Les scènes et scripts de HA, candidats aux actions rapides, dans l'ordre de leur identifiant. */
export const quickActionIds = (entities: Entities) =>
  Object.keys(entities)
    .filter(id => (id.startsWith('scene.') || id.startsWith('script.')) && entities[id].state !== 'unavailable')
    .sort();

/** Depuis combien de temps, en minutes, heures ou jours entiers ; `null` : à l'instant, ou date illisible (`NaN`). */
export function sinceUnit(ms: number): { unit: 'minutes' | 'hours' | 'days'; count: number } | null {
  if (!Number.isFinite(ms)) return null;
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return null;
  if (minutes < 60) return { unit: 'minutes', count: minutes };
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? { unit: 'hours', count: hours } : { unit: 'days', count: Math.floor(hours / 24) };
}
