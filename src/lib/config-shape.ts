import { isObject } from '@/lib/utils';

/**
 * Types attendus dans une configuration. Un fichier retouché à la main peut mettre un objet là où l'écran affiche un texte :
 * React plante alors, et tout le tableau de bord avec lui. L'import refuse ces fichiers, le chargement retire le champ fautif.
 *
 * Seuls les champs lus hors d'une `WidgetErrorBoundary` comptent ici : le contenu d'une card ou d'un plan qui plante n'emporte que lui.
 */
type Kind = 'string' | 'number' | 'boolean' | 'object' | 'texts' | 'objects';
export type Shape = Record<string, Kind>;

const isKind = (v: unknown, kind: Kind): boolean => {
  if (kind === 'object') return isObject(v);
  if (kind === 'texts') return Array.isArray(v) && v.every(item => typeof item === 'string');
  if (kind === 'objects') return Array.isArray(v) && v.every(isObject);
  return typeof v === kind;
};

/** Les champs présents mais du mauvais type. Un champ absent ou `null` a sa valeur par défaut. */
const mistyped = (value: object, shape: Shape) =>
  Object.entries(value)
    .filter(([key, v]) => v != null && Object.hasOwn(shape, key) && !isKind(v, shape[key]))
    .map(([key]) => key);

export const fits = (value: unknown, shape: Shape): value is Record<string, unknown> =>
  isObject(value) && mistyped(value, shape).length === 0;

/** Le même objet sans ses champs du mauvais type, ni ses `null`. */
export function withoutMistyped<T extends object>(value: T, shape: Shape): T {
  const bad = new Set(mistyped(value, shape));
  return Object.fromEntries(Object.entries(value).filter(([key, v]) => !bad.has(key) && !(v === null && Object.hasOwn(shape, key)))) as T;
}

export const PAGE_SHAPE: Shape = {
  label: 'string',
  icon: 'string',
  color: 'string',
  type: 'string',
  order: 'number',
  badges: 'texts',
  floorplan: 'object',
  phoneOnly: 'boolean',
};

export const PANEL_SHAPE: Shape = { id: 'string', title: 'string', cols: 'number', below: 'boolean', weight: 'number' };

export const CUSTOM_PANEL_SHAPE: Shape = {
  name: 'string',
  icon: 'string',
  color: 'string',
  blocks: 'objects',
  headerButtons: 'objects',
  railEntity: 'string',
  columns: 'number',
  centered: 'boolean',
  hiddenFromLauncher: 'boolean',
};

/** Tous les blocs d'une modale, et leurs boutons : les noms communs ont le même type. */
export const BLOCK_SHAPE: Shape = {
  id: 'string',
  type: 'string',
  entityId: 'string',
  label: 'string',
  title: 'string',
  icon: 'string',
  variant: 'string',
  domain: 'string',
  service: 'string',
  targetEntityIds: 'texts',
  buttons: 'objects',
  widgetType: 'string',
  config: 'object',
  rows: 'number',
};

export const WALLPANEL_SHAPE: Shape = {
  enabled: 'boolean',
  idle_time: 'number',
  image_urls: 'texts',
  image_fit: 'string',
  media_order: 'string',
  media_list_update_interval: 'number',
  image_duration: 'number',
  screensaver_entity: 'string',
  floorplan_page: 'string',
  clock_layout: 'string',
  show_top_bar: 'boolean',
  style: 'object',
  gestures: 'object',
  widgetAnchor: 'string',
  widgetExtent: 'number',
  presence_entity: 'string',
};

export const GESTURES_SHAPE: Shape = {
  enabled: 'boolean',
  photos: 'boolean',
  quickPanelId: 'string',
  notifications: 'boolean',
  hints: 'boolean',
};

export const STYLE_SHAPE: Shape = { backgroundBlur: 'number', containBlurBackground: 'boolean', pairPortraits: 'boolean' };

export const PERF_SHAPE: Shape = {
  reduceAnimations: 'boolean',
  disableShadows: 'boolean',
  disableModalAnimation: 'boolean',
  lowQualityCamera: 'boolean',
};

export const AUTO_THEME_SHAPE: Shape = {
  enabled: 'boolean',
  lightTheme: 'string',
  darkTheme: 'string',
  illuminanceEntity: 'string',
  illuminanceThreshold: 'number',
};
