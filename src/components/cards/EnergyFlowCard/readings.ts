import { clamp } from '@/lib/utils';

/** Mesure d'un capteur, ou `null` s'il est absent, hors ligne ou sans valeur : jamais un zéro inventé. */
export function reading(state: string | undefined): number | null {
  const n = Number.parseFloat(state ?? '');
  return Number.isFinite(n) ? n : null;
}

/**
 * Autoconsommation : part de la consommation, en %, qui ne vient pas du réseau.
 * Sans les deux mesures, ou sans consommation, le taux n'a pas de sens — afficher
 * 100 % laissait croire à une autonomie parfaite alors qu'il n'y a rien à couvrir.
 */
export function selfUseRate(home: number | null, grid: number | null): number | null {
  if (home === null || grid === null || home <= 0) return null;
  return Math.round(clamp((home - Math.max(0, grid)) / home, 0, 1) * 100);
}
