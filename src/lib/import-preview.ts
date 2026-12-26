import type { DashboardConfigV2, DashboardLayout, GridWidget } from '@/context/DashboardLayoutContext';
import { DEFAULT_AUTO_THEME, DEFAULT_PERF_SETTINGS, withKnownThemes } from '@/context/ThemeContext';
import { normalizeThemeId } from '@/config/themes';
import { sanitizeConfig, wallPanelWidgetConfigsOf } from '@/hooks/useDashboardConfig';
import { DEFAULT_WALLPANEL_CONFIG, gesturesOf, widgetExtentOf } from '@/types/wallpanel';
import { EMPTY_LAYOUT, layoutWidgets } from '@/lib/panel-grid';
import { isObject } from '@/lib/utils';
import {
  AUTO_THEME_SHAPE,
  BLOCK_SHAPE,
  CUSTOM_PANEL_SHAPE,
  GESTURES_SHAPE,
  PAGE_SHAPE,
  PANEL_SHAPE,
  PERF_SHAPE,
  STYLE_SHAPE,
  WALLPANEL_SHAPE,
  fits,
} from '@/lib/config-shape';
import { sortPages } from '@/components/shell/page-icon';
import type { ConfigSnapshot, ThemeSettingsSnapshot } from '@/lib/config-string';

/** Ce qu'un import remplace en dehors des pages. */
export type ImportSetting = 'theme' | 'display' | 'autoTheme' | 'wallPanel' | 'customPanels' | 'dock';

/** Ce que l'import va changer, calculé sans rien enregistrer. */
export interface ImportPreview {
  /** Noms des pages. `reordered` : toutes, dans leur nouvel ordre ; vide si celles qui restent gardent le leur. */
  pages: { added: string[]; replaced: string[]; removed: string[]; reordered: string[] };
  /** Nombre de cartes, écran de veille non compris. */
  cards: { added: number; replaced: number; removed: number };
  settings: ImportSetting[];
  /** Éléments illisibles du fichier : ils ne seront pas affichés. */
  dropped: number;
}

const isObjectMap = (v: unknown) => isObject(v) && Object.values(v).every(isObject);
const isTextList = (v: unknown) => Array.isArray(v) && v.every(item => typeof item === 'string');
/** Une disposition en panneaux, ou en grilles d'avant la 4.0. */
const isLayout = (v: unknown) =>
  isObject(v) &&
  (Array.isArray(v.panels)
    ? v.panels.every(p => fits(p, PANEL_SHAPE) && Array.isArray(p.widgets))
    : isObject(v.widgets) && Array.isArray(v.widgets.lg));

const isWallPanel = (v: unknown) =>
  isObject(v) &&
  fits(v.config, WALLPANEL_SHAPE) &&
  isTextList(v.config.image_urls) &&
  fits(v.config.style, STYLE_SHAPE) &&
  (v.config.gestures == null || fits(v.config.gestures, GESTURES_SHAPE)) &&
  (v.layout == null || isLayout(v.layout)) &&
  (v.widgetConfigs == null || isObjectMap(v.widgetConfigs));

const isBlock = (v: unknown): boolean => fits(v, BLOCK_SHAPE) && (!Array.isArray(v.buttons) || v.buttons.every(isBlock));
const isCustomPanel = (v: unknown) =>
  fits(v, CUSTOM_PANEL_SHAPE) &&
  typeof v.id === 'string' &&
  Array.isArray(v.blocks) &&
  v.blocks.every(isBlock) &&
  (!Array.isArray(v.headerButtons) || v.headerButtons.every(isBlock));

/**
 * Vrai si le dashboard sait afficher cette configuration. Une configuration décodée peut encore être incomplète (fichier
 * retouché à la main) : enregistrée telle quelle, elle remplaçait la bonne par des pages vides, ou par un écran en erreur.
 */
export function isUsableSnapshot({ theme, dashboard }: ConfigSnapshot): boolean {
  const { wallPanel, customPanels, dock } = dashboard;
  return (
    isObject(theme) &&
    typeof theme.themeId === 'string' &&
    fits(theme.perfSettings, PERF_SHAPE) &&
    fits(theme.autoTheme, AUTO_THEME_SHAPE) &&
    dashboard.version === 2 &&
    Array.isArray(dashboard.pages) &&
    dashboard.pages.some(p => isObject(p) && typeof p.id === 'string') &&
    dashboard.pages.every(p => !isObject(p) || fits(p, PAGE_SHAPE)) &&
    isObject(dashboard.layouts) &&
    Object.values(dashboard.layouts).every(isLayout) &&
    isObjectMap(dashboard.widgetConfigs) &&
    Object.values(dashboard.widgetConfigs).every(isObjectMap) &&
    (wallPanel == null || isWallPanel(wallPanel)) &&
    (customPanels == null || (Array.isArray(customPanels) && customPanels.every(isCustomPanel))) &&
    (dock == null || (fits(dock, { labels: 'boolean' }) && isTextList(dock.panels)))
  );
}

/** Même contenu, sans tenir compte de l'ordre des clés ni des champs `undefined`. */
const stable = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    isObject(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v
  ) ?? '';
const same = (a: unknown, b: unknown) => stable(a) === stable(b);

const widgetsOf = (layout: DashboardLayout | undefined): GridWidget[] => (layout ? layoutWidgets(layout) : []);

/** Les cartes d'un tableau, chacune avec ses réglages. Un même identifiant peut servir sur deux pages. */
function cardsOf({ pages, layouts, widgetConfigs }: DashboardConfigV2) {
  const cards = new Map<string, unknown>();
  for (const { id } of pages) {
    for (const widget of widgetsOf(layouts[id])) cards.set(`${id}/${widget.id}`, { widget, config: widgetConfigs[id]?.[widget.id] });
  }
  return cards;
}

/** Tout ce que montre une page : ses réglages, ses panneaux, et les réglages des cartes posées dessus. Sa place se compare à part. */
const pageContent = ({ pages, layouts, widgetConfigs }: DashboardConfigV2, id: string) => ({
  page: { ...pages.find(p => p.id === id), order: undefined },
  layout: layouts[id] ?? EMPTY_LAYOUT,
  configs: widgetsOf(layouts[id]).map(w => widgetConfigs[id]?.[w.id]),
});

const wallPanelOf = (dashboard: DashboardConfigV2) => {
  const config = dashboard.wallPanel?.config ?? DEFAULT_WALLPANEL_CONFIG;
  return {
    config: { ...config, widgetExtent: widgetExtentOf(config), gestures: gesturesOf(config) },
    layout: dashboard.wallPanel?.layout ?? EMPTY_LAYOUT,
    widgetConfigs: wallPanelWidgetConfigsOf(dashboard),
  };
};

/** Compare la configuration en place à celle du fichier, lue comme le dashboard la lira au rechargement. */
export function previewImport(
  current: { theme: ThemeSettingsSnapshot; dashboard: DashboardConfigV2 },
  next: ConfigSnapshot
): ImportPreview {
  const before = sanitizeConfig(current.dashboard).config;
  const { config: after, dropped } = sanitizeConfig(next.dashboard);

  const kept = (config: DashboardConfigV2, id: string) => config.pages.some(p => p.id === id);
  const name = (p: { id: string; label?: string }) => p.label || p.id;
  /** L'ordre des pages communes aux deux : celui des onglets, et celui de la liste, dont la première sert d'accueil. */
  const order = ({ pages }: DashboardConfigV2) =>
    [sortPages(pages), pages].map(list => list.map(p => p.id).filter(id => kept(before, id) && kept(after, id)));
  const oldCards = cardsOf(before);
  const newCards = cardsOf(after);

  const changed: Record<ImportSetting, boolean> = {
    theme: normalizeThemeId(current.theme.themeId) !== normalizeThemeId(next.theme.themeId),
    display: !same({ ...DEFAULT_PERF_SETTINGS, ...current.theme.perfSettings }, { ...DEFAULT_PERF_SETTINGS, ...next.theme.perfSettings }),
    autoTheme: !same(
      withKnownThemes({ ...DEFAULT_AUTO_THEME, ...current.theme.autoTheme }),
      withKnownThemes({ ...DEFAULT_AUTO_THEME, ...next.theme.autoTheme })
    ),
    wallPanel: !same(wallPanelOf(before), wallPanelOf(after)),
    customPanels: !same(before.customPanels ?? [], after.customPanels ?? []),
    dock: !same(before.dock ?? {}, after.dock ?? {}),
  };

  return {
    pages: {
      added: after.pages.filter(p => !kept(before, p.id)).map(name),
      replaced: after.pages.filter(p => kept(before, p.id) && !same(pageContent(before, p.id), pageContent(after, p.id))).map(name),
      removed: before.pages.filter(p => !kept(after, p.id)).map(name),
      reordered: same(order(before), order(after)) ? [] : sortPages(after.pages).map(name),
    },
    cards: {
      added: [...newCards.keys()].filter(k => !oldCards.has(k)).length,
      replaced: [...newCards].filter(([k, card]) => oldCards.has(k) && !same(oldCards.get(k), card)).length,
      removed: [...oldCards.keys()].filter(k => !newCards.has(k)).length,
    },
    settings: (Object.keys(changed) as ImportSetting[]).filter(k => changed[k]),
    dropped,
  };
}
