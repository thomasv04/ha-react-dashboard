import { useDashboardLayout, useEditMode, type DashboardLayout, type GridWidget, type LayoutPanel } from '@/context/DashboardLayoutContext';
import { useState, useEffect, useLayoutEffect, useRef, createContext, useContext, memo, useCallback, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useHass } from '@hakit/core';
import { motion } from 'framer-motion';
import { Copy, GripVertical, Info, MoveDiagonal, Minus, PencilLine, Plus, Settings, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { useToast } from '@/context/ToastContext';
import { useTheme } from '@/context/ThemeContext';
import { PopMenu } from '@/components/ds/PopMenu';
import { Sheet } from '@/components/ds/Sheet';
import { SwitchTrack } from '@/components/ds/Switch';
import { staggerGridContainer, staggerGridItem } from '@/lib/motion-variants';
import { useLowPowerMotion } from '@/hooks/useLowPowerMotion';
import { useIsMobile, useIsPhone } from '@/hooks/useIsMobile';
import {
  GRID_COL,
  GRID_GAP,
  GRID_ROW,
  PANEL_COLS_MAX,
  PANEL_COLS_MIN,
  PANEL_SHARE_MIN,
  PANEL_SHARE_MAX,
  PHONE_COLS,
  TEXT_SCALE,
  PHONE_GAP,
  weightForShare,
  colsThatFit,
  colsWidth,
  FILL_MIN,
  fillCol,
  usedCols,
  findWidget,
  panelStep,
  requestEdit,
  type PanelZone,
} from '@/lib/panel-grid';
import { getMinSize, WIDGET_COMPONENTS, WIDGET_META } from '@/widgets';
import { GridItemOverlay, KeyHint } from './GridItemOverlay';
import { TileSizeSheet } from './TileSizeSheet';
import { WidgetErrorBoundary } from '@/components/ui/WidgetErrorBoundary';
import { useMoreInfo } from '@/context/MoreInfoContext';
import { useWidgetConfig, WidgetConfigOverride } from '@/context/WidgetConfigContext';
import type { WidgetConfig, WidgetConfigs } from '@/types/widget-configs';
import { CARD_CONTROLS, MORE_INFO_ON_HOLD, MORE_INFO_WIDGET_TYPES } from '@/components/modals/more-info-registry';
import { useLongPress } from '@/hooks/useLongPress';
import { iconTint } from '@/lib/accent';
import { markStartup } from '@/lib/startup-timing';
import { useCardActions } from '@/hooks/useCardActions';
import { isVisible, visibilityEntityIds } from '@/types/card-visibility';
import { matchStateStyle, stateStyleEntityIds } from '@/types/card-state-styles';
import { useEntities } from '@/hooks/useEntities';
import { useI18n } from '@/i18n';
import { clamp, cn } from '@/lib/utils';
import { TileGarland } from './ChristmasDecor';

export type Breakpoint = 'lg' | 'md' | 'sm';

/** Taille d'écran — ne sert plus qu'aux conditions de visibilité des cards. */
export function resolveBreakpoint(w: number): Breakpoint {
  return w >= 1200 ? 'lg' : w >= 768 ? 'md' : 'sm';
}

export const WIDGET_LABELS: Record<string, string> = {
  activity: 'Activité',
  greeting: 'Horloge',
  camera: 'Caméra',
  weather: 'Météo',
  thermostat: 'Thermostat',
  rooms: 'Pièces',
  shortcuts: 'Raccourcis',
  tempo: 'Tempo EDF',
  energy: 'Énergie',
  sensor: 'Capteur',
  light: 'Lumière',
  person: 'Personnes',
  cover: 'Volet',
  template: 'Template',
  automation: 'Automatisation',
};

/** Où une tuile tombe : un panneau, son rang dedans, et la tuile devant laquelle elle se range. */
interface DropTarget {
  panelId: string;
  index: number;
  beforeId?: string;
}

/** Un panneau en cours de déplacement, et l'endroit où il tomberait. */
interface PanelDrag {
  id: string;
  target: { panelId: string; zone: PanelZone } | null;
}

/**
 * Suit le pointeur jusqu'au relâché : déplacement et redimensionnement
 * partagent le même trio d'écouteurs. `cancelled` : le navigateur a repris le
 * geste (`pointercancel`). Renvoie de quoi décrocher les écouteurs sans `onUp`.
 */
function trackPointer(onMove: (e: PointerEvent) => void, onUp: (cancelled: boolean) => void) {
  const stop = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
  };
  const up = (e: PointerEvent) => {
    stop();
    onUp(e.type === 'pointercancel');
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  return stop;
}

/**
 * L'élément sous un point. En mode carte HA, l'application vit dans une shadow
 * root : `document.elementFromPoint` n'y voit que l'hôte, il faut demander à la
 * racine qui contient `from`.
 */
function elementAt(from: Node | null, x: number, y: number) {
  return ((from?.getRootNode() ?? document) as Document | ShadowRoot).elementFromPoint(x, y);
}

/** Appui, en ms, sur une zone vide avant que l'édition ne s'ouvre. */
const EMPTY_HOLD = 1000;

/** Marge, en px, où le pointeur fait défiler ce qu'il survole pendant un glisser. */
const EDGE = 72;
const EDGE_STEP = 18;

/** Fait défiler le plateau et le panneau survolé quand le pointeur frôle leur bord. */
function scrollNearEdges(point: { x: number; y: number }, board: HTMLElement | null) {
  const nudge = (el: HTMLElement, vertical: boolean) => {
    const r = el.getBoundingClientRect();
    const pos = vertical ? point.y : point.x;
    const start = vertical ? r.top : r.left;
    const end = vertical ? r.bottom : r.right;
    const delta = pos < start + EDGE ? -EDGE_STEP : pos > end - EDGE ? EDGE_STEP : 0;
    if (!delta) return;
    if (vertical) el.scrollTop += delta;
    else el.scrollLeft += delta;
  };
  // Un plateau à pages ne se pousse pas de quelques pixels : il change de page (`flipAtEdge`).
  if (board && !('paged' in board.dataset)) nudge(board, false);
  const scroller = elementAt(board, point.x, point.y)?.closest<HTMLElement>('[data-panel-scroll]');
  if (scroller) nudge(scroller, true);
}

/** Attente au bord, en ms, avant de changer de page avec une tuile en main ; puis entre deux pages. */
const FLIP_HOLD = 500;

type PointerStart = { clientX: number; clientY: number };

/**
 * Un glisser de bout en bout : la cible est relue à chaque image — et non à
 * chaque mouvement —, car le défilement automatique la change sans que le
 * pointeur bouge. Au doigt, le défilement de la page est retenu pendant le geste :
 * `touch-action` est figé dès que le doigt se pose, alors que la tuile doit
 * encore laisser défiler tant que l'appui prolongé n'a pas abouti.
 *
 * Échap, `pointercancel` ou la fonction renvoyée (démontage) annulent : `onEnd(true)`.
 */
function dragSession(
  start: PointerStart,
  board: HTMLElement | null,
  update: (x: number, y: number) => void,
  onEnd: (cancelled: boolean) => void
) {
  const point = { x: start.clientX, y: start.clientY };
  let raf = 0;
  let done = false;
  const tick = () => {
    scrollNearEdges(point, board);
    update(point.x, point.y);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  const hold = (e: TouchEvent) => e.cancelable && e.preventDefault();
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && end(true);
  const end = (cancelled: boolean) => {
    if (done) return;
    done = true;
    stopPointer();
    cancelAnimationFrame(raf);
    window.removeEventListener('touchmove', hold);
    window.removeEventListener('keydown', onKey);
    onEnd(cancelled);
  };
  window.addEventListener('touchmove', hold, { passive: false });
  window.addEventListener('keydown', onKey);
  const stopPointer = trackPointer(e => {
    point.x = e.clientX;
    point.y = e.clientY;
  }, end);
  return () => end(true);
}

/** Une tuile lâchée ici se fait un panneau neuf, en fin de page. */
const NEW_PANEL = 'new';

/**
 * La tuile qui suit le pointeur : une copie, posée au-dessus du plateau — les
 * panneaux rogneraient l'original dès qu'il en sort. Ses boutons s'effacent.
 */
function ghostOf(tile: HTMLElement, board: HTMLElement) {
  const r = tile.getBoundingClientRect();
  const ghost = tile.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('data-widget-id');
  ghost.querySelector('[data-tile-overlay]')?.remove();
  ghost.inert = true;
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
    zIndex: '55',
    pointerEvents: 'none',
    boxShadow: 'var(--ds-shadow-sheet)',
  });
  board.parentElement?.append(ghost);
  return ghost;
}

/** Méta des widgets, par type — calculée une fois. */
const META = new Map(WIDGET_META.map(m => [m.type, m]));

interface GridCtxValue {
  breakpoint: Breakpoint;
  draggingId: string | null;
  dropTarget: DropTarget | null;
  /** Commence le déplacement d'une tuile, au doigt comme à la souris. */
  startDrag: (widgetId: string, start: PointerStart) => void;
  panelDrag: PanelDrag | null;
  startPanelDrag: (panelId: string, start: PointerStart) => void;
  /** Les mêmes gestes au clavier : la tuile d'un rang, sa taille d'une case, le panneau d'une place. */
  moveByKey: (widgetId: string, step: -1 | 1) => void;
  resizeByKey: (widgetId: string, dw: number, dh: number) => void;
  movePanelByKey: (panelId: string, key: string) => void;
  /** Retire la tuile aussitôt, avec un message pour la remettre. */
  removeTile: (widgetId: string, label: string) => void;
  motionAllowed: boolean;
}

const GridCtx = createContext<GridCtxValue | null>(null);

function useGridCtx() {
  const ctx = useContext(GridCtx);
  if (!ctx) throw new Error('useGridCtx must be used inside DashboardGrid');
  return ctx;
}

/** Colonnes réellement disponibles dans le panneau : sa largeur, ou ce que l'écran laisse. */
const PanelColsCtx = createContext(Infinity);

/**
 * Permet de rendre des `GridItem` **hors de la grille**, là où l'appelant les
 * positionne lui-même — une page plan. À utiliser avec `readonly` : ni glisser
 * ni redimensionnement ici.
 *
 * `lg` : un plan n'a qu'une disposition, celle des positions en %.
 */
export function FreeGridScope({ children }: { children: ReactNode }) {
  const motionAllowed = useLowPowerMotion();
  const value = useMemo<GridCtxValue>(
    () => ({
      breakpoint: 'lg',
      draggingId: null,
      dropTarget: null,
      startDrag: () => {},
      panelDrag: null,
      startPanelDrag: () => {},
      moveByKey: () => {},
      resizeByKey: () => {},
      movePanelByKey: () => {},
      removeTile: () => {},
      motionAllowed,
    }),
    [motionAllowed]
  );
  return <GridCtx.Provider value={value}>{children}</GridCtx.Provider>;
}

// ── Sélection multiple ───────────────────────────────────────────────────────
//
// `Shift`+clic ajoute une case à la sélection. Supprimer agit alors sur tout le
// groupe.

interface SelectionCtxValue {
  selected: ReadonlySet<string>;
  toggle: (id: string) => void;
  clear: () => void;
}

const SelectionCtx = createContext<SelectionCtxValue>({ selected: new Set(), toggle: () => {}, clear: () => {} });

export function useGridSelection() {
  return useContext(SelectionCtx);
}

// ── Widget ID context — lets each card know its own widget id ─────────────────
const WidgetIdCtx = createContext<string>('');
export function useWidgetId() {
  return useContext(WidgetIdCtx);
}
export function WidgetIdProvider({ id, children }: { id: string; children: ReactNode }) {
  return <WidgetIdCtx.Provider value={id}>{children}</WidgetIdCtx.Provider>;
}

/**
 * Une vue de la disposition, sans l'écrire : Maison du téléphone selon le moment (`home-rules.ts`).
 * Sans édition : les déplacements visent la disposition enregistrée.
 */
export const LayoutViewCtx = createContext<((layout: DashboardLayout) => DashboardLayout) | null>(null);

const FitHeightCtx = createContext<{ id: string; report: (px: number) => void } | null>(null);
/**
 * Téléphone : la card suit son contenu et la tuile prend autant de rangées qu'il en faut. Sinon une
 * card plus haute que l'écran défile dans la page qui défile. `fit` : la card doit alors quitter
 * `h-full` et ne plus défiler. Faux dans un groupe ou hors grille : la case reste celle de la tuile.
 */
export function useFitHeight<T extends HTMLElement>() {
  const tile = useContext(FitHeightCtx);
  const id = useWidgetId();
  const phone = useIsPhone();
  const [el, ref] = useState<T | null>(null);
  const report = phone && tile?.id === id ? tile.report : undefined;
  useLayoutEffect(() => {
    if (!el || !report) return;
    const ro = new ResizeObserver(() => report(el.offsetHeight));
    ro.observe(el);
    return () => {
      ro.disconnect();
      report(0);
    };
  }, [el, report]);
  return { ref, fit: !!report };
}

/** Sous cette largeur d'écran (`md`), les panneaux s'empilent et la page défile. */
const STACK_BELOW = 768;
/** Marge intérieure d'un panneau sur la carte, de chaque côté. Ailleurs, ses tuiles sont posées sur le fond. */
const PANEL_PADDING = 24;
/**
 * Marge du plateau, de chaque côté : le contour en pointillés d'un panneau sur
 * la carte et le trait de dépôt d'un panneau glissé dépassent de sa boîte, et le
 * défilement les rognerait.
 */
const BOARD_PAD = 16;
/** Écart entre deux pages, le même qu'entre deux panneaux (`gap-4`). */
const PAGE_GAP = 16;
/** Échelle la plus petite de la carte des panneaux. */
const MAP_MIN_SCALE = 0.6;

/**
 * Les panneaux d'une page, côte à côte comme sur l'Echo Show — défilement
 * horizontal s'ils ne tiennent pas, empilés sur un écran étroit. Chaque
 * panneau range ses tuiles dans l'ordre, sur la trame fixe : pas de
 * coordonnées, rien à tasser.
 */
export function DashboardGrid({ readonly, className }: { readonly?: boolean; className?: string }) {
  const { layout: stored, moveWidget, movePanelTo, updateWidget, addPanel, removeWidget } = useDashboardLayout();
  const { addToast, removeToast } = useToast();
  const viewOf = useContext(LayoutViewCtx);
  const layout = useMemo(() => (viewOf ? viewOf(stored) : stored), [viewOf, stored]);
  const { isEditMode: ctxEditMode, organizing } = useEditMode();
  const isEditMode = ctxEditMode && !readonly;
  // L'édition se fait sur place ; « Organiser » ouvre la carte des panneaux.
  const map = isEditMode && organizing;
  const { t } = useI18n();
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [width, setWidth] = useState(0);
  const motionAllowed = useLowPowerMotion();

  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const measure = (w: number) => w > 0 && setWidth(w);
    measure(el.getBoundingClientRect().width);
    const obs = new ResizeObserver(entries => measure(entries[0]?.contentRect.width ?? 0));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Sur l'écran, pas sur le plateau : les classes `md:` de la page décident du
  // même seuil, et les deux ne doivent jamais diverger.
  // Téléphone : la trame fluide de la maquette, sans habillage de panneau — et toujours empilé,
  // même couché, où il dépasse la largeur de `STACK_BELOW`.
  const phone = useIsPhone();
  const stacked = useIsMobile(STACK_BELOW) || phone;

  // La carte se réduit pour tenir en largeur — sans passer sous `MAP_MIN_SCALE` :
  // plus petit, les boutons d'un panneau ne se toucheraient plus.
  useLayoutEffect(() => {
    const board = outerRef.current;
    const inner = innerRef.current;
    if (!board || !inner) return;
    const fitMap = () => setScale(map && !stacked ? clamp((board.clientWidth - 2 * BOARD_PAD) / inner.offsetWidth, MAP_MIN_SCALE, 1) : 1);
    fitMap();
    const obs = new ResizeObserver(fitMap);
    obs.observe(board);
    obs.observe(inner);
    return () => obs.disconnect();
  }, [map, stacked, layout.panels]);
  // Colonnes qu'un panneau peut afficher sans déborder de l'écran.
  const fit = width > 0 ? colsThatFit(map ? width - 2 * PANEL_PADDING - (stacked ? 0 : 2 * BOARD_PAD) : width) : PANEL_COLS_MAX;

  // ── Déplacement d'une tuile ──────────────────────────────────
  //
  // Événements pointeur et non glisser-déposer HTML5 : celui-ci ne marche pas
  // au doigt, et c'est au doigt qu'on range une tablette murale. La cible se lit
  // sous le pointeur, que la tuile suit ; la place visée s'éclaire.
  const [draggingId, setDraggingId] = useState<string | null>(null);
  // ── Pages ────────────────────────────────────────────────────
  //
  // Au choix (Paramètres → Disposition) : tout à la suite, qui défile librement,
  // ou comme sur l'Echo Show, une page à la fois, faite des colonnes qui tiennent
  // dans l'écran. Ni sur la carte ni empilé.
  const { behaviourSettings } = useTheme();
  const paged = !map && !stacked && behaviourSettings.pageScroll === 'pages';
  const pitch = width + PAGE_GAP;
  const [pageAt, setPageAt] = useState(0);
  const goToPage = useCallback(
    (step: -1 | 1 | { page: number }) => {
      const board = outerRef.current;
      if (!board) return;
      const page = typeof step === 'number' ? Math.round(board.scrollLeft / pitch) + step : step.page;
      board.scrollTo({ left: Math.max(0, page) * pitch, behavior: motionAllowed ? 'smooth' : 'auto' });
    },
    [pitch, motionAllowed]
  );
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const dropRef = useRef<DropTarget | null>(null);
  // Le geste en cours, quel qu'il soit : un démontage en plein glisser le décroche.
  const stopGesture = useRef<(() => void) | null>(null);
  useEffect(() => () => stopGesture.current?.(), []);

  const startDrag = useCallback(
    (widgetId: string, start: PointerStart) => {
      const board = outerRef.current;
      const tile = board?.querySelector<HTMLElement>(`[data-widget-id="${CSS.escape(widgetId)}"]`);
      const ghost = board && tile ? ghostOf(tile, board) : null;
      setDraggingId(widgetId);
      let atEdge = 0;
      let since = 0;
      /** Tenue au bord, la tuile passe à la page voisine. */
      const flipAtEdge = (x: number) => {
        if (!board || !('paged' in board.dataset)) return;
        const r = board.getBoundingClientRect();
        const edge = x > r.right - EDGE ? 1 : x < r.left + EDGE ? -1 : 0;
        const now = performance.now();
        if (edge !== atEdge) {
          atEdge = edge;
          since = now;
        } else if (edge && now - since > FLIP_HOLD) {
          goToPage(edge as -1 | 1);
          // Le temps du défilement en plus.
          since = now + 300;
        }
      };

      const targetAt = (x: number, y: number): DropTarget | null => {
        const el = elementAt(outerRef.current, x, y);
        const panel = el?.closest<HTMLElement>('[data-panel-id]');
        if (!panel?.dataset.panelId) return el?.closest('[data-new-panel]') ? { panelId: NEW_PANEL, index: 0 } : null;
        const tiles = [...panel.querySelectorAll<HTMLElement>('[data-panel-grid] > [data-widget-id]')];
        const tile = el?.closest<HTMLElement>('[data-widget-id]');
        const at = tile ? tiles.indexOf(tile) : -1;
        if (at < 0) return { panelId: panel.dataset.panelId, index: tiles.length };
        // Moitié droite de la tuile visée : on se range après elle.
        const r = tile!.getBoundingClientRect();
        const index = at + (x > r.left + r.width / 2 ? 1 : 0);
        return { panelId: panel.dataset.panelId, index, beforeId: tiles[index]?.dataset.widgetId };
      };

      stopGesture.current = dragSession(
        start,
        board,
        (x, y) => {
          flipAtEdge(x);
          if (ghost) ghost.style.transform = `translate(${x - start.clientX}px, ${y - start.clientY}px)`;
          const next = targetAt(x, y);
          const prev = dropRef.current;
          // Même cible qu'à l'image précédente : rien à redessiner.
          if (prev?.panelId === next?.panelId && prev?.index === next?.index) return;
          dropRef.current = next;
          setDropTarget(next);
        },
        cancelled => {
          ghost?.remove();
          const target = dropRef.current;
          if (!cancelled && target) moveWidget(widgetId, target.panelId === NEW_PANEL ? addPanel() : target.panelId, target.index);
          dropRef.current = null;
          setDraggingId(null);
          setDropTarget(null);
        }
      );
    },
    [moveWidget, addPanel, goToPage]
  );

  // ── Déplacement d'un panneau entier ──────────────────────────
  //
  // Sur les bords gauche et droit d'un panneau : une colonne à côté ; sur sa
  // moitié haute ou basse : dans sa colonne. Empilé (téléphone), il n'y a que
  // haut et bas.
  const [panelDrag, setPanelDrag] = useState<PanelDrag | null>(null);
  const panelDragRef = useRef<PanelDrag | null>(null);

  const startPanelDrag = useCallback(
    (panelId: string, start: PointerStart) => {
      const set = (next: PanelDrag | null) => {
        panelDragRef.current = next;
        setPanelDrag(next);
      };
      set({ id: panelId, target: null });

      const targetAt = (x: number, y: number): PanelDrag['target'] => {
        const el = elementAt(outerRef.current, x, y);
        const panel = el?.closest<HTMLElement>('[data-panel-id]');
        if (!panel) {
          // Sur « Ajouter un panneau » : une nouvelle colonne en fin de page.
          const last = layout.panels[layout.panels.length - 1];
          return el?.closest('[data-add-panel]') && last && last.id !== panelId ? { panelId: last.id, zone: 'right' } : null;
        }
        const id = panel.dataset.panelId!;
        if (id === panelId) return null;
        const r = panel.getBoundingClientRect();
        const fx = (x - r.left) / r.width;
        const fy = (y - r.top) / r.height;
        const zone: PanelZone = !stacked && fx < 0.22 ? 'left' : !stacked && fx > 0.78 ? 'right' : fy < 0.5 ? 'above' : 'below';
        return { panelId: id, zone };
      };

      stopGesture.current = dragSession(
        start,
        outerRef.current,
        (x, y) => {
          const next = targetAt(x, y);
          const prev = panelDragRef.current?.target;
          if (prev?.panelId === next?.panelId && prev?.zone === next?.zone) return;
          set({ id: panelId, target: next });
        },
        cancelled => {
          const target = panelDragRef.current?.target;
          if (!cancelled && target) movePanelTo(panelId, target.panelId, target.zone);
          set(null);
        }
      );
    },
    [layout.panels, stacked, movePanelTo]
  );

  // ── Redimensionnement ────────────────────────────────────────
  const resizeTo = useCallback(
    (panel: LayoutPanel, widget: GridWidget, w: number, h: number) => {
      const min = getMinSize(widget.type, widget.disposition);
      const maxW = Math.min(panel.cols, fit);
      return { w: clamp(w, Math.min(min.w, maxW), maxW), h: Math.max(min.h, h) };
    },
    [fit]
  );

  // ── Au clavier ───────────────────────────────────────────────
  //
  // Changer de place recrée ou déplace l'élément : le focus lui est rendu, pour
  // que la flèche suivante le trouve encore.
  const refocus = (selector: string) => requestAnimationFrame(() => outerRef.current?.querySelector<HTMLElement>(selector)?.focus());

  const moveByKey = useCallback(
    (widgetId: string, step: -1 | 1) => {
      const from = layout.panels.findIndex(p => p.widgets.some(w => w.id === widgetId));
      if (from < 0) return;
      const panel = layout.panels[from];
      const index = panel.widgets.findIndex(w => w.id === widgetId);
      if (index + step >= 0 && index + step < panel.widgets.length) {
        // Rang compté avant que la tuile ne quitte le sien.
        moveWidget(widgetId, panel.id, step < 0 ? index - 1 : index + 2);
      } else {
        // Au bout du panneau : le voisin.
        const next = layout.panels[from + step];
        if (!next) return;
        moveWidget(widgetId, next.id, step < 0 ? next.widgets.length : 0);
      }
      refocus(`[data-widget-id="${CSS.escape(widgetId)}"] [data-move-tile]`);
    },
    [layout.panels, moveWidget]
  );

  const resizeByKey = useCallback(
    (widgetId: string, dw: number, dh: number) => {
      const found = findWidget(layout, widgetId);
      if (found) updateWidget(widgetId, resizeTo(found.panel, found.widget, found.widget.w + dw, found.widget.h + dh));
    },
    [layout, resizeTo, updateWidget]
  );

  const movePanelByKey = useCallback(
    (panelId: string, key: string) => {
      const target = panelStep(layout, panelId, key, stacked);
      if (!target) return;
      movePanelTo(panelId, target.panelId, target.zone);
      refocus(`[data-panel-id="${CSS.escape(panelId)}"] [data-move-panel]`);
    },
    [layout, stacked, movePanelTo]
  );

  // Un seul message à la fois. Il ne survit ni à l'édition ni à la page : « Annuler » y changerait
  // une disposition déjà enregistrée ou abandonnée.
  const removedToast = useRef('');
  const removeTile = useCallback(
    (widgetId: string, label: string) => {
      const restore = removeWidget(widgetId);
      removeToast(removedToast.current);
      removedToast.current = addToast({
        title: t('layout.tileRemoved', { name: label }),
        sound: false,
        durationMs: 8000,
        actions: [{ label: t('common.cancel'), variant: 'primary', onClick: () => (isEditMode ? restore() : requestEdit(restore, true)) }],
      });
    },
    [removeWidget, addToast, removeToast, t, isEditMode]
  );
  useEffect(() => () => removeToast(removedToast.current), [isEditMode, map, removeToast]);

  // Le palier et non la largeur : un pixel de plus ou de moins ne doit pas
  // re-rendre toutes les tuiles.
  const breakpoint = resolveBreakpoint(width || 1200);
  const ctxValue = useMemo<GridCtxValue>(
    () => ({
      breakpoint,
      draggingId,
      dropTarget,
      startDrag,
      panelDrag,
      startPanelDrag,
      moveByKey,
      resizeByKey,
      movePanelByKey,
      removeTile,
      motionAllowed,
    }),
    [
      breakpoint,
      draggingId,
      dropTarget,
      startDrag,
      panelDrag,
      startPanelDrag,
      moveByKey,
      resizeByKey,
      movePanelByKey,
      removeTile,
      motionAllowed,
    ]
  );

  // ── Sélection multiple ─────────────────────────────────────
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());

  const selectionValue = useMemo<SelectionCtxValue>(
    () => ({
      selected,
      toggle: (id: string) =>
        setSelected(prev => {
          const next = new Set(prev);
          if (!next.delete(id)) next.add(id);
          return next;
        }),
      clear: () => setSelected(new Set()),
    }),
    [selected]
  );

  // Quitter le mode édition vide la sélection : un contour de sélection
  // survivant en mode consultation n'aurait plus aucune action derrière lui.
  useEffect(() => {
    if (!isEditMode) setSelected(new Set());
  }, [isEditMode]);

  // Colonnes : un panneau « sous le précédent » rejoint la colonne de celui-ci.
  const columns: { panel: LayoutPanel; index: number }[][] = [];
  layout.panels.forEach((panel, index) => {
    if (panel.below && columns.length) columns[columns.length - 1].push({ panel, index });
    else columns.push([{ panel, index }]);
  });

  // Chaque page prend les colonnes qui tiennent dans l'écran. Hors pages : une seule suite.
  const pagesOfColumns: (typeof columns)[] = [];
  // Colonnes affichées : sur la carte, toutes ; ailleurs, sans celles de droite que rien n'occupe.
  const tracks = (column: (typeof columns)[number]) => {
    const cols = Math.min(column[0].panel.cols, fit);
    return map ? cols : Math.max(...column.map(({ panel }) => usedCols(panel.widgets, cols)));
  };
  let used = Infinity;
  for (const column of columns) {
    // À leur largeur la plus étroite : `fillCol` les élargit ensuite.
    const w = tracks(column) * (FILL_MIN + GRID_GAP);
    if (used + w > pitch && (paged || !pagesOfColumns.length)) {
      pagesOfColumns.push([]);
      used = 0;
    }
    pagesOfColumns[pagesOfColumns.length - 1].push(column);
    used += w;
  }
  const pageCount = pagesOfColumns.length + (isEditMode ? 1 : 0);

  // ── Molette : de haut en bas dans un panneau qui défile, sinon de gauche à droite.
  useEffect(() => {
    const board = outerRef.current;
    if (!board || stacked) return;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      // Un geste déjà horizontal (pavé tactile) ou un zoom : le navigateur s'en charge.
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || board.scrollWidth <= board.clientWidth) return;
      const scroller = (e.target as Element).closest<HTMLElement>('[data-panel-scroll]');
      if (scroller && scroller.scrollHeight > scroller.clientHeight + 1) return;
      e.preventDefault();
      if (!paged) {
        board.scrollLeft += e.deltaY;
        return;
      }
      // Une page par coup de molette, pas une par cran.
      if (e.timeStamp - last < 400) return;
      last = e.timeStamp;
      goToPage(e.deltaY > 0 ? 1 : -1);
    };
    board.addEventListener('wheel', onWheel, { passive: false });
    return () => board.removeEventListener('wheel', onWheel);
  }, [stacked, paged, goToPage]);

  // ── Faire glisser le plateau à la souris ─────────────────────
  //
  // Au doigt le plateau se balaie déjà ; à la souris, on le saisit par n'importe
  // quel endroit qui ne soit pas un contrôle — et le clic qui finit le geste est
  // avalé, sinon la card sous le curseur ouvrirait sa fiche.
  const onBoardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const board = outerRef.current;
    if (!board || stacked || e.pointerType !== 'mouse' || e.button !== 0 || isEditMode) return;
    if ((e.target as Element).closest('button, a, input, select, textarea, [role="slider"], [role="switch"], [data-no-pan]')) return;
    const startX = e.clientX;
    const from = board.scrollLeft;
    let moved = 0;
    stopGesture.current = trackPointer(
      ev => {
        if (!moved && Math.abs(ev.clientX - startX) < 6) return;
        // Le geste suit la souris au pixel : l'aimantation des pages attend le relâché.
        board.style.scrollSnapType = 'none';
        moved = ev.clientX - startX || 1;
        board.scrollLeft = from - moved;
      },
      () => {
        if (!moved) return;
        if (paged) {
          // Un huitième d'écran suffit à tourner la page.
          const page = Math.round(from / pitch) - (Math.abs(moved) > pitch / 8 ? Math.sign(moved) : 0);
          goToPage({ page });
        }
        setTimeout(() => (board.style.scrollSnapType = ''), 500);
        const swallow = (ev: Event) => ev.stopPropagation();
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
      }
    );
  };

  // ── Appui long sur le vide : l'édition s'ouvre, comme sur l'Echo Show.
  const canEdit = useIsAdmin() && !readonly && !phone;
  const { handlers: emptyHold } = useLongPress(() => requestEdit(), EMPTY_HOLD);
  const onEmptyDown = (e: React.PointerEvent) => {
    if (canEdit && !isEditMode && !(e.target as Element).closest('[data-widget-id], button, a')) emptyHold.onPointerDown(e);
  };

  return (
    <GridCtx.Provider value={ctxValue}>
      <SelectionCtx.Provider value={selectionValue}>
        <motion.div
          ref={outerRef}
          variants={motionAllowed ? staggerGridContainer : undefined}
          initial={motionAllowed ? 'hidden' : false}
          animate='visible'
          data-board
          data-paged={paged || undefined}
          onScroll={e => paged && setPageAt(Math.round(e.currentTarget.scrollLeft / pitch))}
          {...emptyHold}
          onPointerDown={e => {
            onBoardPointerDown(e);
            onEmptyDown(e);
          }}
          // Le plateau tient dans l'écran : chaque colonne en prend toute la
          // hauteur, et ce sont les panneaux — pas la page — qui défilent.
          className={cn(
            stacked ? 'w-full' : 'absolute -inset-x-4 -inset-y-3 overscroll-x-contain px-4 py-3',
            // Une carte réduite tient en largeur : rien à faire défiler.
            // Pas de barre de défilement : on sait que le plateau se fait glisser.
            // Une page à la fois, et la suivante aimantée au relâché.
            paged && 'snap-x snap-mandatory scroll-px-4',
            !stacked && (map && scale > MAP_MIN_SCALE ? 'overflow-x-hidden' : 'overflow-x-auto scrollbar-none'),
            canEdit && 'select-none',
            panelDrag && 'cursor-grabbing select-none',
            className
          )}
        >
          <div
            ref={innerRef}
            className={cn('flex', map ? 'gap-6' : 'gap-4', stacked ? 'flex-col' : 'h-full w-max min-w-full')}
            style={scale === 1 ? undefined : { transform: `scale(${scale})`, transformOrigin: '0 0', height: `calc(100% / ${scale})` }}
          >
            {pagesOfColumns.map(page => (
              <div
                key={page[0][0].panel.id}
                className={cn(paged ? 'flex shrink-0 snap-start snap-always gap-4' : 'contents')}
                style={paged ? { width } : undefined}
              >
                {page.map(column => {
                  const head = column[0].panel;
                  // La carte garde la trame. Empilé, chaque panneau remplit l'écran ; sinon, toute la page.
                  const span = (stacked ? [column] : page).reduce((sum, c) => sum + tracks(c), 0);
                  const col = map ? GRID_COL : fillCol(span, width);
                  const total = column.reduce((sum, { panel }) => sum + (panel.weight ?? 1), 0);
                  return (
                    <div key={head.id} className={cn('flex shrink-0 flex-col', map ? 'gap-6' : 'gap-4', stacked && 'w-full')}>
                      {column.map(({ panel, index }) => (
                        <PanelSection
                          key={panel.id}
                          panel={panel}
                          // Empilés, les panneaux d'une colonne ont la largeur de sa tête.
                          cols={phone ? PHONE_COLS : Math.min(head.cols, fit)}
                          tracks={phone ? PHONE_COLS : tracks(column)}
                          col={col}
                          // Part de la hauteur de la colonne, hors panneau seul.
                          share={column.length > 1 ? Math.round(((panel.weight ?? 1) / total) * 100) : undefined}
                          // Poids des autres panneaux de la colonne : la part saisie à la main s'en déduit.
                          others={column.length > 1 ? total - (panel.weight ?? 1) : undefined}
                          stacked={stacked}
                          phone={phone}
                          readonly={!!readonly}
                          mode={map ? 'map' : isEditMode ? 'edit' : 'view'}
                          first={index === 0}
                        />
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
            {isEditMode && !map && (
              // La place vide au bout : y déposer un widget crée un panneau.
              <div
                data-new-panel
                style={stacked ? undefined : { width: paged ? width : colsWidth(4) }}
                className={cn(
                  'flex shrink-0 snap-start items-center justify-center rounded-[30px] p-6 text-center text-base text-[var(--ds-ink-muted)]',
                  stacked && 'min-h-40 w-full',
                  dropTarget?.panelId === NEW_PANEL && 'outline-2 outline-dashed outline-[var(--ds-ink)]'
                )}
              >
                {t('layout.panel.dropNew')}
              </div>
            )}
            {map && (
              <button
                data-add-panel
                onClick={addPanel}
                className={cn(
                  'flex shrink-0 flex-col items-center justify-center gap-2 rounded-[30px] border-2 border-dashed border-[var(--ds-surface-3)] text-[0.9375rem] font-semibold text-[var(--ds-ink-muted)]',
                  stacked ? 'min-h-[160px] w-full' : 'w-[200px]'
                )}
              >
                <Plus size={28} />
                {t('layout.panel.addPanel')}
              </button>
            )}
          </div>
        </motion.div>
        {paged && pageCount > 1 && (
          <nav aria-label={t('layout.grid.pages')} className='absolute -bottom-6 left-1/2 z-10 flex -translate-x-1/2'>
            {Array.from({ length: pageCount }, (_, i) => (
              <button
                key={i}
                type='button'
                aria-label={t('layout.grid.page', { value: i + 1, count: pageCount })}
                aria-current={i === pageAt ? 'page' : undefined}
                onClick={() => goToPage({ page: i })}
                className='flex h-7 min-w-7 items-center justify-center'
              >
                <span
                  className={cn(
                    'h-2 rounded-full transition-[width] duration-200',
                    i === pageAt ? 'w-5 bg-[var(--ds-ink)]' : 'w-2 bg-[var(--ds-ink-muted)]'
                  )}
                />
              </button>
            ))}
          </nav>
        )}
      </SelectionCtx.Provider>
    </GridCtx.Provider>
  );
}

const ROUND = 'flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--ds-surface-3)] aria-disabled:[&>svg]:opacity-30';

/** Trait qui montre où le panneau glissé se rangerait : dans l'écart, côté visé. */
const DROP_BAR: Record<PanelZone, string> = {
  left: '-left-[14px] inset-y-4 w-1.5',
  right: '-right-[14px] inset-y-4 w-1.5',
  above: '-top-[14px] inset-x-4 h-1.5',
  below: '-bottom-[14px] inset-x-4 h-1.5',
};

/**
 * Une tuile sur la carte des panneaux : sa place et sa taille réelles, mais son
 * icône et son nom au lieu de la card. Grands à dessein — la carte est réduite.
 */
function MiniTile({ widget, cols }: { widget: GridWidget; cols: number }) {
  const { t } = useI18n();
  const meta = META.get(widget.type);
  const Icon = meta?.icon;
  return (
    <div
      className='flex min-w-0 flex-col items-center justify-center gap-2 overflow-hidden rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-3)] p-2 text-center text-[0.9375rem] font-semibold text-[var(--ds-ink-muted)]'
      style={{ gridColumn: `span ${Math.min(widget.w, cols)}`, gridRow: `span ${widget.h}` }}
    >
      {Icon && <Icon size={28} style={{ color: iconTint(meta.color) }} />}
      <span className='max-w-full truncate'>{meta ? t(meta.label) : widget.type}</span>
    </div>
  );
}

/**
 * Un panneau : son titre — et, sur la carte, sa poignée et ses réglages —, puis
 * ses tuiles rangées sur la trame, posées sur le fond de la page.
 *
 * Il prend la hauteur de sa colonne (ou sa part, s'ils sont plusieurs) et ses
 * tuiles défilent à l'intérieur : la page, elle, ne défile jamais.
 */
function PanelSection({
  panel,
  cols,
  tracks,
  col,
  share,
  others,
  stacked,
  phone = false,
  readonly,
  mode,
  first,
}: {
  panel: LayoutPanel;
  cols: number;
  /** Colonnes affichées : sans celles de droite que rien n'occupe (`usedCols`). */
  tracks: number;
  /** Largeur d'une colonne, en px (`fillCol`) ; le téléphone a la sienne. */
  col: number;
  /** Part de la hauteur de sa colonne, en % — absente d'un panneau seul. */
  share?: number;
  others?: number;
  stacked: boolean;
  /** Téléphone : pas de fond ni de marge, le titre en tête de section, la trame fluide. */
  phone?: boolean;
  readonly: boolean;
  /** `map` : la carte des panneaux, tuiles en vignettes ; `edit` : ses tuiles en édition. */
  mode: 'view' | 'map' | 'edit';
  first: boolean;
}) {
  const { t } = useI18n();
  const isAdmin = useIsAdmin();
  const { dropTarget, draggingId, panelDrag, startPanelDrag, movePanelByKey } = useGridCtx();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const map = mode === 'map';
  const editing = mode === 'edit';
  const dropAtEnd = dropTarget?.panelId === panel.id && dropTarget.index >= panel.widgets.length;
  // Pas d'édition au téléphone : elle se fait sur la tablette.
  const controls = isAdmin && !readonly && !phone;
  const dropZone = panelDrag?.target?.panelId === panel.id ? panelDrag.target.zone : null;

  // Une barre de défilement cachée ne dit pas qu'il y a une suite : un fondu en bas le dit.
  const scrollRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || stacked) return;
    const measure = () => setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
    el.addEventListener('scroll', measure, { passive: true });
    const obs = new ResizeObserver(measure);
    obs.observe(el);
    if (el.firstElementChild) obs.observe(el.firstElementChild);
    return () => {
      el.removeEventListener('scroll', measure);
      obs.disconnect();
    };
  }, [stacked]);

  return (
    <PanelColsCtx.Provider value={cols}>
      <>
        <section
          data-panel-id={panel.id}
          style={stacked ? undefined : { flex: `${panel.weight ?? 1} 1 0%` }}
          className={cn(
            'relative flex min-h-0 w-full flex-col text-[var(--ds-ink)] transition-opacity',
            map && 'rounded-[30px] bg-[var(--ds-surface-1)] outline-2 outline-dashed outline-[var(--ds-accent)]',
            panelDrag?.id === panel.id && 'opacity-40'
          )}
        >
          {dropZone && (
            <span
              aria-hidden='true'
              className={cn('pointer-events-none absolute z-20 rounded-full bg-[var(--ds-accent)]', DROP_BAR[dropZone])}
            />
          )}

          {/* La marge est ici et non sur le panneau : sa part de hauteur reste exacte. */}
          <div className={cn('flex min-h-0 flex-1 flex-col', phone ? 'gap-2' : 'gap-4', map && 'p-6')}>
            {(panel.title || map) && (
              <div className={cn('flex shrink-0 items-center gap-2', !phone && 'min-h-11', map && 'gap-3')}>
                {map && controls && (
                  <button
                    onPointerDown={e => {
                      if (e.button !== 0) return;
                      e.preventDefault();
                      startPanelDrag(panel.id, e);
                    }}
                    onKeyDown={e => {
                      if (!e.key.startsWith('Arrow')) return;
                      e.preventDefault();
                      movePanelByKey(panel.id, e.key);
                    }}
                    data-move-panel
                    aria-keyshortcuts='ArrowLeft ArrowRight ArrowUp ArrowDown'
                    aria-label={t('layout.panel.drag')}
                    title={t('layout.panel.drag')}
                    className={cn(ROUND, 'group relative size-14.5 cursor-grab touch-none active:cursor-grabbing')}
                  >
                    <GripVertical size={18} />
                    <KeyHint keys={stacked ? '↑ ↓' : '← → ↑ ↓'} className='left-0 top-full z-10 mt-2' />
                  </button>
                )}
                <h2
                  className={cn(
                    'min-w-0 flex-1 truncate',
                    phone ? 'text-lg font-bold' : 'mx-2 text-xl font-semibold',
                    !panel.title && 'text-[var(--ds-ink-muted)]'
                  )}
                >
                  {panel.title || (map ? t('layout.panel.untitled') : '')}
                </h2>
                {map && controls && (
                  <button
                    onClick={() => setSettingsOpen(true)}
                    aria-label={t('layout.panel.settings')}
                    title={t('layout.panel.settings')}
                    className={cn(ROUND, 'size-14.5')}
                  >
                    <SlidersHorizontal size={18} />
                  </button>
                )}
              </div>
            )}

            <div
              ref={scrollRef}
              data-panel-scroll
              className={cn(
                // 4 px autour : le contour des tuiles en édition dépasse, et le défilement le rognerait.
                !stacked && '-m-1 min-h-0 flex-1 p-1',
                !stacked && (map ? 'overflow-hidden' : 'overflow-y-auto overscroll-y-contain scrollbar-none'),
                more && '[mask-image:linear-gradient(to_bottom,#000_calc(100%-44px),transparent)]'
              )}
            >
              <div
                data-panel-grid
                className={cn(
                  'rounded-[var(--ds-radius-lg)]',
                  // Un panneau sans tuile ni cadre ne se verrait pas.
                  editing && !panel.widgets.length && 'min-h-44 outline-dashed outline-2 outline-[var(--ds-ink-muted)]',
                  dropAtEnd && draggingId && 'outline-dashed outline-2 outline-[var(--ds-accent)]'
                )}
                style={{
                  display: 'grid',
                  gridTemplateColumns: phone ? `repeat(${tracks}, minmax(0, 1fr))` : `repeat(${tracks}, ${col}px)`,
                  gridAutoRows: `${GRID_ROW}px`,
                  // `dense` : une petite tuile comble le trou laissé par une grande.
                  gridAutoFlow: 'row dense',
                  gap: phone ? PHONE_GAP : GRID_GAP,
                  // Un panneau vide garde sa largeur : on voit où déposer.
                  minWidth: phone ? undefined : tracks * col + (tracks - 1) * GRID_GAP,
                }}
              >
                {panel.widgets.map(widget => {
                  const Component = WIDGET_COMPONENTS[widget.type];
                  // Un type que ce bundle ne connaît pas (`rooms` de la 3.x, ou un
                  // widget plus récent) : gardé dans la configuration, mais tu,
                  // ici comme dans la carte — elle l'affichait sous son nom brut.
                  if (!Component) return null;
                  if (map) return <MiniTile key={widget.id} widget={widget} cols={cols} />;
                  return (
                    <GridItem key={widget.id} id={widget.id} widget={widget} menu={controls}>
                      <Component />
                    </GridItem>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
        <PanelSettings
          panel={panel}
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          first={first}
          share={share}
          others={others}
        />
      </>
    </PanelColsCtx.Provider>
  );
}

/** Une ligne de réglage : un libellé, et son contrôle à droite. */
const SETTING_ROW = 'flex items-center justify-between gap-3 rounded-[var(--ds-radius-xl)] bg-[var(--ds-sheet-section)] p-4';

/** Les flèches du clavier règlent comme − et +. Un champ garde les siennes. À la limite, − et + restent focalisables : `disabled` ferait perdre le focus. */
const onStepKey = (min: boolean, max: boolean, step: (delta: -1 | 1) => void) => (e: React.KeyboardEvent) => {
  const d = /^Arrow(Left|Down)$/.test(e.key) ? -1 : /^Arrow(Right|Up)$/.test(e.key) ? 1 : 0;
  if (!d || e.target instanceof HTMLInputElement) return;
  e.preventDefault();
  if (d < 0 ? !min : !max) step(d);
};

/** − valeur + : le pas de réglage commun à la largeur et à la hauteur. */
function Stepper({
  label,
  value,
  onChange,
  min,
  max,
  less,
  more,
}: {
  label: string;
  value: string;
  onChange: (delta: -1 | 1) => void;
  min: boolean;
  max: boolean;
  less: string;
  more: string;
}) {
  return (
    <div className={SETTING_ROW}>
      <span className='text-[0.9375rem] font-bold'>{label}</span>
      <div className='flex items-center gap-2' onKeyDown={onStepKey(min, max, onChange)}>
        <button onClick={() => min || onChange(-1)} aria-disabled={min} aria-label={less} className={ROUND}>
          <Minus size={18} />
        </button>
        <span className='min-w-[9ch] text-center text-sm tabular-nums'>{value}</span>
        <button onClick={() => max || onChange(1)} aria-disabled={max} aria-label={more} className={ROUND}>
          <Plus size={18} />
        </button>
      </div>
    </div>
  );
}

/** Hauteur d'un panneau : −/+ pour un cran, ou un pourcentage saisi à la main. */
function HeightRow({
  share,
  onStep,
  onType,
  min,
  max,
}: {
  share: number;
  onStep: (delta: number) => void;
  onType: (share: number) => void;
  min: boolean;
  max: boolean;
}) {
  const { t } = useI18n();
  const commit = (input: HTMLInputElement) => {
    const typed = Math.round(Number(input.value));
    // Illisible ou vide : on garde la part actuelle plutôt que de la deviner.
    const next = input.value === '' || !Number.isFinite(typed) ? share : Math.min(PANEL_SHARE_MAX, Math.max(PANEL_SHARE_MIN, typed));
    input.value = String(next);
    if (next !== share) onType(next);
  };
  return (
    <div className={SETTING_ROW}>
      <span className='text-[0.9375rem] font-bold'>{t('layout.panel.height')}</span>
      <div className='flex items-center gap-2' onKeyDown={onStepKey(min, max, onStep)}>
        <button onClick={() => min || onStep(-1)} aria-disabled={min} aria-label={t('layout.panel.shorter')} className={ROUND}>
          <Minus size={18} />
        </button>
        <span className='flex items-center gap-1 text-sm tabular-nums'>
          {/* `key` : la valeur suit les boutons − et +, la saisie ne la réécrit qu'à la validation. */}
          <input
            key={share}
            type='number'
            inputMode='numeric'
            min={PANEL_SHARE_MIN}
            max={PANEL_SHARE_MAX}
            defaultValue={share}
            aria-label={t('layout.panel.heightInput')}
            onBlur={e => commit(e.currentTarget)}
            onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
            className='h-11 w-14 rounded-[var(--ds-radius-sm)] bg-[var(--ds-surface-3)] text-center font-semibold outline-none'
          />
          {t('layout.panel.heightSuffix')}
        </span>
        <button onClick={() => max || onStep(1)} aria-disabled={max} aria-label={t('layout.panel.taller')} className={ROUND}>
          <Plus size={18} />
        </button>
      </div>
    </div>
  );
}

/** Réglages d'un panneau, dans une feuille : titre, largeur, hauteur, colonne, suppression. */
function PanelSettings({
  panel,
  open,
  onClose,
  first,
  share,
  others,
}: {
  panel: LayoutPanel;
  open: boolean;
  onClose: () => void;
  first: boolean;
  share?: number;
  others?: number;
}) {
  const { t } = useI18n();
  const { updatePanel, removePanel } = useDashboardLayout();
  const [confirming, setConfirming] = useState(false);
  const weight = panel.weight ?? 1;

  return (
    <Sheet open={open} onClose={onClose} title={panel.title || t('layout.panel.untitled')} closeLabel={t('common.close')}>
      <div className='flex flex-col gap-3'>
        <label className='flex flex-col gap-2 rounded-[var(--ds-radius-xl)] bg-[var(--ds-sheet-section)] p-4'>
          <span className='text-[0.9375rem] font-bold'>{t('layout.panel.title')}</span>
          <input
            value={panel.title ?? ''}
            onChange={e => updatePanel(panel.id, { title: e.target.value || undefined })}
            placeholder={t('layout.panel.untitled')}
            className='h-11 rounded-[var(--ds-radius-sm)] bg-[var(--ds-surface-3)] px-3 text-[1.0625rem] font-semibold outline-none placeholder:text-[var(--ds-ink-muted)]'
          />
        </label>

        {/* Dans une colonne, les panneaux ont la largeur de celui du haut. */}
        {!panel.below && (
          <Stepper
            label={t('layout.panel.width_label')}
            value={t('layout.panel.width', { value: panel.cols })}
            onChange={d => updatePanel(panel.id, { cols: panel.cols + d })}
            min={panel.cols <= PANEL_COLS_MIN}
            max={panel.cols >= PANEL_COLS_MAX}
            less={t('layout.panel.narrower')}
            more={t('layout.panel.wider')}
          />
        )}

        {share !== undefined && others !== undefined && (
          <HeightRow
            share={share}
            onStep={d => updatePanel(panel.id, { weight: weight + d })}
            onType={value => updatePanel(panel.id, { weight: weightForShare(value, others) })}
            min={weight <= 1}
            max={weight >= 6}
          />
        )}

        {!first && (
          <button
            role='switch'
            aria-checked={!!panel.below}
            onClick={() => updatePanel(panel.id, { below: !panel.below || undefined })}
            className={cn(SETTING_ROW, 'text-left')}
          >
            <span>
              <span className='block text-[0.9375rem] font-bold'>{t('layout.panel.below')}</span>
              <span className='block text-sm text-[var(--ds-ink-muted)]'>{t('layout.panel.belowDesc')}</span>
            </span>
            <SwitchTrack on={!!panel.below} />
          </button>
        )}

        {/* Vide, il part d'un geste ; avec des tuiles, on confirme. */}
        <button
          onClick={() => {
            if (panel.widgets.length && !confirming) return setConfirming(true);
            onClose();
            removePanel(panel.id);
          }}
          className='flex h-12 items-center justify-center gap-2 rounded-[var(--ds-radius-pill)] bg-[var(--ds-alert-fill)] text-[0.9375rem] font-semibold text-white'
        >
          <Trash2 size={18} />
          {confirming ? t('layout.panel.removeConfirm') : t('layout.panel.remove')}
        </button>
      </div>
    </Sheet>
  );
}

/**
 * Applique l'icône et la couleur d'une règle d'état, si l'une est satisfaite.
 *
 * Sans règle active, rend les enfants tels quels : pas de fournisseur inutile
 * dans l'arbre pour les cards — la quasi-totalité — qui n'en configurent aucune.
 */
function StateStyled({
  id,
  override,
  config,
  children,
}: {
  id: string;
  override: { icon?: string; color?: string } | null;
  config: Record<string, unknown> | undefined;
  children: ReactNode;
}) {
  const merged = useMemo(() => {
    if (!override || !config) return null;
    return {
      [id]: {
        ...config,
        ...(override.icon ? { icon: override.icon } : {}),
        ...(override.color ? { iconColor: override.color } : {}),
      },
    } as unknown as WidgetConfigs;
  }, [id, override, config]);

  if (!merged) return children;
  return <WidgetConfigOverride configs={merged}>{children}</WidgetConfigOverride>;
}

/**
 * Voile d'une tuile dont l'entité est `unavailable`. Une seule règle pour les
 * trente types de card : la card reste dessous, atténuée, et le voile dit
 * pourquoi. Il laisse passer les appuis — la fiche explique la panne.
 */
/** Ces cards écrivent déjà « Indisponible » à la place de l'état : la mention du voile ferait doublon. */
const SAYS_UNAVAILABLE = new Set(['sensor', 'weather', 'cover', 'lock', 'vacuum', 'tempo', 'chip']);

function UnavailableVeil({ said }: { said: boolean }) {
  const { t } = useI18n();
  return (
    <div
      data-unavailable
      // La mention en bas à droite : au centre ou en haut, elle cachait le nom de l'appareil ou sa valeur.
      className='pointer-events-none absolute inset-0 z-[5] flex items-end justify-end rounded-[var(--ds-radius-lg)] bg-[color-mix(in_srgb,var(--ds-ground)_60%,transparent)] p-3'
    >
      {!said && (
        <span className='rounded-[var(--ds-radius-pill)] bg-[var(--ds-surface-3)] px-3 py-1 text-xs font-semibold text-[var(--ds-ink)]'>
          {t('common.unavailable')}
        </span>
      )}
    </div>
  );
}

// Memoized widget content
const MemoChildren = memo(function MemoChildren({
  children,
  isEditMode,
  onClick,
  onLongPress,
  dimmed,
}: {
  children: ReactNode;
  isEditMode: boolean;
  onClick?: (rect: DOMRect) => void;
  onLongPress?: (rect: DOMRect) => void;
  dimmed?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const {
    handlers: longPressHandlers,
    moved,
    held,
  } = useLongPress(() => {
    if (onLongPress && ref.current) onLongPress(ref.current.getBoundingClientRect());
  }, 500);
  return (
    <div
      ref={ref}
      // Sous le calque d'édition, les boutons de la card ne répondent à rien : ni à la souris, ni à Tab.
      inert={isEditMode}
      className={`h-full overflow-hidden${isEditMode ? ' pointer-events-none select-none' : ''}${onClick && !isEditMode ? ' cursor-pointer' : ''}`}
      onClickCapture={e => {
        // L'appui long a ouvert la fiche : le `click` du relâchement ne doit pas
        // aussi basculer la lampe sous le doigt.
        if (held.current) e.stopPropagation();
      }}
      onClick={e => {
        // Un glissement (jauge de thermostat, curseur de luminosité) se termine
        // par un `click` sur la card : il ne doit pas ouvrir la fiche.
        if (moved.current) return;
        // Un contrôle de la card (flèche de volet, bascule) a déjà agi : le clic
        // qui en remonte n'est pas un appui sur la card.
        const control = (e.target as Element).closest(CARD_CONTROLS);
        if (control && ref.current?.contains(control)) return;
        if (onClick && ref.current) onClick(ref.current.getBoundingClientRect());
      }}
      {...(onLongPress && !isEditMode ? longPressHandlers : {})}
      style={{
        borderRadius: 'var(--ds-radius-lg)',
        opacity: dimmed ? 0 : 1,
        transition: 'opacity 0.25s ease',
        // Isole chaque widget : un re-rendu dans une card (une valeur de
        // capteur qui bouge) ne peut plus invalider le layout ni le paint des
        // autres. `paint` est sans effet visuel ici, l'élément est déjà
        // `overflow-hidden`.
        contain: 'layout paint style',
      }}
    >
      {children}
    </div>
  );
});

/**
 * Une tuile : la card, ses gestes (fiche, actions, conditions, styles d'état)
 * et, en édition, le calque qui la déplace et la redimensionne. Sa place vient
 * de son rang dans le panneau ; elle n'en connaît que sa taille.
 */
export function GridItem({
  id,
  widget: given,
  children,
  readonly,
  menu,
}: {
  id: string;
  /** Fourni par le panneau ; sinon cherché dans la page (plan). */
  widget?: GridWidget;
  children: ReactNode;
  readonly?: boolean;
  /** L'appui long ouvre le menu de la tuile (retirer, régler…) au lieu de la fiche. */
  menu?: boolean;
}) {
  const { layout, updateWidget, duplicateWidget } = useDashboardLayout();
  const { isEditMode: ctxEditMode } = useEditMode();
  const { breakpoint, draggingId, dropTarget, startDrag, moveByKey, resizeByKey, removeTile, motionAllowed } = useGridCtx();
  const panelCols = useContext(PanelColsCtx);
  const phone = useIsPhone();
  // Hauteur du contenu d'une card qui le suit au téléphone (`useFitHeight`), 0 sinon.
  const [fitPx, setFitPx] = useState(0);
  const fitHeight = useMemo(() => ({ id, report: setFitPx }), [id]);
  // Relevé du démarrage : la première card affichée (Outils de développement).
  useEffect(() => markStartup('widget'), []);
  const [menuAt, setMenuAt] = useState<DOMRect | null>(null);
  const [sizing, setSizing] = useState(false);
  const { openMoreInfo, state: moreInfoState } = useMoreInfo();
  const { getWidgetConfig, setEditingWidgetId } = useWidgetConfig();
  const selection = useGridSelection();
  const { t } = useI18n();
  const isEditMode = ctxEditMode && !readonly;

  const widget = given ?? findWidget(layout, id)?.widget;
  const hasMoreInfo = widget ? MORE_INFO_WIDGET_TYPES.includes(widget.type) : false;

  const handleMoreInfoClick = useCallback(
    (rect: DOMRect) => {
      if (!widget) return;
      const config = getWidgetConfig(id) as Record<string, unknown> | undefined;
      // Ne prendre que `entityId` : le repli « premier champ qui ressemble à une
      // entité » attrapait des entités annexes (le `selectorEntity` d'une card
      // caméra, par exemple). Les modales qui n'ont pas d'`entityId` en config
      // résolvent déjà la leur depuis `widgetId`.
      const entityId = typeof config?.entityId === 'string' ? config.entityId : '';
      openMoreInfo(id, widget.type, entityId, rect);
    },
    [id, widget, getWidgetConfig, openMoreInfo]
  );

  // ── Actions configurables (tap / hold) ──────────────────────────────────────
  //
  // Branché **ici**, et pas dans chaque card : les trente composants n'ont rien
  // à savoir de la navigation ni des appels de service, et une action ajoutée à
  // `useCardActions` vaut aussitôt pour tous.
  const runAction = useCardActions();

  const makeHandler = useCallback(
    (which: 'tapAction' | 'holdAction') => (rect: DOMRect) => {
      const config = getWidgetConfig(id) as (Record<string, unknown> & WidgetConfig) | undefined;
      const entityId = typeof config?.entityId === 'string' ? config.entityId : '';
      // `false` = action non prise en charge (`default`, ou `more-info` qui a
      // besoin du cadre de la card pour s'animer).
      if (runAction(config?.[which], entityId)) return;
      if (hasMoreInfo) handleMoreInfoClick(rect);
    },
    [id, getWidgetConfig, runAction, hasMoreInfo, handleMoreInfoClick]
  );

  // ── Visibilité conditionnelle et styles d'état ──────────────────────────────
  //
  // Un seul abonnement pour les deux : ce sont le plus souvent les mêmes
  // entités, et deux abonnements doubleraient les rendus sans rien apporter.
  const conditionalConfig = getWidgetConfig(id) as (Record<string, unknown> & WidgetConfig) | undefined;
  const visibility = conditionalConfig?.visibility;
  const stateStyles = conditionalConfig?.stateStyles;

  const watchedIds = useMemo(
    () => [...new Set([...visibilityEntityIds(visibility), ...stateStyleEntityIds(stateStyles)])],
    [visibility, stateStyles]
  );
  const watched = useEntities(watchedIds);
  const states = useMemo(() => Object.fromEntries(watchedIds.map(eid => [eid, watched[eid]?.state])), [watchedIds, watched]);
  // L'entité principale perdue par Home Assistant : la card affichait son
  // dernier état comme si de rien n'était (« Éteint », « 0° »). Un booléen et
  // non l'entité : la tuile ne se re-rend qu'au passage à `unavailable`.
  const mainEntityId = typeof conditionalConfig?.entityId === 'string' ? conditionalConfig.entityId : '';
  const unavailable = useHass(s => !!mainEntityId && s.entities?.[mainEntityId]?.state === 'unavailable');
  const friendlyName = useHass(s => s.entities?.[mainEntityId]?.attributes?.friendly_name);

  const visible = useMemo(() => isVisible(visibility, breakpoint, states), [visibility, breakpoint, states]);
  const styleOverride = useMemo(() => matchStateStyle(stateStyles, breakpoint, states), [stateStyles, breakpoint, states]);

  const config = conditionalConfig;
  // Un geste reste inerte si rien n'est configuré *et* que la card n'a pas de
  // fiche : inutile de rendre le curseur cliquable pour rien.
  const hasTap =
    (hasMoreInfo && !MORE_INFO_ON_HOLD.has(widget?.type ?? '')) || (config?.tapAction && config.tapAction.action !== 'default');
  const hasHold = hasMoreInfo || (config?.holdAction && config.holdAction.action !== 'default');

  const memoOnClick = useMemo(() => (!isEditMode && hasTap ? makeHandler('tapAction') : undefined), [isEditMode, hasTap, makeHandler]);
  const memoOnLongPress = useMemo(
    () => (!isEditMode && hasHold ? makeHandler('holdAction') : undefined),
    [isEditMode, hasHold, makeHandler]
  );

  // Au clavier : un bouton par action, chacun nommé par ce qu'il fait. Une touche ne sait pas
  // « maintenir », et « Détails » ne doit pas lancer le service posé sur l'appui simple.
  const keyActions: { name: 'openTile' | 'tapTile' | 'holdTile'; run: (rect: DOMRect) => void }[] = [];
  for (const [run, action, name] of [
    [memoOnClick, config?.tapAction?.action, 'tapTile'],
    [memoOnLongPress, config?.holdAction?.action, 'holdTile'],
  ] as const) {
    if (!run || action === 'none') continue;
    if (action && action !== 'default' && action !== 'more-info') keyActions.push({ name, run });
    else if (hasMoreInfo && !keyActions.some(a => a.name === 'openTile')) keyActions.push({ name: 'openTile', run });
  }

  // Un appui long choisi par l'utilisateur passe avant le menu, qui propose la fiche s'il la remplace.
  const ownHold = !!config?.holdAction && config.holdAction.action !== 'default';
  const closeMenu = useCallback(() => setMenuAt(null), []);
  const closeSizes = useCallback(() => setSizing(false), []);

  if (!widget) return null;

  // Masquée par ses conditions — mais **jamais en mode édition** : une card
  // invisible serait impossible à sélectionner pour corriger sa condition, et
  // on ne saurait même pas qu'elle existe. En édition elle reste là, atténuée.
  if (!visible && !isEditMode) return null;

  const isDragging = draggingId === id;
  const isSelected = selection.selected.has(id);
  // La tuile visée par un déplacement : on se rangera devant elle.
  const isDropTarget = !isDragging && dropTarget?.beforeId === id;
  const metaLabel = META.get(widget.type)?.label;
  const label = metaLabel ? t(metaLabel) : widget.type;
  const isWidgetModalOpen = !isEditMode && moreInfoState?.widgetId === id;

  const gridStyle: React.CSSProperties = {
    // Plus large que ce que l'écran laisse au panneau : ramenée à sa largeur. Au téléphone, 3 colonnes
    // sur 4 laisseraient un quart vide : toute la largeur. Texte agrandi : la colonne du téléphone ne
    // peut pas grandir, la tuile en prend donc davantage.
    gridColumn: `span ${phone && widget.w * TEXT_SCALE >= 3 ? panelCols : Math.min(phone ? Math.ceil(widget.w * TEXT_SCALE) : widget.w, panelCols)}`,
    gridRow: `span ${phone && fitPx ? Math.ceil((fitPx + PHONE_GAP) / (GRID_ROW + PHONE_GAP)) : widget.h}`,
    opacity: isDragging ? 0.25 : visible ? 1 : 0.35,
    transition: 'opacity 0.2s ease, box-shadow 0.2s ease, scale 0.15s ease-out',
    boxShadow: isDropTarget ? '-6px 0 0 0 var(--ds-ink)' : isSelected ? '0 0 0 3px var(--ds-accent)' : 'none',
    // Sans fond : le gris que les cards se partagent devient transparent sous cette tuile.
    ...(conditionalConfig?.noBackground ? ({ '--ds-surface-2': 'transparent' } as React.CSSProperties) : {}),
  };

  return (
    <motion.div
      variants={motionAllowed ? staggerGridItem : undefined}
      // `pointer-events-auto` : l'écran de veille rend la grille dans un
      // conteneur `pointer-events-none` pour laisser passer les balayages entre
      // les cards — chaque card doit y rester cliquable.
      // Sous une guirlande, la card se serre pour lui laisser la place.
      className={cn(
        'relative h-full pointer-events-auto rounded-[var(--ds-radius-lg)] has-[>.xmas-garland]:p-2',
        (menuAt || sizing) && 'scale-96'
      )}
      style={gridStyle}
      data-widget-id={id}
      onClickCapture={e => {
        // `Capture` : l'overlay avale les clics. Intercepter à la descente est
        // le seul moyen de voir le geste avant lui.
        if (!isEditMode || (!e.shiftKey && !e.ctrlKey && !e.metaKey)) return;
        e.preventDefault();
        e.stopPropagation();
        selection.toggle(id);
      }}
    >
      {/* Une horloge nue ou une card sans fond n'a pas de bord à décorer. */}
      {widget.type !== 'greeting' && !config?.noBackground && <TileGarland />}
      <WidgetIdCtx.Provider value={id}>
        <FitHeightCtx.Provider value={fitHeight}>
          {/* Style d'état : la config vue par la card est celle de l'utilisateur
            avec l'icône et la couleur de la règle satisfaite par-dessus. Passer
            par la surcharge de config déjà en place évite d'inventer un second
            canal, et laisse les trente composants inchangés. */}
          <StateStyled id={id} override={styleOverride} config={conditionalConfig}>
            <WidgetErrorBoundary label={label}>
              <MemoChildren
                isEditMode={isEditMode}
                dimmed={isWidgetModalOpen}
                onClick={memoOnClick}
                onLongPress={menu && !ownHold ? setMenuAt : memoOnLongPress}
              >
                {children}
              </MemoChildren>
            </WidgetErrorBoundary>
            {unavailable && !isEditMode && (
              <UnavailableVeil said={SAYS_UNAVAILABLE.has(widget.type) || (widget.type === 'automation' && widget.h === 1)} />
            )}
          </StateStyled>
        </FitHeightCtx.Provider>
      </WidgetIdCtx.Provider>
      {keyActions.map(({ name, run }) => {
        const text = t(`layout.grid.${name}`, { name: String(config?.name || friendlyName || label) });
        return (
          // La card contient déjà des boutons : elle ne peut pas en être un. Celui-ci la couvre sans prendre la souris.
          <button
            key={name}
            type='button'
            aria-label={text}
            onClick={e => run(e.currentTarget.getBoundingClientRect())}
            className='group pointer-events-none absolute inset-0 z-[6]'
            // Contour rentré, à l'arrondi de la tuile : le panneau rogne ce qui dépasse.
            style={{ borderRadius: 'var(--ds-radius-lg)', outlineOffset: -2 }}
          >
            {/* Une action choisie par l'utilisateur part aussitôt : on lit laquelle avant d'appuyer. */}
            {name !== 'openTile' && <KeyHint keys={text} className='inset-x-2 bottom-2 truncate' />}
          </button>
        );
      })}
      {isEditMode && (
        <GridItemOverlay
          label={label}
          widget={widget}
          onDragStart={startDrag}
          onMoveKey={moveByKey}
          onResizeKey={resizeByKey}
          onConfigure={() => setEditingWidgetId(id)}
          onSize={() => setSizing(true)}
          onRemove={() => removeTile(id, label)}
        />
      )}
      {menu && !isEditMode && (
        <PopMenu
          anchor={menuAt}
          label={t('layout.menu.label', { name: label })}
          onClose={closeMenu}
          groups={[
            [
              ...(hasMoreInfo && !(hasTap && (!config?.tapAction || config.tapAction.action === 'default'))
                ? [{ label: t('layout.menu.details'), Icon: Info, onSelect: () => menuAt && handleMoreInfoClick(menuAt) }]
                : []),
              { label: t('layout.menu.remove'), Icon: Minus, onSelect: () => requestEdit(() => removeTile(id, label)) },
              { label: t('layout.menu.duplicate'), Icon: Copy, onSelect: () => requestEdit(() => void duplicateWidget(id)) },
              { label: t('layout.menu.configure'), Icon: Settings, onSelect: () => requestEdit(() => setEditingWidgetId(id)) },
              ...(widget.static
                ? []
                : [{ label: t('layout.menu.resize'), Icon: MoveDiagonal, onSelect: () => requestEdit(() => setSizing(true)) }]),
            ],
            [
              { label: t('layout.menu.add'), Icon: Plus, onSelect: () => requestEdit('add') },
              { label: t('layout.menu.edit'), Icon: PencilLine, onSelect: () => requestEdit() },
            ],
          ]}
        />
      )}
      {menu && (
        <TileSizeSheet
          open={sizing}
          onClose={closeSizes}
          widget={widget}
          cols={panelCols}
          onPick={({ w, h }) => (isEditMode ? updateWidget(id, { w, h }) : requestEdit(() => updateWidget(id, { w, h }), true))}
        />
      )}
    </motion.div>
  );
}
