import { useState, useEffect } from 'react';
import { useI18n } from '@/i18n';

/** Renvoyé quand l'horodatage a moins d'une minute — à traduire par l'appelant. */
export const JUST_NOW = '__justNow__';

/** Durée écoulée depuis `since` (ms), en forme courte dans la langue (`2j` en français, `2d` en anglais). */
export function relativeTime(since: number, language: string, now: number = Date.now()): string {
  const short = (value: number, unit: 'minute' | 'hour' | 'day') =>
    new Intl.NumberFormat(language, { style: 'unit', unit, unitDisplay: 'narrow' }).format(value);
  const diffMin = Math.floor((now - since) / 60_000);
  if (diffMin < 1) return JUST_NOW;
  if (diffMin < 60) return short(diffMin, 'minute');
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return short(diffH, 'hour');
  return short(Math.floor(diffH / 24), 'day');
}

/**
 * Durée écoulée depuis un horodatage ISO, réévaluée toutes les 30 s pour que
 * l'affichage ne fige pas. Sans horodatage, pas de minuteur : une card qui n'a
 * rien à dater ne se re-rend pas pour rien.
 */
export function useRelativeTime(isoTimestamp: string | undefined): string {
  const { language } = useI18n();
  const [, setTick] = useState(0);
  const active = !!isoTimestamp;
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setTick(t => t + 1), 30_000);
    return () => clearInterval(id);
  }, [active]);

  return isoTimestamp ? relativeTime(new Date(isoTimestamp).getTime(), language) : '';
}
