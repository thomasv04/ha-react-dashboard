import { readableState } from '@/i18n/translate-or';

/** Une zone de Home Assistant ramenée à « maison », « absent » ou à son propre nom. */
export function normalizeZone(zone: string | undefined): string {
  if (!zone) return 'unknown';
  const lower = zone.toLowerCase().trim();
  if (lower === 'home' || lower === 'maison' || lower === 'domicile') return 'home';
  if (lower === 'not_home' || lower === 'away') return 'away';
  return zone;
}

export function getZoneLabel(zone: string, t: (key: string) => string): string {
  const normalized = normalizeZone(zone);
  if (normalized === 'home') return t('widgets.person.home');
  if (normalized === 'away') return t('widgets.person.away');
  if (normalized === 'unknown') return '—';
  return readableState(zone, t);
}
