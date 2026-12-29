import type { DashboardLayout, GridWidget, LayoutPanel } from '@/context/DashboardLayoutContext';
import { clamp } from '@/lib/utils';

/**
 * Taille du texte réglée dans le navigateur (1 = normale). Les textes sont en `rem` :
 * la trame grandit avec eux, sinon ils débordent de tuiles restées en pixels.
 * shortcut: lue au chargement, à suivre en direct si la taille se règle un jour dans l'appli.
 */
export const TEXT_SCALE =
  typeof document === 'undefined' ? 1 : clamp((parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16, 1, 4);

/**
 * Trame des panneaux : colonnes et rangées de taille fixe. Ce n'est plus un
 * réglage, et les cards règlent leurs seuils (`useWidgetSize`) sur cette trame.
 * Les colonnes s'élargissent quand la page est presque pleine (`fillCol`).
 */
export const GRID_COL = 96 * TEXT_SCALE;
export const GRID_ROW = 80 * TEXT_SCALE;
export const GRID_GAP = 16;

/**
 * Trame d'un téléphone (maquette « Téléphone ») : quatre colonnes fluides,
 * environ 80 px sur 390 px de large — la colonne de la tablette, un peu
 * réduite. Une tuile de 2 colonnes y prend une demi-largeur, comme les cards
 * côte à côte de la maquette ; à partir de 3, toute la largeur.
 */
export const PHONE_COLS = 4;
export const PHONE_GAP = 10;

/** Largeur d'un panneau, en colonnes de la trame. */
export const PANEL_COLS_MIN = 2;
export const PANEL_COLS_MAX = 12;
export const PANEL_COLS_DEFAULT = 6;

/** Part de la colonne qu'un panneau peut occuper, en pourcentage. */
export const PANEL_SHARE_MIN = 10;
export const PANEL_SHARE_MAX = 90;

/**
 * Poids d'un panneau pour qu'il occupe `share` % de sa colonne, les autres
 * gardant les leurs (`others` en est la somme). Les poids sont relatifs et
 * `flex-grow` accepte les décimales : une part saisie à la main est exacte,
 * là où des poids entiers ne donneraient que quelques parts possibles.
 */
export function weightForShare(share: number, others: number): number {
  const s = Math.min(PANEL_SHARE_MAX, Math.max(PANEL_SHARE_MIN, share));
  return Math.round(((s * others) / (100 - s)) * 100) / 100;
}

/** Largeur en px de `cols` colonnes de la trame. */
export const colsWidth = (cols: number) => cols * GRID_COL + (cols - 1) * GRID_GAP;

/** Au plus le double de sa largeur : au-delà, une page presque vide aurait des tuiles démesurées. */
const FILL_MAX = 2;
/** Au moins 80 px : resserrer un peu les colonnes évite de renvoyer un panneau hors de l'écran. */
export const FILL_MIN = GRID_ROW;

/**
 * Largeur d'une colonne pour que `cols` colonnes remplissent `width` px, comme
 * sur l'Echo Show : pas de bande vide à droite, et un panneau qui dépasse d'un rien
 * rentre dans l'écran. Une page occupée à moins de la moitié garde la trame.
 */
export function fillCol(cols: number, width: number): number {
  const col = Math.floor(((width - (cols - 1) * GRID_GAP) / cols) * 100) / 100;
  return col >= FILL_MIN && col <= GRID_COL * FILL_MAX ? col : GRID_COL;
}

/**
 * Colonnes vraiment occupées par ces tuiles, rangées comme le fait la grille
 * (`row dense`). Retirer celles de droite, vides, ne déplace aucune tuile.
 */
export function usedCols(widgets: Pick<GridWidget, 'w' | 'h'>[], cols: number): number {
  const rows: boolean[][] = [];
  const free = (x: number, y: number, w: number, h: number) => {
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) if (rows[r]?.[c]) return false;
    return true;
  };
  let used = 0;
  for (const widget of widgets) {
    const w = Math.min(widget.w, cols);
    let x = 0;
    let y = 0;
    while (!free(x, y, w, widget.h)) {
      if (x + w < cols) x++;
      else {
        x = 0;
        y++;
      }
    }
    for (let r = y; r < y + widget.h; r++) for (let c = x; c < x + w; c++) (rows[r] ??= [])[c] = true;
    used = Math.max(used, x + w);
  }
  return used || cols;
}

/** Combien de colonnes tiennent dans `width` px — au moins une. */
export const colsThatFit = (width: number) => Math.max(1, Math.floor((width + GRID_GAP) / (GRID_COL + GRID_GAP)));

/**
 * Demande faite à la barre d'édition, qui garde le code d'accès et l'enregistrement :
 * ouvrir l'édition, ajouter un widget (`'add'`), ou un geste isolé hors édition
 * (retirer, redimensionner, configurer), enregistré dès qu'il est fini.
 */
export const EDIT_EVENT = 'ha-dashboard:edit';
export interface EditRequest {
  what: 'edit' | 'add' | (() => void);
  /** La suite d'un geste déjà permis : pas de code une seconde fois. */
  allowed: boolean;
}
export const requestEdit = (what: EditRequest['what'] = 'edit', allowed = false) =>
  window.dispatchEvent(new CustomEvent<EditRequest>(EDIT_EVENT, { detail: { what, allowed } }));

export const newPanelId = () => `panel-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export const newPanel = (cols = PANEL_COLS_DEFAULT): LayoutPanel => ({ id: newPanelId(), cols, widgets: [] });

/** Où lâcher un panneau par rapport à celui qu'on vise. */
export type PanelZone = 'left' | 'right' | 'above' | 'below';

/**
 * Déplace un panneau d'après l'endroit où on le lâche.
 *
 * - `left` / `right` : une colonne à lui, avant ou après celle du panneau visé ;
 * - `above` / `below` : dans la colonne du panneau visé, au-dessus ou en dessous.
 *
 * Une colonne est une suite de panneaux dont tous, sauf le premier, ont
 * `below` : retirer une tête de colonne passe donc la main à son suivant.
 */
export function placePanel(layout: DashboardLayout, id: string, targetId: string, zone: PanelZone): DashboardLayout {
  if (id === targetId) return layout;
  const from = layout.panels.findIndex(p => p.id === id);
  if (from < 0 || !layout.panels.some(p => p.id === targetId)) return layout;

  const moving = layout.panels[from];
  const rest = layout.panels.filter(p => p.id !== id).map(p => ({ ...p }));
  // Le panneau qui était sous lui devient tête de colonne.
  const successor = layout.panels[from + 1];
  if (!moving.below && successor?.below) rest.find(p => p.id === successor.id)!.below = undefined;

  const t = rest.findIndex(p => p.id === targetId);
  const head = (i: number) => {
    while (i > 0 && rest[i].below) i--;
    return i;
  };
  const tail = (i: number) => {
    while (rest[i + 1]?.below) i++;
    return i;
  };

  const placed: LayoutPanel = { ...moving, below: undefined };
  let at: number;
  if (zone === 'left') at = head(t);
  else if (zone === 'right') at = tail(t) + 1;
  else if (zone === 'above') {
    at = t;
    placed.below = rest[t].below;
    rest[t].below = true;
  } else {
    at = t + 1;
    placed.below = true;
  }
  rest.splice(at, 0, placed);
  rest[0].below = undefined;
  return { ...layout, panels: rest };
}

/**
 * Où va un panneau déplacé d'une flèche du clavier, mêmes places qu'au glisser :
 * haut et bas dans sa colonne — seul dans la sienne, il rejoint la voisine —,
 * gauche et droite d'une colonne à l'autre. Empilés, haut et bas seulement.
 */
export function panelStep(
  layout: DashboardLayout,
  id: string,
  key: string,
  stacked: boolean
): { panelId: string; zone: PanelZone } | undefined {
  const back = key === 'ArrowLeft' || key === 'ArrowUp';
  const vertical = key === 'ArrowUp' || key === 'ArrowDown';
  const step = back ? -1 : 1;
  const to = (panel: LayoutPanel | undefined, zone: PanelZone) => panel && { panelId: panel.id, zone };

  if (stacked) {
    if (!vertical) return undefined;
    return to(layout.panels[layout.panels.findIndex(p => p.id === id) + step], back ? 'above' : 'below');
  }

  const columns: LayoutPanel[][] = [];
  for (const panel of layout.panels) {
    if (panel.below && columns.length) columns[columns.length - 1].push(panel);
    else columns.push([panel]);
  }
  const at = columns.findIndex(c => c.some(p => p.id === id));
  if (at < 0) return undefined;
  const column = columns[at];
  if (column.length > 1) {
    if (vertical) return to(column[column.findIndex(p => p.id === id) + step], back ? 'above' : 'below');
    return to(
      column.find(p => p.id !== id),
      back ? 'left' : 'right'
    );
  }
  if (!vertical) return to(columns[at + step]?.[0], back ? 'left' : 'right');
  const beside = columns[at - 1] ?? columns[at + 1];
  return to(back ? beside?.[0] : beside?.[beside.length - 1], back ? 'above' : 'below');
}

/** Un widget de la page et le panneau qui le porte. */
export function findWidget(layout: DashboardLayout, id: string): { panel: LayoutPanel; widget: GridWidget } | undefined {
  for (const panel of layout.panels) {
    const widget = panel.widgets.find(w => w.id === id);
    if (widget) return { panel, widget };
  }
  return undefined;
}

/** Tous les widgets d'une page, panneau après panneau. */
export const layoutWidgets = (layout: DashboardLayout): GridWidget[] => layout.panels.flatMap(p => p.widgets);

export const EMPTY_LAYOUT: DashboardLayout = { panels: [] };

/** Widget d'une disposition d'avant la 4.0, placé en coordonnées. */
interface LegacyWidget extends GridWidget {
  x?: number;
  y?: number;
}

/**
 * Disposition d'avant la 4.0 — trois grilles libres (`lg`, `md`, `sm`) en
 * coordonnées — convertie en un panneau.
 *
 * Seule la grille `lg` est reprise : c'est celle que tout le monde a arrangée,
 * les deux autres en dérivaient. Ses widgets passent dans l'ordre de lecture
 * (rangée puis colonne) : le placement automatique des panneaux reconstitue la
 * même page, à peu de chose près. La trame n'a pas changé de taille, `w` et `h`
 * se gardent tels quels.
 */
export function panelsFromLegacy(legacy: { widgets?: { lg?: LegacyWidget[] }; cols?: { lg?: number } }): LayoutPanel[] {
  // Une entrée illisible (null, chaîne…) n'a pas de place à trier ; le
  // chargement écarte de toute façon ce qui n'est pas un widget.
  const list = (Array.isArray(legacy.widgets?.lg) ? legacy.widgets.lg : []).filter(w => w && typeof w === 'object');
  if (list.length === 0) return [];
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const cols = clamp(legacy.cols?.lg ?? PANEL_COLS_MAX, PANEL_COLS_MIN, PANEL_COLS_MAX);
  const widgets = [...list]
    .sort((a, b) => num(a.y) - num(b.y) || num(a.x) - num(b.x))
    .map(({ x: _x, y: _y, ...w }) => (typeof w.w === 'number' ? { ...w, w: Math.min(w.w, cols) } : w));
  return [{ id: 'main', cols, widgets }];
}

/**
 * Une disposition telle que lue (serveur, cache, import), ramenée au format
 * des panneaux. Celle déjà en panneaux passe telle quelle.
 */
export function toPanelLayout(raw: unknown): DashboardLayout {
  if (!raw || typeof raw !== 'object') return { panels: [] };
  const r = raw as { panels?: unknown };
  if (Array.isArray(r.panels)) return raw as DashboardLayout;
  return { panels: panelsFromLegacy(raw as Parameters<typeof panelsFromLegacy>[0]) };
}
