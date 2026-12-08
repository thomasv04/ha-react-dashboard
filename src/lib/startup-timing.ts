/**
 * Relevé du démarrage de cet écran, pour savoir où part le temps avant de
 * chercher à le raccourcir. Chaque jalon est noté une fois, en millisecondes
 * depuis le début du chargement de la page (`performance.now()`) :
 *
 * - `hass` : Home Assistant donne son état à la carte (mode carte) ;
 * - `card` : la carte est posée dans la vue ;
 * - `bundle` : le code du dashboard est chargé ;
 * - `widget` : la première card est affichée ;
 * - `config` : le serveur a répondu avec la disposition (le cache local a pu
 *   peindre avant).
 *
 * Un relevé complet (première card et config) est gardé avec les précédents
 * dans `localStorage`, et se lit dans les Outils de développement.
 */
export const STARTUP_MARKS = ['hass', 'card', 'bundle', 'widget', 'config'] as const;
export type StartupMark = (typeof STARTUP_MARKS)[number];

export interface StartupRun {
  /** Date du relevé (`Date.now()`). */
  at: number;
  marks: Partial<Record<StartupMark, number>>;
  /** Fin du chargement du document de la page, en ms ; absent si inconnu. */
  domReady?: number;
  /** La page a démarré sur le dashboard, pas sur une autre vue de Home Assistant. */
  cold: boolean;
  /** Le cache local de la disposition existait : il a pu peindre avant le serveur. */
  cached: boolean;
  /** Largeur × hauteur de l'écran. */
  viewport: string;
  /** Ouvert dans l'app compagnon de Home Assistant. */
  companion: boolean;
}

const STORAGE_KEY = 'hrd-startup-runs';
const KEPT = 10;
/** Au-delà, le dashboard a été ouvert depuis une autre vue de HA déjà chargée : ce n'est plus un démarrage. */
const COLD_LIMIT_MS = 30_000;

const marks: Partial<Record<StartupMark, number>> = {};
let cached = false;
let saved = false;

/** Note un jalon, la première fois seulement. */
export function markStartup(name: StartupMark, now = performance.now()): void {
  if (marks[name] !== undefined || saved) return;
  marks[name] = Math.round(now);
  if (marks.widget !== undefined && marks.config !== undefined) save();
}

/** Le cache local de la disposition a servi à peindre. */
export function markStartupCached(): void {
  cached = true;
}

function save() {
  saved = true;
  const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
  const run: StartupRun = {
    at: Date.now(),
    marks: { ...marks },
    domReady: nav ? Math.round(nav.domContentLoadedEventEnd) : undefined,
    cold: (marks.card ?? marks.bundle ?? 0) < COLD_LIMIT_MS,
    cached,
    viewport: `${window.innerWidth} × ${window.innerHeight}`,
    companion: /Home Assistant\//.test(navigator.userAgent),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([run, ...readStartupRuns()].slice(0, KEPT)));
  } catch {
    // Quota ou navigation privée : le relevé est un bonus.
  }
}

/** Les derniers relevés, le plus récent d'abord. */
export function readStartupRuns(): StartupRun[] {
  try {
    const runs = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(runs) ? runs : [];
  } catch {
    return [];
  }
}

export function clearStartupRuns(): void {
  localStorage.removeItem(STORAGE_KEY);
}

/** Pour les tests : repartir d'un démarrage vierge. */
export function resetStartupForTest(): void {
  for (const name of STARTUP_MARKS) delete marks[name];
  cached = false;
  saved = false;
}
