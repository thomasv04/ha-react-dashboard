import { lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { useHass } from '@hakit/core';
import {
  Box as BoxIcon,
  ChevronLeft,
  Compass,
  DoorOpen,
  History as HistoryIcon,
  Image as ImageIcon,
  LayoutGrid,
  Layers,
  Map as MapIcon,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Thermometer,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { usePages, type FloorplanConfig } from '@/context/PageContext';
import { usePanel } from '@/context/PanelContext';
import { useCustomPanels } from '@/context/CustomPanelContext';
import { resolveIcon, useIconCatalog } from '@/lib/lucide-icon-map';
import { useDashboardLayout, useEditMode, type FloorplanPos, type GridWidget } from '@/context/DashboardLayoutContext';
import { useWidgetConfig } from '@/context/WidgetConfigContext';
import { useMoreInfoOptional } from '@/context/MoreInfoContext';
import { useScreensaverPlan, useWallPanel } from '@/context/WallPanelContext';
import { ChipTapContext } from '@/context/ChipTapContext';
import { FreeGridScope } from '@/components/layout/DashboardGrid';
import { AlarmModeModal } from '@/components/cards/AlarmCard/AlarmCard';
import { EntityPicker } from '@/components/layout/WidgetEditModal/EntityPicker';
import { PanelSelectField } from '@/components/layout/WidgetEditModal/PanelSelectField';
import { ImageBackgroundPicker } from '@/components/layout/ThemeControlsModal/ImageBackgroundPicker';
import { DEFAULT_WIDGET_CONFIGS } from '@/widgets';
import { useEntities } from '@/hooks/useEntities';
import { useElementBox } from '@/hooks/useWidgetSize';
import { useFormats } from '@/hooks/useFormats';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useLowPowerMotion } from '@/hooks/useLowPowerMotion';
import { staggerGridContainer } from '@/lib/motion-variants';
import { assetUrl } from '@/lib/api-base';
import { colorAlpha } from '@/lib/color-value';
import { useTheme } from '@/context/ThemeContext';
import {
  cloudiness,
  cloudLook,
  containSize,
  DEFAULT_NIGHT_LIGHT,
  DRAFT_COLOR,
  frostOf,
  isNightDimmed,
  isPresence,
  lightColor,
  lightGlow,
  MODEL_SIZE,
  cableFlow,
  chipKind,
  CHIP_KINDS,
  type ChipKind,
  normalizeAnchor,
  normalizeCables,
  normalizeParts,
  normalizeRooms,
  normalizeSolar,
  solarFrame,
  solarGlow,
  type FloorplanSolar,
  normalizePos,
  openness,
  partFrame,
  pointInPolygon,
  polygonCentroid,
  polylineMidpoint,
  precipitation,
  skyColors,
  stateAt,
  sunPosition,
  temperatureOf,
  humidityOf,
  thermalColor,
  type FloorplanCable,
  type FloorplanPart,
  type Vec3,
} from '@/lib/floorplan';
import {
  familyKind,
  frontShutter,
  isContact,
  linkCandidates,
  normalizeOpenings,
  openingLabel,
  shutsInFront,
  suggestLinks,
  typedOpenings,
  type FloorplanOpenings,
  type ModelOpenings,
  type OpeningKind,
  type OpeningLink,
} from '@/lib/floorplan-openings';
import { friendlyName } from '@/lib/ha-service';
import { cn, isTypingTarget } from '@/lib/utils';
import { useI18n } from '@/i18n';
import type { ChipCardConfig, WidgetConfig } from '@/types/widget-configs';
import type { CableProp, FloorOverlay, Floorplan3DHandle, Lamp, OpeningProp, PartProp, Project, SolarProp } from './Floorplan3D';
import { FloorplanColumn } from './FloorplanColumn';
import { LockBadge, SkyWeather, StatusChips } from './FloorplanHud';
import { ChipFilter, HomePill, LevelPicker, LightPopover } from './FloorplanControls';
import { FloorplanItem } from './FloorplanItem';
import { LampList } from './FloorplanLamps';
import { DraftPopover, type Around } from './FloorplanDrawn';
import { OpeningPopover, OpeningsTab } from './FloorplanOpenings';
import { PartList, PartPopover } from './FloorplanParts';
import { CableList, CableOverlay, CablePopover, SolarList, SolarPopover } from './FloorplanCables';
import { ReplayBar } from './FloorplanReplay';
import { RoomList, RoomNamePopover } from './FloorplanRooms';
import { Clouds, Weather } from './FloorplanWeather';
import { useReplay } from './useReplay';
import { ModelPicker } from './ModelPicker';
import { EmptyTab, Segmented, SettingsPanel, ToggleRow, type SettingsTab, type Tool } from './FloorplanSettings';
import { layoutWidgets } from '@/lib/panel-grid';

// three.js ne se télécharge que pour une page qui a une maquette.
const Floorplan3D = lazy(() => import('./Floorplan3D'));

/** `vite --mode mock` : de quoi essayer la page sans Home Assistant. */
const MOCK = import.meta.env.MODE === 'mock';
const HOUR_MS = 3_600_000;

/** Proportions supposées tant que l'image n'est pas chargée. */
const DEFAULT_ASPECT = 16 / 9;

/**
 * Clarté de nuit en cours de réglage : la maquette passe à la nuit noire, même
 * en plein jour, et y reste ce temps (ms) après qu'on a lâché le curseur.
 */
const NIGHT_PREVIEW_MS = 2500;
const NIGHT_PREVIEW_ELEVATION = -20;

/** Porte, fenêtre ou volet en cours de dessin : son premier coin (et où il est à l'écran, en %), puis l'élément entier. */
type PartDraft = { a: Vec3; from: { x: number; y: number }; part?: FloorplanPart; around?: { left: number; right: number; y: number } };

/** Aperçu entrouvert d'un élément dessiné : on voit de quel côté s'ouvre la porte, où descend le volet. */
const DRAFT_OPENNESS = 0.35;
/** Pendant qu'on lie une vraie porte, elle s'ouvre et se ferme : un mouvement tous les… (ms). */
const PREVIEW_MS = 1600;
/**
 * Étoiles du ciel de nuit : quelques points par tuile, deux tailles de tuile
 * pour que la répétition ne se voie pas. Fixes : rien à animer, rien à payer.
 */
const STARS = {
  backgroundImage: [
    'radial-gradient(1px 1px at 12% 18%, #fff 60%, transparent)',
    'radial-gradient(1px 1px at 37% 64%, #fff 60%, transparent)',
    'radial-gradient(1.5px 1.5px at 58% 27%, #fff 60%, transparent)',
    'radial-gradient(1px 1px at 81% 72%, #dfe7ff 60%, transparent)',
    'radial-gradient(1px 1px at 69% 9%, #fff 60%, transparent)',
    'radial-gradient(1.5px 1.5px at 23% 88%, #fff 60%, transparent)',
    'radial-gradient(1px 1px at 91% 41%, #cfd9ff 60%, transparent)',
  ].join(', '),
  backgroundSize: [...Array(4).fill('230px 230px'), ...Array(3).fill('370px 370px')].join(', '),
};

/** Pièces : leur contour, en édition. */
const ROOM_COLOR = '#60a5fa';
/** Le sol d'une pièce où quelqu'un est là. */
const PRESENCE_COLOR = '#f59e0b';
/** En deçà (px) du premier sommet d'une pièce, du dernier point d'un câble, un clic ferme l'une, finit l'autre. */
const CLOSE_PX = 14;

/** Centre d'une pièce, à hauteur de son sol : là où s'écrit son nom. */
const roomCenter = ({ y, points }: { y: number; points: [number, number][] }): Vec3 => {
  const [x, z] = polygonCentroid(points);
  return [x, y, z];
};

/** Câble en cours de tracé : ses points, puis — tracé jusqu'au bout — le câble, dont on choisit l'entité. */
type CableDraft = { points: Vec3[]; cable?: FloorplanCable };

/** Identifiant d'un élément dessiné : sa sorte, et l'instant où on l'a posé. */
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}`;
/** Le câble tracé jusqu'au bout — deux points au moins : reste à choisir son entité. */
const finishCable = (d: CableDraft): CableDraft => ({ ...d, cable: { id: newId('cable'), kind: 'home', entityId: '', points: d.points } });

/** Un point de la maquette à l'écran, en % du plan — `null` tant qu'elle n'est pas affichée, ou derrière la caméra. */
type ToScreen = (point: Vec3) => { x: number; y: number } | null;

/**
 * De quoi placer à l'écran un point de la maquette, renouvelé à chaque image
 * où la caméra bouge. Seuls ceux qui s'en servent (`Projected`) se
 * redessinent alors, pas la page : tant que la maison tourne, c'est trente
 * fois par seconde.
 */
function createProjector() {
  let current: Project | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set(next: Project) {
      current = next;
      listeners.forEach(listener => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
type Projector = ReturnType<typeof createProjector>;

/** Ce qui se place sur la maquette : redessiné à chaque image où la caméra bouge, sans la page autour. */
function Projected({ projector, children }: { projector: Projector; children: (toScreen: ToScreen) => ReactNode }) {
  const project = useSyncExternalStore(projector.subscribe, projector.get);
  return children(point => project?.(point) ?? null);
}

/** Bouton du menu, en haut à droite de la maquette ; enfoncé, il prend la couleur `on`. */
function RoundButton({ icon: Icon, label, onClick, pressed }: { icon: LucideIcon; label: string; onClick: () => void; pressed?: boolean }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={pressed}
      title={label}
      aria-label={label}
      className={cn(
        'flex size-12 items-center justify-center rounded-full transition-colors',
        pressed ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]' : 'text-[var(--ds-ink)]'
      )}
    >
      <Icon size={20} />
    </button>
  );
}

/**
 * Page `floorplan` : une image de la maison — ou une maquette 3D — et les
 * widgets posés dessus.
 *
 * Image : le plan occupe la place restante de l'écran, entier (`contain`), et
 * les éléments y sont placés en % pour rester sur la bonne pièce quelle que
 * soit la taille de l'écran. Couches, de bas en haut : image, halos, éléments.
 *
 * Maquette : elle remplit la place, on la fait tourner. Les pastilles y sont
 * accrochées à un point de la maquette et suivent la caméra ; les cards
 * restent posées en % de l'écran, par-dessus.
 */
export function FloorplanView() {
  const { t } = useI18n();
  const { currentPage, updatePage } = usePages();
  const { layout, addWidgetByType, updateWidget, removeWidget } = useDashboardLayout();
  const { isEditMode } = useEditMode();
  const { getWidgetConfig, updateWidgetConfig } = useWidgetConfig();
  // Sous l'écran de veille, la page reste montée : rien n'y bouge, pour rien —
  // sauf si elle en est le fond : la maison y tourne, seule, sans pastilles.
  const { isActive: screensaver } = useWallPanel();
  const screensaverPlan = useScreensaverPlan();
  const motionOk = useLowPowerMotion();
  const motionAllowed = motionOk && !screensaver;
  const { tokens, perfSettings } = useTheme();
  const { formatTime } = useFormats();

  const areaRef = useRef<HTMLDivElement>(null);
  const planRef = useRef<HTMLDivElement>(null);
  const three = useRef<Floorplan3DHandle>(null);
  const [area, setArea] = useState({ w: 0, h: 0 });
  useElementBox(areaRef, (w, h) => setArea({ w, h }));
  /** Largeur des boutons ronds en haut à droite : les chips d'état s'arrêtent 8 px avant. */
  const [buttonsWidth, setButtonsWidth] = useState(0);
  const watchButtons = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(() => setButtonsWidth(el.offsetWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const [aspect, setAspect] = useState(DEFAULT_ASPECT);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** Point cliqué, en % du plan — et de la maquette, s'il y en a une — où poser la prochaine pastille. */
  const [adding, setAdding] = useState<{ x: number; y: number; anchor?: Vec3 } | null>(null);
  /** Réglages ouverts : l'image ou la maquette d'un plan en 2D, un onglet de la maquette. */
  const [panel, setPanel] = useState<'image' | SettingsTab | null>(null);
  /** Onglet « Maquette » : le choix de la maquette, ou de l'image qui la remplacerait. */
  const [source, setSource] = useState<'model' | 'image'>('model');
  const [nightPreview, setNightPreview] = useState(false);
  const nightPreviewTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(nightPreviewTimer.current), []);
  const previewNight = () => {
    setNightPreview(true);
    clearTimeout(nightPreviewTimer.current);
    nightPreviewTimer.current = setTimeout(() => setNightPreview(false), NIGHT_PREVIEW_MS);
  };
  /** Maquette : ce que pose un clic — une pastille, ou un coin de porte, de fenêtre, de volet. */
  const [tool, setTool] = useState<Tool>('chip');
  /** « Poser une lampe » : la prochaine pastille ne propose que des lumières. */
  const [lampArmed, setLampArmed] = useState(false);
  const [cableDraft, setCableDraft] = useState<CableDraft | null>(null);
  /**
   * Panneaux solaires en cours de pose — `{}` : on attend le premier coin ;
   * puis ce coin et la pente de sa surface ; puis le champ, dont on choisit la production.
   */
  const [solarDraft, setSolarDraft] = useState<{ a?: Vec3; normal?: Vec3; field?: FloorplanSolar; at?: { x: number; y: number } } | null>(
    null
  );
  /** Pièce en cours de dessin : ses sommets au sol, sa hauteur de sol, puis son nom. */
  const [roomDraft, setRoomDraft] = useState<{ points: [number, number][]; y: number; naming?: boolean } | null>(null);
  const [draft, setDraft] = useState<PartDraft | null>(null);
  /** Vue thermique : chaque pièce colorée selon sa température. */
  const [thermal, setThermal] = useState(false);
  /** Vue sécurité : les portes et fenêtres restées ouvertes, en rouge. */
  const [security, setSecurity] = useState(false);
  /** Choix du mode de l'alarme, ouvert par le bouclier. */
  const [alarmOpen, setAlarmOpen] = useState(false);
  /** Étage choisi — `undefined` : le rez-de-chaussée ; `null` : toute la maison. */
  const [levelChoice, setLevelChoice] = useState<string | null>();
  /** Familles de pastilles que le filtre cache. */
  const [hiddenKinds, setHiddenKinds] = useState<ReadonlySet<ChipKind>>(() => new Set());
  /** Lampe dont le popover est ouvert : où se trouvait sa pastille, en px dans le plan, et la taille du plan. */
  const [lightPop, setLightPop] = useState<{ entityId: string; at: { x: number; y: number }; bounds: { w: number; h: number } } | null>(
    null
  );
  /** Pièce vers laquelle la caméra a volé, hors édition. */
  const [focusId, setFocusId] = useState<string | null>(null);
  /** Boussole : la maison tourne avec le téléphone. */
  const [compass, setCompass] = useState(false);
  /** Pastilles que la maquette cache — vérifié quand la caméra s'arrête. */
  const [occluded, setOccluded] = useState<Set<string>>(() => new Set());
  /** Point sous le pointeur, entre les deux clics d'un dessin. */
  const [hover, setHover] = useState<Vec3 | null>(null);
  /** Coin d'un élément dessiné repris à la souris, le temps du glisser. */
  const [adjust, setAdjust] = useState<{ corner: 'a' | 'b'; point: Vec3 } | null>(null);

  // Maquette : chargée (sinon les pastilles accrochées n'ont pas encore de
  // position), en échec, et de quoi placer à l'écran un point de la maquette.
  /** La maquette chargée, et ses objets séparés — `null` : une maquette « fondue ». */
  const [ready, setReady] = useState<{ model: string; openings: ModelOpenings | null } | null>(null);
  /** Ouverture de la maquette qu'on lie : sa liaison en cours, le type de sa famille, où ouvrir sa fenêtre. */
  const [openingDraft, setOpeningDraft] = useState<{ link: OpeningLink; kind: OpeningKind | null; around: Around } | null>(null);
  /** L'aperçu de cette ouverture, ouverte (1) ou fermée (0). */
  const [preview, setPreview] = useState(1);
  /** Ouverture de la maquette survolée avec l'outil « Porte · volet » : cernée. */
  const [hoverOpening, setHoverOpening] = useState<string | null>(null);
  /** Objet sans nom valide cliqué : pourquoi on ne peut pas le lier, et de quoi le dessiner quand même. */
  const [unnamed, setUnnamed] = useState<{ id: string; anchor: Vec3; at: { x: number; y: number } } | null>(null);
  const [failure, setFailure] = useState<{ model: string; kind: 'webgl' | 'model' } | null>(null);
  const [projector] = useState(createProjector);

  const floorplan = currentPage?.floorplan;
  /** Fond de l'écran de veille : la maison seule. */
  const backdrop = screensaver && !!screensaverPlan && screensaverPlan === currentPage?.id;
  const image = floorplan?.image;
  const model = floorplan?.model;
  const widgets = layoutWidgets(layout);
  /** Les pastilles : leur entité, leur point d'accroche sur la maquette. */
  const chips = widgets.flatMap(w => {
    if (w.type !== 'chip') return [];
    const config = getWidgetConfig<ChipCardConfig>(w.id);
    return [{ id: w.id, pos: w.pos, anchor: normalizeAnchor(w.pos?.anchor), entityId: config?.entityId ?? '', config }];
  });
  /** Les lampes : les pastilles d'une lumière. */
  const lampChips = chips.filter(c => c.entityId.startsWith('light.'));

  // ── Rejouer la journée ─────────────────────────────────────────────────────
  // Lampes et éléments animés, que l'historique rejoue.
  const glows = lampChips.flatMap(c =>
    c.config?.glow !== false ? [{ ...c, pos: normalizePos(c.pos, false), size: c.config?.glowSize ?? 12 }] : []
  );
  const parts = normalizeParts(floorplan?.parts);
  /** Ouvertures de la maquette elle-même : le type de leurs familles, et leurs liaisons. */
  const openingsConfig = normalizeOpenings(floorplan?.openings);
  const cables = normalizeCables(floorplan?.cables);
  /** Champs de panneaux solaires. */
  const solarFields = normalizeSolar(floorplan?.solar);
  const replay = useReplay(
    [
      ...glows.map(g => g.entityId),
      ...parts.map(p => p.entityId),
      ...openingsConfig.links.flatMap(l => [l.entityId, ...(l.shutter ? [l.shutter] : [])]),
    ],
    [...cables.map(c => c.entityId), ...solarFields.map(f => f.entityId)]
  );
  const closeReplay = replay.close;
  /** État d'une entité à l'instant rejoué — `undefined` en direct, ou sans historique. */
  const replayed = (entityId: string) => (replay.span ? stateAt(replay.history[entityId], replay.time) : undefined);

  /** Ce qu'on était en train de poser ou de dessiner : abandonné. */
  const clearDrafts = useCallback(() => {
    setAdding(null);
    setDraft(null);
    setRoomDraft(null);
    setCableDraft(null);
    setOpeningDraft(null);
    setUnnamed(null);
    setLampArmed(false);
    setSolarDraft(null);
  }, []);

  // Entrer en édition ou en sortir, changer de page : on referme ce qui n'avait
  // de sens qu'avant — pendant le rendu plutôt que dans un effet, qui
  // peindrait d'abord l'état périmé.
  const scope = `${isEditMode}:${currentPage?.id}`;
  const [wasScope, setWasScope] = useState(scope);
  if (wasScope !== scope) {
    setWasScope(scope);
    setSelectedId(null);
    setPanel(null);
    clearDrafts();
    setFocusId(null);
    setCompass(false);
    closeReplay();
  }

  useEffect(() => {
    if (!isEditMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearDrafts();
        setSelectedId(null);
        return;
      }
      // Entrée ferme la pièce qu'on dessine, à partir de trois sommets ; finit
      // le câble, à partir de deux — sauf dans un champ, où elle valide.
      if (e.key !== 'Enter' || isTypingTarget(e)) return;
      if (roomDraft && !roomDraft.naming && roomDraft.points.length >= 3) setRoomDraft({ ...roomDraft, naming: true });
      else if (cableDraft && !cableDraft.cable && cableDraft.points.length >= 2) setCableDraft(finishCable(cableDraft));
      else return;
      // La touche est prise : la fenêtre qui s'ouvre en prend le focus, et
      // l'Entrée l'aurait aussitôt validée.
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isEditMode, roomDraft, cableDraft, clearDrafts]);

  // Boussole, sur téléphone : proposée dès que l'appareil donne son
  // orientation. Dans l'appli Home Assistant, Android seulement, et en HTTPS.
  const isPhone = useIsMobile();
  /** La colonne de widgets : ni sur un écran étroit, ni en fond d'écran de veille. */
  const narrow = useIsMobile(768);
  // Le menu en haut à droite : les vues, puis les panneaux choisis en édition.
  useIconCatalog();
  const { openPanel } = usePanel();
  const { panels: customPanels } = useCustomPanels();
  const menuPanels = (floorplan?.panels ?? []).flatMap(ref => customPanels.find(p => `custom:${p.id}` === ref) ?? []);
  const columnIds = floorplan?.column;
  const docked = new Set(columnIds);
  const showColumn = !!model && !!columnIds && !backdrop && !narrow;
  /** Largeur de la colonne (px) : un quart de l'écran, entre 15 et 21 rem. */
  const columnWidth = Math.min(336, Math.max(240, area.w * 0.24));
  const [compassReady, setCompassReady] = useState(false);
  useEffect(() => {
    if (!isPhone || !model || compassReady) return;
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.alpha !== null) setCompassReady(true);
    };
    window.addEventListener('deviceorientationabsolute', onOrientation);
    return () => window.removeEventListener('deviceorientationabsolute', onOrientation);
  }, [isPhone, model, compassReady]);

  // Échap referme la relecture, puis ramène à toute la maison — sauf s'il
  // referme d'abord la fiche d'une pastille.
  const sheetOpen = !!useMoreInfoOptional()?.state;
  const replaying = !!replay.span;
  useEffect(() => {
    if ((!focusId && !replaying) || sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (replaying) closeReplay();
      else setFocusId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusId, replaying, sheetOpen, closeReplay]);

  // Échap referme le popover d'une lampe — avant tout, il est au premier plan.
  useEffect(() => {
    if (!lightPop) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      setLightPop(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [lightPop]);

  // Pièces dessinées : leurs lampes n'éclairent qu'elles.
  const rooms = normalizeRooms(floorplan?.rooms);
  /** La pièce où tombe ce point (x, z) du sol. */
  const roomAt = (x: number, z: number) => rooms.find(r => pointInPolygon(x, z, r.points));
  // Ce qui circule dans chaque câble — celui qu'on vient de tracer compris : on
  // voit son sens en choisissant son entité.
  const allCables = [...cables, ...(cableDraft?.cable ? [cableDraft.cable] : [])];
  // La météo voile le soleil et grise le ciel : l'entité choisie, ou la première trouvée.
  const firstWeather = useHass(s => {
    if (floorplan?.weather) return '';
    for (const id in s.entities ?? {}) if (id.startsWith('weather.')) return id;
    return '';
  });
  const weatherId = floorplan?.weather || firstWeather;
  // L'alarme qu'arme le bouclier : l'entité choisie, ou la première trouvée.
  const firstAlarm = useHass(s => {
    if (floorplan?.alarm) return '';
    for (const id in s.entities ?? {}) if (id.startsWith('alarm_control_panel.')) return id;
    return '';
  });
  const alarmId = floorplan?.alarm || firstAlarm;
  /** Les entités de la page : pastilles, soleil, météo, portes et volets, câbles. */
  const entities = useEntities([
    ...chips.map(c => c.entityId),
    'sun.sun',
    weatherId,
    alarmId,
    ...parts.map(p => p.entityId),
    ...openingsConfig.links.flatMap(l => [l.entityId, l.shutter ?? '', l.lock ?? '']),
    ...(openingDraft ? [openingDraft.link.shutter ?? '', openingDraft.link.lock ?? ''] : []),
    ...(openingDraft ? [openingDraft.link.entityId] : []),
    ...allCables.map(c => c.entityId),
    ...solarFields.map(f => f.entityId),
  ]);

  /** La famille d'une pastille, d'après son entité et sa classe d'appareil. */
  const kindOfChip = (entityId: string) => chipKind(entityId, entities[entityId]?.attributes?.device_class as string | undefined);
  const chipKinds = new Map(chips.map(c => [c.id, kindOfChip(c.entityId)]));
  /** Les familles présentes sur la page : le filtre n'en propose pas d'autres. */
  const presentKinds = CHIP_KINDS.filter(kind => [...chipKinds.values()].includes(kind));
  const toggleKind = (kind: ChipKind) =>
    setHiddenKinds(prev => {
      const next = new Set(prev);
      if (!next.delete(kind)) next.add(kind);
      return next;
    });

  /** Un toucher sur la pastille d'une lampe : son popover s'ouvre à côté d'elle. */
  const openLightPopover = (entityId: string, rect: { top: number; left: number; width: number; height: number }) => {
    const plan = planRef.current?.getBoundingClientRect();
    if (!plan) return;
    setLightPop({
      entityId,
      at: { x: rect.left + rect.width / 2 - plan.left, y: rect.top + rect.height / 2 - plan.top },
      bounds: { w: plan.width, h: plan.height },
    });
  };

  // ── Lampes : halos du plan, lumières de la maquette ────────────────────────
  const sunEntity = entities['sun.sun'];
  const dimmed = isNightDimmed(sunEntity?.state, floorplan?.dimAtNight);
  const nightLight = floorplan?.nightLight ?? DEFAULT_NIGHT_LIGHT;
  // Mode mock : l'heure du soleil se règle au curseur (panneau « Maquette 3D »),
  // pour voir la maquette de nuit, à l'aube, à midi. Le soleil d'aujourd'hui, au
  // lieu que donne la configuration de HA.
  // Pendant une relecture, c'est le soleil de l'instant rejoué.
  const place = useHass(s => s.config);
  const [today] = useState(() => new Date().setHours(0, 0, 0, 0));
  const [mockHour, setMockHour] = useState(14);
  const sunAt = replay.span ? replay.time : MOCK ? today + mockHour * HOUR_MS : null;
  const computedSun = sunAt !== null && place ? sunPosition(new Date(sunAt), place.latitude, place.longitude) : null;
  const sunElevation =
    nightPreview && isEditMode
      ? NIGHT_PREVIEW_ELEVATION
      : (computedSun?.elevation ?? (sunEntity?.attributes?.elevation as number | undefined));
  const sunAzimuth = computedSun?.azimuth ?? (sunEntity?.attributes?.azimuth as number | undefined);
  const weatherState = entities[weatherId]?.state;
  const clouds = cloudiness(weatherState);
  // Pluie, neige, éclairs, courant dans les câbles : jamais en économie
  // d'énergie, ni quand les animations sont réduites — ni sous l'écran de
  // veille, sauf quand la maison en est le fond : elle s'y anime seule.
  const animated = (backdrop ? motionOk : motionAllowed) && !perfSettings.reduceAnimations;
  const falling = model && animated ? precipitation(weatherState) : null;
  // Le givre quand il gèle dehors : immobile, il reste même sans animations.
  const frost = model ? frostOf(entities[weatherId]?.attributes) : 0;
  // Derrière la maquette : le ciel de l'heure, sauf si la page garde le fond du thème.
  const sky = model && floorplan?.sky !== false ? skyColors(sunElevation, clouds) : null;
  const cloudy = sky ? cloudLook(sunElevation, clouds) : null;

  // ── Étages ─────────────────────────────────────────────────────────────────
  /** Les objets de cette maquette-ci — `undefined` tant qu'elle n'est pas chargée. */
  const modelOpenings = ready && ready.model === model ? ready.openings : undefined;
  /** Niveaux d'une maison à étages — aucun de plain-pied. */
  const levels = modelOpenings?.levels ?? [];
  /** L'étage montré : celui qu'on a choisi, le rez-de-chaussée d'abord ; `null` : toute la maison. */
  const level = !levels.length || levelChoice === null ? null : (levels.find(l => l.id === levelChoice) ?? levels[0]).id;
  /** Ce que l'étage montré cache commence au sol de celui du dessus : pastilles, lampes, éléments tracés. */
  const hideAbove = level ? (levels[levels.findIndex(l => l.id === level) + 1]?.floor ?? Infinity) : Infinity;
  const aboveLevel = (y: number) => y >= hideAbove;

  // ── Énergie : câbles, panneaux ─────────────────────────────────────────────
  /**
   * Ce que dit une entité d'énergie, rejouée ou en direct : rejouée, l'unité —
   * que l'historique n'a pas — vient du direct ; sans historique, au repos.
   */
  const energyOf = <T,>(
    entityId: string,
    read: (state: string | undefined, attributes: Record<string, unknown> | undefined) => T,
    rest: T
  ) => {
    const live = entities[entityId];
    const past = replayed(entityId);
    if (past) return read(past.state, { ...live?.attributes, ...past.attributes });
    return replaying ? rest : read(live?.state, live?.attributes);
  };
  const cablesProp: CableProp[] = allCables
    .filter(c => c.points.some(p => !aboveLevel(p[1])))
    .map(c => ({
      ...c,
      ...energyOf(c.entityId, (state, attributes) => cableFlow(state, attributes, c.invert), { direction: 0 as const, watts: null }),
    }));
  /** Panneaux solaires : leur éclat suit leur production ; celui qu'on pose, entre les deux. */
  const solarProp: SolarProp[] = [
    ...solarFields.filter(f => !aboveLevel(Math.min(f.a[1], f.b[1]))).map(f => ({ ...f, glow: energyOf(f.entityId, solarGlow, 0) })),
    ...(solarDraft?.field ? [{ ...solarDraft.field, glow: 0.35 }] : []),
  ];
  const focusRoom = rooms.find(r => r.id === focusId);

  const lamps: Lamp[] = model
    ? glows.flatMap(g => {
        if (!g.anchor) return [];
        const entity = replayed(g.entityId) ?? entities[g.entityId];
        const brightness = entity?.attributes?.brightness;
        return [
          {
            id: g.id,
            anchor: g.anchor,
            color: lightColor(entity?.state, entity?.attributes),
            brightness: typeof brightness === 'number' ? brightness / 255 : 1,
            // Même réglage que le halo du plan — un % de sa largeur — ramené à
            // la taille de la maquette.
            range: (g.size / 100) * MODEL_SIZE * 2,
            room: roomAt(g.anchor[0], g.anchor[2])?.points,
            hidden: (!isEditMode && occluded.has(g.id)) || aboveLevel(g.anchor[1]),
          },
        ];
      })
    : [];

  // ── Portes, fenêtres, volets ───────────────────────────────────────────────
  /** Famille d'une ouverture, telle que la maquette l'a lue : son nœud seul ne la dit pas toujours (`Fenetre_sal_1_1`). */
  const familyOf = (node: string) => modelOpenings?.openings.find(o => o.id === node)?.family ?? '';
  /**
   * Le volet d'une fenêtre que la maquette dessine sans le sien, posé devant
   * elle : celui de sa liaison (`shutter`), ou son entité même quand c'est un
   * volet — elle ne bouge plus alors. `null` : pas de volet.
   */
  const frontOf = (link: OpeningLink, kind: OpeningKind): FloorplanPart | null => {
    const found = modelOpenings?.openings.find(o => o.id === link.node);
    const moves = (entityId: string) =>
      !!found && shutsInFront(found.family, kind, { entityId, deviceClass: entities[entityId]?.attributes?.device_class });
    const entityId = link.shutter && moves(link.shutter) ? link.shutter : moves(link.entityId) ? link.entityId : null;
    if (!modelOpenings || !found || !entityId) return null;
    return { id: `front-${link.node}`, kind: 'shutter', entityId, ...frontShutter(found, modelOpenings.center) };
  };
  /** Son entité est le volet posé devant elle : l'ouverture ne bouge pas, et n'a rien à surveiller. */
  const heldBy = (front: FloorplanPart | null, link: OpeningLink) => front?.entityId === link.entityId;

  // ── Vue sécurité ───────────────────────────────────────────────────────────
  /**
   * Ce qui ferme la maison : portes, fenêtres, baies, portes de garage — pas
   * les volets, qu'on laisse ouverts sans rien craindre. Les dessinées et
   * celles de la maquette, par deux coins pour les cerner ; les pastilles d'un
   * contact, qui se cernent elles-mêmes.
   */
  const guards: { entityId: string; box?: [Vec3, Vec3]; chip?: string }[] = [
    ...parts.filter(p => p.kind !== 'shutter').map(p => ({ entityId: p.entityId, box: [p.a, p.b] as [Vec3, Vec3] })),
    ...openingsConfig.links.flatMap(l => {
      const found = modelOpenings?.openings.find(o => o.id === l.node);
      const kind = familyKind(familyOf(l.node), openingsConfig.kinds);
      return found && kind && kind !== 'shutter' && !heldBy(frontOf(l, kind), l)
        ? [{ entityId: l.entityId, box: [found.min, found.max] as [Vec3, Vec3] }]
        : [];
    }),
    ...chips.flatMap(c =>
      isContact(c.entityId, entities[c.entityId]?.attributes?.device_class) ? [{ entityId: c.entityId, chip: c.id }] : []
    ),
  ].filter(g => g.entityId);
  const showSecurity = security && !isEditMode && !replaying && !backdrop;
  /** Ce qui est ouvert maintenant, une fois chacun : la chip le compte, vue sécurité ou pas. */
  const openNow = [
    ...new Set(guards.filter(g => openness(entities[g.entityId]?.state, entities[g.entityId]?.attributes) > 0).map(g => g.entityId)),
  ];
  const opened = showSecurity ? guards.filter(g => openness(entities[g.entityId]?.state, entities[g.entityId]?.attributes) > 0) : [];
  /** Une fois chacune : une porte et sa pastille ne font qu'une. */
  const openedNames = [...new Set(opened.map(g => g.entityId))].map(id => friendlyName(entities[id]) ?? id);
  const alertChips = new Set(opened.flatMap(g => (g.chip ? [g.chip] : [])));
  const securityText = openedNames.length
    ? t(openedNames.length > 1 ? 'layout.floorplan.securityOpenPlural' : 'layout.floorplan.securityOpen', {
        count: openedNames.length,
        names: openedNames.join(', '),
      })
    : t('layout.floorplan.securityClosed');
  const alarm = entities[alarmId];
  // L'ouverture qu'on lie s'ouvre et se ferme, pour qu'on voie ses gonds et son sens.
  const previewing = openingDraft?.link.node;
  useEffect(() => {
    if (!previewing || !animated) return;
    const timer = window.setInterval(() => setPreview(p => 1 - p), PREVIEW_MS);
    return () => window.clearInterval(timer);
  }, [previewing, animated]);
  /** Portes, fenêtres et baies de la maquette liées à une entité — le type de leur famille décide du mouvement. */
  const moving = [
    ...openingsConfig.links.flatMap(link => {
      const kind = familyKind(familyOf(link.node), openingsConfig.kinds);
      if (!kind || link.node === previewing) return [];
      const entity = replayed(link.entityId) ?? entities[link.entityId];
      return [{ link, kind, open: openness(entity?.state, entity?.attributes) }];
    }),
    ...(openingDraft?.kind ? [{ link: openingDraft.link, kind: openingDraft.kind, open: animated ? preview : DRAFT_OPENNESS }] : []),
  ].map(m => {
    const front = frontOf(m.link, m.kind);
    // Un volet à lui suit sa propre entité ; celui qu'on règle s'ouvre et se ferme avec l'aperçu.
    const shutter =
      front && !heldBy(front, m.link) && m.link !== openingDraft?.link ? (replayed(front.entityId) ?? entities[front.entityId]) : null;
    return { ...m, front, frontOpen: shutter ? openness(shutter.state, shutter.attributes) : m.open };
  });
  const openingsProp: OpeningProp[] = moving.flatMap(({ link, kind, open, front }) =>
    heldBy(front, link) ? [] : [{ id: link.node, kind, ...(link.flip && { flip: true }), ...(link.hinge && { hinge: true }), open }]
  );

  const partsProp: PartProp[] = [
    ...parts
      .filter(p => !aboveLevel(Math.min(p.a[1], p.b[1])))
      .map(p => {
        const entity = replayed(p.entityId) ?? entities[p.entityId];
        return { ...p, open: openness(entity?.state, entity?.attributes) };
      }),
    ...(draft?.part ? [{ ...draft.part, open: DRAFT_OPENNESS }] : []),
    ...moving.flatMap(({ front, frontOpen }) => (front && !aboveLevel(front.a[1]) ? [{ ...front, open: frontOpen }] : [])),
  ];

  const setOpenings = (patch: Partial<FloorplanOpenings>) =>
    setFloorplan({ openings: { kinds: openingsConfig.kinds, links: openingsConfig.links, ...patch } });

  /** Ouvre la fenêtre de liaison d'une ouverture, à côté d'elle à l'écran. */
  const linkOpening = (id: string) => {
    const opening = modelOpenings?.openings.find(o => o.id === id);
    if (!opening) return;
    clearDrafts();
    const project = projector.get();
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i =>
      project?.([(i & 1 ? opening.max : opening.min)[0], (i & 2 ? opening.max : opening.min)[1], (i & 4 ? opening.max : opening.min)[2]])
    );
    const seen = corners.filter(p => !!p);
    const around = seen.length
      ? {
          left: Math.min(...seen.map(p => p.x)),
          right: Math.max(...seen.map(p => p.x)),
          y: seen.reduce((sum, p) => sum + p.y, 0) / seen.length,
        }
      : { left: 45, right: 55, y: 50 };
    setOpeningDraft({
      // Pas encore liée : l'entité que propose son nom, s'il en propose une.
      link: openingsConfig.links.find(l => l.node === id) ??
        suggestLinks(modelOpenings!, openingsConfig.kinds, openingsConfig.links, linkCandidates(useHass.getState().entities)).find(
          l => l.node === id
        ) ?? { node: id, entityId: '' },
      kind: familyKind(opening.family, openingsConfig.kinds),
      around,
    });
    setPreview(1);
  };

  /**
   * L'ouverture de la maquette dont fait partie cet objet, quand l'outil
   * « Porte · volet » la lie plutôt que de dessiner : une famille qui a un
   * type, ou un objet logé dans un mur — nommé, pour choisir son type ; sans
   * nom, pour dire pourquoi on ne peut pas le lier.
   */
  const openingAt = (node: string | null) => {
    const opening = node ? modelOpenings?.openings.find(o => o.nodes.includes(node)) : undefined;
    return opening && (opening.inWall || (opening.family && familyKind(opening.family, openingsConfig.kinds))) ? opening : undefined;
  };
  /** Cernée : l'ouverture survolée, quand un clic la lierait. */
  const hovered = isEditMode && tool === 'part' && !draft ? hoverOpening : null;

  /** La liaison enregistrée ; le type choisi vaut pour toute la famille. */
  const saveOpening = () => {
    if (!openingDraft?.link.entityId || !openingDraft.kind) return;
    const { flip, hinge, shutter, lock, ...link } = openingDraft.link;
    const family = familyOf(link.node);
    setOpenings({
      kinds:
        familyKind(family, openingsConfig.kinds) === openingDraft.kind
          ? openingsConfig.kinds
          : { ...openingsConfig.kinds, [family]: openingDraft.kind },
      links: [
        ...openingsConfig.links.filter(l => l.node !== link.node),
        { ...link, ...(flip && { flip: true }), ...(hinge && { hinge: true }), ...(shutter && { shutter }), ...(lock && { lock }) },
      ],
    });
    setOpeningDraft(null);
  };

  // ── Pièces ─────────────────────────────────────────────────────────────────
  // Température de chaque pièce : la moyenne des capteurs de température posés dedans.
  /** Pastilles de température rattachées à une pièce : en vue thermique, la pièce affiche leur valeur à leur place. */
  const thermometers = new Set<string>();
  const roomTemperatures = rooms.map(room => {
    const readings = chips.flatMap(c => {
      const entity = entities[c.entityId];
      const reading =
        c.anchor && pointInPolygon(c.anchor[0], c.anchor[2], room.points) ? temperatureOf(entity?.state, entity?.attributes) : null;
      if (reading) thermometers.add(c.id);
      return reading ? [reading] : [];
    });
    if (!readings.length) return null;
    const mean = (key: 'value' | 'celsius') => readings.reduce((sum, r) => sum + r[key], 0) / readings.length;
    return { value: mean('value'), celsius: mean('celsius') };
  });
  /** Pastilles d'humidité rattachées à une pièce : leur valeur s'écrit au sol, avec la température. */
  const hygrometers = new Set<string>();
  const roomHumidity = rooms.map(room => {
    const readings = chips.flatMap(c => {
      const reading =
        c.anchor && pointInPolygon(c.anchor[0], c.anchor[2], room.points)
          ? humidityOf(entities[c.entityId]?.state, entities[c.entityId]?.attributes)
          : null;
      if (reading !== null) hygrometers.add(c.id);
      return reading !== null ? [reading] : [];
    });
    return readings.length ? readings.reduce((sum, r) => sum + r, 0) / readings.length : null;
  });
  // Rejouée, la maison n'a que l'historique de ses lampes et de ses portes : pas de températures.
  const showThermal = thermal && !isEditMode && !replaying;
  /** Valeurs écrites au sol : ni en édition, ni rejouées, ni en vue thermique — qui écrit les siennes —, ni en veille. */
  const showValues = floorplan?.floorValues !== false && !isEditMode && !replaying && !showThermal && !backdrop;
  /** Pièces vivantes : le sol prend la couleur d'une lampe allumée, ou l'ambre d'une présence. */
  const showLiving = floorplan?.livingRooms !== false && !isEditMode && !showThermal;
  /** Pastilles d'un détecteur de mouvement ou de présence déclenché : une lueur respire dessous. */
  const present = new Set(chips.flatMap(c => (isPresence(entities[c.entityId]?.state, entities[c.entityId]?.attributes) ? [c.id] : [])));

  /** Contour de la pièce en cours de dessin, jusqu'au pointeur tant qu'elle n'est pas fermée. */
  const roomPoints: [number, number][] = roomDraft
    ? [...roomDraft.points, ...(!roomDraft.naming && hover ? [[hover[0], hover[2]] as [number, number]] : [])]
    : [];
  const floors: FloorOverlay[] = showThermal
    ? rooms.flatMap((r, i) => {
        const temperature = roomTemperatures[i];
        return temperature && !aboveLevel(r.y)
          ? [{ y: r.y, points: r.points, color: thermalColor(temperature.celsius), fill: 0.42, closed: true }]
          : [];
      })
    : isEditMode
      ? [
          ...rooms.filter(r => !aboveLevel(r.y)).map(r => ({ y: r.y, points: r.points, color: ROOM_COLOR, fill: 0.12, closed: true })),
          ...(roomDraft ? [{ y: roomDraft.y, points: roomPoints, color: DRAFT_COLOR, fill: 0.18, closed: roomPoints.length >= 3 }] : []),
        ]
      : rooms.flatMap((r, i) => {
          if (aboveLevel(r.y)) return [];
          const inside = (anchor: Vec3 | undefined) => !!anchor && pointInPolygon(anchor[0], anchor[2], r.points);
          const lit = showLiving ? lamps.find(l => l.color && !l.hidden && inside(l.anchor)) : undefined;
          const someone = showLiving && !lit && chips.some(c => present.has(c.id) && inside(c.anchor));
          const temperature = showValues ? roomTemperatures[i] : null;
          const humidity = showValues ? roomHumidity[i] : null;
          const percent = humidity !== null ? `${Math.round(humidity)} %` : undefined;
          const label = temperature ? { text: `${temperature.value.toFixed(1)}°`, sub: percent } : percent && { text: percent };
          if (!lit && !someone && !label) return [];
          return [
            {
              y: r.y,
              points: r.points,
              color: lit?.color ? `rgb(${lit.color.join(', ')})` : PRESENCE_COLOR,
              fill: lit ? 0.18 + 0.22 * lit.brightness : someone ? 0.2 : 0,
              glow: true,
              edge: false,
              closed: true,
              ...(label && { label }),
            },
          ];
        });

  /**
   * Hors édition, les pastilles que la maquette cache s'effacent : leurs points
   * d'accroche, à vérifier — pas ceux des étages cachés. En fond d'écran de
   * veille, seules les lampes, dont la lueur passe par-dessus tout : les
   * pastilles n'y paraissent pas.
   */
  const anchors = isEditMode
    ? undefined
    : Object.fromEntries(
        widgets.flatMap(w => {
          const anchor = normalizeAnchor(w.pos?.anchor);
          const wanted = !backdrop || (!!floorplan?.lampGlow && glows.some(g => g.id === w.id));
          return anchor && wanted && !aboveLevel(anchor[1]) ? [[w.id, anchor]] : [];
        })
      );

  /** Rectangle ambre du dessin : du premier coin au pointeur, ou avec le coin qu'on reprend. */
  const outline: [Vec3, Vec3] | null = !draft
    ? null
    : !draft.part
      ? hover && [draft.a, hover]
      : adjust && (adjust.corner === 'a' ? [adjust.point, draft.part.b] : [draft.part.a, adjust.point]);

  const setFloorplan = (patch: Partial<FloorplanConfig>) => {
    if (!currentPage) return;
    updatePage(currentPage.id, { floorplan: { image: '', ...floorplan, ...patch } });
  };

  const onPlanClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isEditMode || !planRef.current) return;
    const rect = planRef.current.getBoundingClientRect();
    setSelectedId(null);
    setAdding({ x: ((e.clientX - rect.left) / rect.width) * 100, y: ((e.clientY - rect.top) / rect.height) * 100 });
  };

  /**
   * Hors édition, toucher une pièce y fait voler la caméra ; toucher ailleurs
   * ramène à toute la maison. La pièce du point touché ; à défaut — un meuble
   * contre le mur, le mur lui-même —, celle dont le sol est sous le doigt.
   */
  const onViewPick = (anchor: Vec3 | null, clientX: number, clientY: number) => {
    const room =
      (anchor && roomAt(anchor[0], anchor[2])) ||
      rooms.find(r => {
        const floor = three.current?.floorAt(clientX, clientY, r.y);
        return !!floor && pointInPolygon(floor[0], floor[1], r.points);
      });
    setFocusId(room?.id ?? null);
  };

  const onModelPick = (anchor: Vec3 | null, clientX: number, clientY: number, node: string | null, normal: Vec3 | null) => {
    const rect = planRef.current?.getBoundingClientRect();
    setOpeningDraft(null);
    setUnnamed(null);
    if (!rect || !anchor) return;
    const at = { x: ((clientX - rect.left) / rect.width) * 100, y: ((clientY - rect.top) / rect.height) * 100 };
    /** Le clic tombe-t-il sur ce point de la maquette, à l'écran ? */
    const near = (point: Vec3) => {
      const p = projector.get()?.(point);
      return !!p && Math.hypot(((p.x - at.x) / 100) * rect.width, ((p.y - at.y) / 100) * rect.height) < CLOSE_PX;
    };
    setSelectedId(null);
    // Panneaux solaires : deux coins, sur le toit ou au sol — la pente, celle de la surface du premier.
    if (solarDraft) {
      if (solarDraft.field) return;
      const surface = normal ?? [0, 1, 0];
      if (!solarDraft.a || !solarDraft.normal) return setSolarDraft({ a: anchor, normal: surface });
      const field = { id: newId('solar'), entityId: '', a: solarDraft.a, b: anchor, normal: solarDraft.normal };
      // Deux coins alignés : pas de rectangle, ce clic repart de zéro.
      if (!solarFrame(field.a, field.b, field.normal)) return setSolarDraft({ a: anchor, normal: surface });
      return setSolarDraft({ ...solarDraft, field, at });
    }
    if (tool === 'chip') return setAdding({ ...at, anchor });
    if (tool === 'cable') {
      if (cableDraft?.cable) return;
      // Recliquer le dernier point finit le câble.
      if (cableDraft && cableDraft.points.length >= 2 && near(cableDraft.points[cableDraft.points.length - 1])) {
        return setCableDraft(finishCable(cableDraft));
      }
      return setCableDraft(d => ({ points: [...(d?.points ?? []), anchor] }));
    }
    if (tool === 'room') {
      if (roomDraft?.naming) return;
      // Recliquer le premier sommet ferme la pièce.
      if (roomDraft && roomDraft.points.length >= 3 && near([roomDraft.points[0][0], roomDraft.y, roomDraft.points[0][1]])) {
        return setRoomDraft({ ...roomDraft, naming: true });
      }
      // Le sol de la pièce : le plus bas des points cliqués — un clic sur un meuble ne le soulève pas.
      return setRoomDraft(d =>
        d
          ? { ...d, points: [...d.points, [anchor[0], anchor[2]]], y: Math.min(d.y, anchor[1]) }
          : { points: [[anchor[0], anchor[2]]], y: anchor[1] }
      );
    }
    // Une vraie porte de la maquette : on la lie. Ailleurs, on la dessine.
    const opening = !draft ? openingAt(node) : undefined;
    if (opening?.family) return linkOpening(opening.id);
    if (opening) return setUnnamed({ id: opening.id, anchor, at });
    // Deux coins : le bas côté gonds, puis le haut opposé. Un second clic trop
    // proche du premier — ou un nouveau dessin — repart de ce point.
    if (!draft || draft.part || !partFrame(draft.a, anchor)) {
      setHover(null);
      return setDraft({ a: anchor, from: at });
    }
    const handle = three.current;
    const color = handle?.colorAt(draft.a.map((v, i) => (v + anchor[i]) / 2) as Vec3);
    setDraft({
      ...draft,
      around: { left: Math.min(draft.from.x, at.x), right: Math.max(draft.from.x, at.x), y: (draft.from.y + at.y) / 2 },
      part: {
        id: newId('part'),
        kind: 'door',
        entityId: '',
        a: draft.a,
        b: anchor,
        side: handle?.facing(draft.a, anchor) ?? 1,
        ...(color && { color }),
      },
    });
  };

  const placeChip = (entityId: string) => {
    const at = adding;
    setAdding(null);
    if (!at || !entityId) return;
    setLampArmed(false);
    const id = addWidgetByType('chip');
    if (!id) return;
    updateWidgetConfig(id, { ...DEFAULT_WIDGET_CONFIGS.chip, entityId } as WidgetConfig);
    // Rapproché de l'ajout : un seul point d'annulation pour les deux.
    updateWidget(id, { pos: { x: at.x, y: at.y, ...(at.anchor && { anchor: at.anchor }) } });
  };

  /** Un coin repris suit le pointeur, sur la maquette. */
  const dragCorner = (corner: 'a' | 'b') => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const point = three.current?.pick(e.clientX, e.clientY);
    if (point) setAdjust({ corner, point });
  };

  /** Coin repris, lâché : l'élément se redessine à sa nouvelle forme — le temps du glisser, seul le rectangle suivait. */
  const commitCorner = () => {
    if (adjust && draft?.part) {
      const part = { ...draft.part, [adjust.corner]: adjust.point };
      if (partFrame(part.a, part.b)) setDraft({ ...draft, part });
    }
    setAdjust(null);
  };

  /** Une pastille lâchée sur la maquette s'y raccroche là où elle tombe. */
  const reanchor = (w: GridWidget) => (next: FloorplanPos, clientX: number, clientY: number) => {
    const anchor = three.current?.pick(clientX, clientY);
    if (anchor) updateWidget(w.id, { pos: { ...w.pos, ...next, anchor } });
    // Lâchée dans le vide : une pastille accrochée reste où elle était, une
    // pastille libre prend sa nouvelle place à l'écran.
    else if (!w.pos?.anchor) updateWidget(w.id, { pos: { ...w.pos, ...next } });
  };

  const picker = <ImageBackgroundPicker imageUrl={image ?? ''} onChange={url => setFloorplan({ image: url })} />;

  const modelField = <ModelPicker model={model} onChange={next => setFloorplan({ model: next })} />;

  /**
   * Surface des cards sur le plan. Le verre des thèmes est réglé pour un fond
   * uni et sombre : sur un rendu ou une photo, souvent clairs, un voile blanc
   * à 10 % laisse le texte illisible. La couleur de fond du thème, presque
   * opaque, reste lisible dans les deux sens — sombre sous un texte clair,
   * claire sous un texte sombre.
   */
  const surface = {
    '--dash-bg-card': colorAlpha(tokens.bgPrimary, 80),
    '--dash-bg-card-hover': colorAlpha(tokens.bgPrimary, 90),
  } as React.CSSProperties;

  const plan = containSize(area.w, area.h, aspect);
  // Plus large que la place disponible (téléphone) : on fait défiler le plan.
  const pan = !model && !!image && plan.w > area.w + 1;
  const loaded = modelOpenings !== undefined;
  const failed = failure && failure.model === model ? failure.kind : null;

  /** L'élément dessiné, dont on peut reprendre les deux coins. */
  const drawnPart = draft?.part;

  /** Point d'un dessin en cours, en % du plan : ambre, ou bleu là où poser une pastille. */
  const dot = (
    at: { x: number; y: number } | null,
    color = 'bg-[var(--ds-warm-light)] ring-amber-400/30 text-[var(--ds-warm-light-ink)]'
  ) =>
    at && (
      <span
        className={cn('absolute w-3 h-3 rounded-full ring-4 pointer-events-none', color)}
        style={{ left: `${at.x}%`, top: `${at.y}%`, translate: '-50% -50%' }}
      />
    );

  // En fond d'écran de veille, la maison seule : ni pastilles, ni cards.
  const items = !backdrop && (
    <ChipTapContext.Provider value={model && !isEditMode ? openLightPopover : null}>
      <FreeGridScope>
        {/* `pointer-events-none` : entre les éléments, le clic atteint le plan. */}
        <motion.div
          className='absolute inset-0 pointer-events-none'
          variants={motionAllowed ? staggerGridContainer : undefined}
          initial={motionAllowed ? 'hidden' : false}
          animate='visible'
        >
          <Projected projector={projector}>
            {toScreen =>
              widgets.map(w => {
                // Le filtre ne joue qu'en lecture : en édition, toutes les pastilles restent atteignables.
                if (!isEditMode && model && hiddenKinds.has(chipKinds.get(w.id) as ChipKind)) return null;
                if (docked.has(w.id) || ((showThermal || showValues) && thermometers.has(w.id)) || (showValues && hygrometers.has(w.id)))
                  return null;
                const anchor = model ? normalizeAnchor(w.pos?.anchor) : undefined;
                const projected = anchor ? toScreen(anchor) : undefined;
                // Accrochée à la maquette : rien à montrer tant qu'elle n'est pas
                // chargée, ni quand le point est derrière la caméra.
                if (projected === null) return null;
                return (
                  <FloorplanItem
                    key={w.id}
                    widget={w}
                    isEditMode={isEditMode}
                    selected={selectedId === w.id}
                    onSelect={setSelectedId}
                    planRef={planRef}
                    projected={projected}
                    onCommit={model && w.type === 'chip' ? reanchor(w) : undefined}
                    onDock={showColumn && w.type !== 'chip' ? () => setFloorplan({ column: [...(columnIds ?? []), w.id] }) : undefined}
                    // Vol vers une pièce : les pastilles des autres pièces s'estompent.
                    // Rejouée, tout s'estompe : pastilles et cards montrent le présent.
                    faded={replaying || (!!anchor && !!focusRoom && !pointInPolygon(anchor[0], anchor[2], focusRoom.points))}
                    hidden={(!isEditMode && occluded.has(w.id)) || (!!anchor && aboveLevel(anchor[1]))}
                    breathing={present.has(w.id)}
                    alert={alertChips.has(w.id)}
                  />
                );
              })
            }
          </Projected>
        </motion.div>
      </FreeGridScope>
    </ChipTapContext.Provider>
  );

  const addPopover = adding && (
    // Remonté à chaque point : le sélecteur ne s'ouvre seul qu'au montage.
    <div key={`${adding.x}:${adding.y}`}>
      {dot(adding, 'bg-[var(--ds-accent)] ring-[var(--ds-accent)] text-[var(--ds-accent-ink)]')}
      <DraftPopover
        title={t(lampArmed ? 'layout.floorplan.lampHere' : 'layout.floorplan.addHere')}
        onCancel={() => setAdding(null)}
        style={{ left: `clamp(8rem, ${adding.x}%, calc(100% - 8rem))`, top: `calc(${adding.y}% + 0.75rem)`, translate: '-50% 0' }}
      >
        <EntityPicker autoOpen label='' value='' domain={lampArmed ? 'light' : undefined} onChange={placeChip} />
      </DraftPopover>
    </div>
  );

  const panelButton = (id: 'image' | 'model', Icon: typeof ImageIcon, label: string) => (
    <button
      onClick={() => setPanel(p => (p === id ? null : id))}
      className={cn(
        'flex items-center gap-2 min-h-11 px-3 py-2 rounded-[var(--ds-radius-sm)] text-xs font-medium border transition-colors',
        panel === id
          ? 'bg-[var(--ds-tile-on)] border-[var(--ds-accent)] text-[var(--ds-tile-on-ink)]'
          : 'bg-[var(--ds-surface-2)] border-[var(--ds-surface-3)] text-[var(--ds-ink)]'
      )}
    >
      <Icon size={13} /> {label}
    </button>
  );

  // Ce qu'un clic fera, selon l'outil — et, en cours de dessin, ce qui reste à cliquer.
  const hint = !model
    ? 'clickToAdd'
    : solarDraft
      ? solarDraft.a
        ? 'solarHintNext'
        : 'solarHint'
      : tool === 'chip'
        ? lampArmed
          ? 'lampHint'
          : 'clickToAdd3d'
        : tool === 'room'
          ? roomDraft && roomDraft.points.length >= 3
            ? 'roomHintClose'
            : 'roomHint'
          : tool === 'cable'
            ? cableDraft && cableDraft.points.length >= 2
              ? 'cableHintNext'
              : 'cableHint'
            : draft && !draft.part
              ? 'partHintNext'
              : modelOpenings?.openings.some(o => o.inWall)
                ? 'partHintModel'
                : 'partHint';
  const hoveredOpening = hovered ? modelOpenings?.openings.find(o => o.id === hovered) : undefined;
  /** Ce qu'un clic fera : lier l'ouverture survolée, ou ce que dit l'outil. */
  const hintText =
    hoveredOpening && modelOpenings
      ? hoveredOpening.family
        ? t('layout.floorplan.openingHintHover', { name: openingLabel(hoveredOpening, modelOpenings.families) })
        : t('layout.floorplan.openingHintUnnamed')
      : t(`layout.floorplan.${hint}`);

  // ── Réglages de la maquette, par onglet ────────────────────────────────────
  const modelTab = (
    <>
      <Segmented
        label={t('layout.floorplan.source')}
        value={source}
        onChange={setSource}
        options={[
          { id: 'model', icon: BoxIcon, label: t('layout.floorplan.model') },
          { id: 'image', icon: ImageIcon, label: t('layout.floorplan.image') },
        ]}
      />
      {source === 'model' ? modelField : picker}
      <div className='flex items-center gap-2'>
        <label className='flex items-center gap-2 text-xs text-[var(--ds-ink-muted)]'>
          {t('layout.floorplan.north')}
          <input
            type='number'
            step={15}
            value={floorplan?.north ?? 0}
            onChange={e => setFloorplan({ north: Number(e.target.value) || 0 })}
            className='h-11 w-16 px-2 rounded-md text-xs bg-[var(--ds-surface-3)] text-[var(--ds-ink)] focus:outline-none focus:border-[var(--ds-accent)]'
          />
        </label>
        <button
          onClick={() => {
            const view = three.current?.view();
            if (view) setFloorplan({ camera: view });
          }}
          disabled={!loaded}
          className='ml-auto min-h-11 px-3 py-2 rounded-[var(--ds-radius-sm)] text-xs font-medium bg-[var(--ds-surface-2)] border border-[var(--ds-surface-3)] text-[var(--ds-ink)] disabled:opacity-40'
        >
          {t('layout.floorplan.saveView')}
        </button>
      </div>
      <ToggleRow
        label={t('layout.floorplan.cutaway')}
        checked={floorplan?.cutaway !== false}
        onChange={on => setFloorplan({ cutaway: on })}
      />
      <ToggleRow
        label={t('layout.floorplan.idleRotate')}
        checked={!!floorplan?.idleRotate}
        onChange={on => setFloorplan({ idleRotate: on })}
      />
      {/* Décochée, ses widgets reviennent sur la maquette. */}
      <ToggleRow
        label={t('layout.floorplan.column')}
        checked={!!columnIds}
        onChange={on => setFloorplan({ column: on ? [] : undefined })}
      />
      {/* Le menu en haut à droite : les panneaux qu'il ouvre, après les vues. */}
      {menuPanels.map(panel => (
        <div
          key={panel.id}
          className='flex items-center gap-2 px-2 py-2 rounded-[var(--ds-radius-sm)] bg-[var(--ds-surface-2)] text-xs text-[var(--ds-ink)]'
        >
          <span className='flex-1 truncate'>{panel.name}</span>
          <button
            onClick={() => setFloorplan({ panels: floorplan?.panels?.filter(ref => ref !== `custom:${panel.id}`) })}
            title={t('layout.floorplan.menuPanelRemove')}
            aria-label={t('layout.floorplan.menuPanelRemove')}
            className='-my-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-md text-[var(--ds-alert-text)]'
          >
            <Trash2 size={12} />
          </button>
        </div>
      ))}
      <PanelSelectField
        label={t('layout.floorplan.menuPanelAdd')}
        value=''
        onChange={ref => ref && !floorplan?.panels?.includes(ref) && setFloorplan({ panels: [...(floorplan?.panels ?? []), ref] })}
      />
    </>
  );

  const ambianceTab = (
    <>
      <ToggleRow label={t('layout.floorplan.sky')} checked={floorplan?.sky !== false} onChange={on => setFloorplan({ sky: on })} />
      <ToggleRow label={t('layout.floorplan.lampGlow')} checked={!!floorplan?.lampGlow} onChange={on => setFloorplan({ lampGlow: on })} />
      <label className='flex min-h-11 items-center gap-3 px-2 py-2 rounded-[var(--ds-radius-sm)] bg-[var(--ds-surface-2)] text-xs text-[var(--ds-ink)]'>
        {t('layout.floorplan.nightLight')}
        <input
          type='range'
          min={0}
          max={1}
          step={0.05}
          value={nightLight}
          onPointerDown={previewNight}
          onChange={e => {
            previewNight();
            setFloorplan({ nightLight: Number(e.target.value) });
          }}
          className='flex-1 min-w-0 accent-[var(--ds-accent)]'
        />
        <span className='w-9 text-right tabular-nums text-[var(--ds-ink)]'>{Math.round(nightLight * 100)}%</span>
      </label>
      <EntityPicker
        label={t('layout.floorplan.weather')}
        value={weatherId}
        domain='weather'
        onChange={id => setFloorplan({ weather: id })}
      />
      <ToggleRow
        label={t('layout.floorplan.floorValues')}
        checked={floorplan?.floorValues !== false}
        onChange={on => setFloorplan({ floorValues: on })}
      />
      <ToggleRow
        label={t('layout.floorplan.livingRooms')}
        checked={floorplan?.livingRooms !== false}
        onChange={on => setFloorplan({ livingRooms: on })}
      />
      <ToggleRow
        label={t('layout.floorplan.skyWeather')}
        checked={floorplan?.skyWeather !== false}
        onChange={on => setFloorplan({ skyWeather: on })}
      />
      {/* Câbles, pluie, rotation immobiles : que l'appareil dise pourquoi. */}
      {(!motionOk || perfSettings.reduceAnimations) && (
        <p className='px-1 text-xs leading-snug text-[var(--ds-warm-text)]'>
          {t(perfSettings.reduceAnimations ? 'layout.floorplan.motionOffSetting' : 'layout.floorplan.motionOffDevice')}
        </p>
      )}
      {MOCK && (
        <label className='flex items-center gap-2 text-xs text-[var(--ds-ink-muted)]'>
          {t('layout.floorplan.mockSun')}
          <input
            type='range'
            min={0}
            max={23.75}
            step={0.25}
            value={mockHour}
            onChange={e => setMockHour(Number(e.target.value))}
            className='flex-1 min-w-0 accent-amber-400'
          />
          <span className='w-11 text-right tabular-nums text-[var(--ds-ink)]'>{formatTime(new Date(today + mockHour * HOUR_MS))}</span>
        </label>
      )}
    </>
  );

  const openingsTab = (
    <>
      <EntityPicker
        label={t('layout.floorplan.alarm')}
        value={alarmId}
        domain='alarm_control_panel'
        onChange={id => setFloorplan({ alarm: id })}
      />
      {modelOpenings && (
        <OpeningsTab
          model={modelOpenings}
          kinds={openingsConfig.kinds}
          links={openingsConfig.links}
          selected={previewing ?? null}
          onSelect={linkOpening}
          onKinds={kinds => setOpenings({ kinds })}
          onLink={links => setOpenings({ links: [...openingsConfig.links, ...links] })}
        />
      )}
      {parts.length > 0 && <PartList parts={parts} onRemove={id => setFloorplan({ parts: parts.filter(p => p.id !== id) })} />}
      {modelOpenings === null && !parts.length && <EmptyTab>{t('layout.floorplan.openingsEmpty')}</EmptyTab>}
    </>
  );

  const elementsTab = (
    <>
      <LampList
        lamps={lampChips}
        armed={lampArmed}
        onArm={() => {
          const arm = !lampArmed;
          clearDrafts();
          setTool('chip');
          setLampArmed(arm);
        }}
        onRemove={removeWidget}
      />
      <SolarList
        fields={solarFields}
        armed={!!solarDraft}
        onArm={() => {
          const arm = !solarDraft;
          clearDrafts();
          setSolarDraft(arm ? {} : null);
        }}
        onRemove={id => setFloorplan({ solar: solarFields.filter(f => f.id !== id) })}
      />
      {rooms.length || cables.length ? (
        <>
          <RoomList rooms={rooms} onRemove={id => setFloorplan({ rooms: rooms.filter(r => r.id !== id) })} />
          <CableList cables={cables} onRemove={id => setFloorplan({ cables: cables.filter(c => c.id !== id) })} />
        </>
      ) : (
        <EmptyTab>{t('layout.floorplan.elementsEmpty')}</EmptyTab>
      )}
    </>
  );

  return (
    <div className='relative flex-1 min-h-0'>
      {/* La zone reste montée sans image : `useElementBox` ne la mesure qu'au
          montage, et le plan choisi ensuite n'aurait jamais eu de taille. */}
      <div ref={areaRef} className={cn('absolute inset-0 flex', pan && 'overflow-x-auto')}>
        {model ? (
          <div
            ref={planRef}
            data-floorplan-plan='3d'
            className='absolute inset-0 select-none'
            style={{
              containerType: 'inline-size',
              ...surface,
              ...(sky && { background: `linear-gradient(to bottom, ${sky.top}, ${sky.horizon})`, borderRadius: '1.25rem' }),
            }}
          >
            {sky && sky.stars > 0 && (
              <div className='absolute inset-0 rounded-[1.25rem] pointer-events-none' style={{ ...STARS, opacity: sky.stars }} />
            )}
            {cloudy && <Clouds {...cloudy} moving={animated} />}
            {failed ? (
              <p className='m-auto absolute inset-0 h-fit w-fit max-w-sm px-4 py-3 rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-1)] shadow-[var(--ds-shadow-sheet)] text-sm text-[var(--ds-ink)] text-center'>
                {t(failed === 'webgl' ? 'layout.floorplan.webglError' : 'layout.floorplan.modelError')}
              </p>
            ) : (
              <Suspense fallback={null}>
                <Floorplan3D
                  ref={three}
                  model={assetUrl(model)}
                  camera={floorplan?.camera}
                  sunElevation={sunElevation}
                  sunAzimuth={sunAzimuth}
                  north={floorplan?.north ?? 0}
                  cloudiness={clouds}
                  nightLight={nightLight}
                  shadows={!perfSettings.disableShadows}
                  cutaway={floorplan?.cutaway !== false}
                  inset={showColumn && area.w ? (columnWidth + 12) / area.w : 0}
                  // Ni en édition, où l'on règle la vue, ni en économie d'énergie,
                  // ni quand la boussole oriente la maison.
                  idleRotate={((!!floorplan?.idleRotate && motionAllowed) || (backdrop && motionOk)) && !isEditMode && !compass}
                  compass={compass && isPhone && !isEditMode}
                  lampGlow={!!floorplan?.lampGlow}
                  lamps={lamps}
                  parts={partsProp}
                  openings={openingsProp}
                  outline={outline}
                  floors={floors}
                  cables={cablesProp}
                  solar={solarProp}
                  flowing={animated}
                  focus={focusRoom ?? null}
                  anchors={anchors}
                  onOcclusion={next => setOccluded(prev => (prev.size === next.size && [...next].every(id => prev.has(id)) ? prev : next))}
                  onFrame={projector.set}
                  onPick={isEditMode ? onModelPick : onViewPick}
                  onOrbit={() => setCompass(false)}
                  onHover={
                    isEditMode && ((draft && !draft.part) || (roomDraft && !roomDraft.naming) || (cableDraft && !cableDraft.cable))
                      ? setHover
                      : isEditMode && tool === 'part' && !draft && modelOpenings?.openings.length
                        ? (_, node) => setHoverOpening(openingAt(node)?.id ?? null)
                        : undefined
                  }
                  highlight={previewing ?? unnamed?.id ?? hovered}
                  alerts={opened.flatMap(g => (g.box && !aboveLevel(Math.min(g.box[0][1], g.box[1][1])) ? [g.box] : []))}
                  level={level}
                  onLoad={openings => setReady({ model, openings })}
                  onError={kind => setFailure({ model, kind })}
                />
              </Suspense>
            )}
            {!loaded && !failed && (
              <p className='absolute inset-0 m-auto h-fit w-fit text-sm text-[var(--ds-ink-muted)] pointer-events-none'>
                {t('layout.floorplan.loading')}
              </p>
            )}
            <Weather falling={falling} frost={frost} />
            {/* La puissance de chaque câble, à mi-longueur ; le câble qu'on trace,
                jusqu'au pointeur, en pixels. */}
            <Projected projector={projector}>
              {toScreen => (
                <CableOverlay
                  labels={cablesProp.map(({ id, kind, watts, points }) => ({ id, kind, watts, at: toScreen(polylineMidpoint(points)) }))}
                  draft={
                    cableDraft && !cableDraft.cable
                      ? [...cableDraft.points, ...(hover ? [hover] : [])]
                          .map(toScreen)
                          .filter(p => p !== null)
                          .map(p => ({ x: (p.x / 100) * area.w, y: (p.y / 100) * area.h }))
                      : null
                  }
                />
              )}
            </Projected>
            {items}
            {/* Les serrures des portes, à hauteur de poignée. */}
            {!isEditMode && !backdrop && !replaying && (
              <Projected projector={projector}>
                {toScreen =>
                  openingsConfig.links.map(link => {
                    const found = link.lock && modelOpenings?.openings.find(o => o.id === link.node);
                    if (!link.lock || !found || aboveLevel(found.min[1])) return null;
                    const at = toScreen([
                      (found.min[0] + found.max[0]) / 2,
                      found.min[1] + (found.max[1] - found.min[1]) * 0.45,
                      (found.min[2] + found.max[2]) / 2,
                    ]);
                    return at && <LockBadge key={link.node} entityId={link.lock} entity={entities[link.lock]} at={at} />;
                  })
                }
              </Projected>
            )}
            {showColumn && <FloorplanColumn ids={columnIds} width={columnWidth} onChange={ids => setFloorplan({ column: ids })} />}
            {/* En haut à droite : la météo, écrite sur le ciel. */}
            {!backdrop && (
              <div className='absolute right-3 top-3 z-20 flex flex-col items-end gap-4 pointer-events-none'>
                {loaded && !isEditMode && (
                  <div
                    ref={watchButtons}
                    data-tour='floorplan-buttons'
                    className='pointer-events-auto flex gap-2 rounded-[var(--ds-radius-pill)] bg-[var(--ds-surface-2)] p-1 shadow-[var(--ds-shadow-pin)]'
                  >
                    {compassReady && isPhone && (
                      <RoundButton
                        icon={Compass}
                        label={t('layout.floorplan.compass')}
                        onClick={() => setCompass(on => !on)}
                        pressed={compass}
                      />
                    )}
                    {(guards.length > 0 || alarm) && !replaying && (
                      <RoundButton
                        icon={ShieldCheck}
                        label={t(alarm ? 'layout.floorplan.securityAlarm' : 'layout.floorplan.security')}
                        onClick={() => {
                          // Avec une alarme, la vue sécurité s'ouvre sur le choix de son mode.
                          if (!security && alarm) setAlarmOpen(true);
                          setSecurity(on => !on);
                        }}
                        pressed={security}
                      />
                    )}
                    {roomTemperatures.some(Boolean) && !replaying && (
                      <RoundButton
                        icon={Thermometer}
                        label={t('layout.floorplan.thermal')}
                        onClick={() => setThermal(on => !on)}
                        pressed={thermal}
                      />
                    )}
                    <RoundButton
                      icon={HistoryIcon}
                      label={t('layout.floorplan.replay')}
                      onClick={() => (replaying ? closeReplay() : replay.open())}
                      pressed={replaying}
                    />
                    <RoundButton
                      icon={RotateCcw}
                      label={t('layout.floorplan.resetView')}
                      onClick={() => {
                        setFocusId(null);
                        setCompass(false);
                        three.current?.resetView();
                      }}
                    />
                    {menuPanels.length > 0 && <span aria-hidden className='mx-1 my-2 w-px bg-[var(--ds-surface-3)]' />}
                    {menuPanels.map(panel => (
                      <RoundButton
                        key={panel.id}
                        icon={resolveIcon(panel.icon) ?? LayoutGrid}
                        label={panel.name}
                        onClick={() => openPanel(`custom:${panel.id}`)}
                      />
                    ))}
                  </div>
                )}
                {entities[weatherId] && floorplan?.skyWeather !== false && !narrow && (
                  <SkyWeather weather={entities[weatherId]} sun={sunEntity} />
                )}
              </div>
            )}
            {addPopover}
            <Projected projector={projector}>
              {toScreen => {
                const cableEnd = cableDraft ? toScreen(cableDraft.points[cableDraft.points.length - 1]) : null;
                const roomNameAt = roomDraft?.naming ? toScreen(roomCenter(roomDraft)) : null;
                return (
                  <>
                    {isEditMode &&
                      rooms.map(room => {
                        const at = toScreen(roomCenter(room));
                        return (
                          at && (
                            <span
                              key={room.id}
                              className='absolute px-2 py-1 rounded-full bg-black/55 text-xs text-white pointer-events-none whitespace-nowrap'
                              style={{ left: `${at.x}%`, top: `${at.y}%`, translate: '-50% -50%' }}
                            >
                              {room.name}
                            </span>
                          )
                        );
                      })}
                    {showThermal &&
                      rooms.map((room, i) => {
                        const at = toScreen(roomCenter(room));
                        const temperature = roomTemperatures[i];
                        return (
                          at &&
                          temperature && (
                            <span
                              key={room.id}
                              className='absolute px-3 py-1 rounded-full text-sm font-semibold text-white shadow-lg pointer-events-none tabular-nums'
                              style={{
                                left: `${at.x}%`,
                                top: `${at.y}%`,
                                translate: '-50% -50%',
                                background: colorAlpha(thermalColor(temperature.celsius), 85),
                                opacity: focusRoom && focusRoom.id !== room.id ? 0.2 : 1,
                                transition: 'opacity .2s',
                              }}
                            >
                              {temperature.value.toFixed(1)}°
                            </span>
                          )
                        );
                      })}
                    {/* Le premier sommet de la pièce qu'on dessine : y recliquer la ferme. */}
                    {roomDraft && !roomDraft.naming && dot(toScreen([roomDraft.points[0][0], roomDraft.y, roomDraft.points[0][1]]))}
                    {/* La pièce tout juste fermée : on la nomme en son centre. */}
                    {roomDraft?.naming && roomNameAt && (
                      <RoomNamePopover
                        at={roomNameAt}
                        defaultName={t('layout.floorplan.roomDefault', { n: rooms.length + 1 })}
                        onAdd={name => {
                          setFloorplan({
                            rooms: [...rooms, { id: newId('room'), name, y: roomDraft.y, points: roomDraft.points }],
                          });
                          setRoomDraft(null);
                        }}
                        onCancel={() => setRoomDraft(null)}
                      />
                    )}
                    {/* Le câble tracé jusqu'au bout : on choisit son entité à son bout. */}
                    {cableDraft?.cable && cableEnd && (
                      <CablePopover
                        cable={cableDraft.cable}
                        at={cableEnd}
                        onChange={cable => setCableDraft({ ...cableDraft, cable })}
                        onAdd={() => {
                          if (cableDraft.cable) setFloorplan({ cables: [...cables, cableDraft.cable] });
                          setCableDraft(null);
                        }}
                        onCancel={() => setCableDraft(null)}
                      />
                    )}
                    {/* Le champ de panneaux posé : on choisit sa production sous son second coin. */}
                    {solarDraft?.field && solarDraft.at && (
                      <SolarPopover
                        field={solarDraft.field}
                        at={solarDraft.at}
                        onChange={field => setSolarDraft({ ...solarDraft, field })}
                        onAdd={() => {
                          if (solarDraft.field) setFloorplan({ solar: [...solarFields, solarDraft.field] });
                          setSolarDraft(null);
                        }}
                        onCancel={() => setSolarDraft(null)}
                      />
                    )}
                    {/* Le premier coin d'un élément qu'on dessine ; puis ses deux coins, qu'on
                        peut reprendre — le coin repris suit le pointeur. */}
                    {draft && !draft.part && dot(toScreen(draft.a))}
                    {drawnPart &&
                      (['a', 'b'] as const).map(corner => {
                        const at = toScreen(adjust?.corner === corner ? adjust.point : drawnPart[corner]);
                        if (!at) return null;
                        return (
                          <button
                            key={corner}
                            type='button'
                            aria-label={t('layout.floorplan.partCorner')}
                            title={t('layout.floorplan.partCorner')}
                            className='absolute z-20 w-4 h-4 rounded-full bg-[var(--ds-warm-light)] ring-4 ring-amber-400/30 cursor-move touch-none text-[var(--ds-warm-light-ink)]'
                            style={{ left: `${at.x}%`, top: `${at.y}%`, translate: '-50% -50%' }}
                            onPointerDown={e => {
                              e.stopPropagation();
                              e.currentTarget.setPointerCapture(e.pointerId);
                            }}
                            onPointerMove={dragCorner(corner)}
                            onPointerUp={commitCorner}
                          />
                        );
                      })}
                  </>
                );
              }}
            </Projected>
            {unnamed && (
              <DraftPopover
                title={t('layout.floorplan.openingUnnamedTitle')}
                onCancel={() => setUnnamed(null)}
                style={{
                  left: `clamp(8rem, ${unnamed.at.x}%, calc(100% - 8rem))`,
                  top: `calc(${unnamed.at.y}% + 0.75rem)`,
                  translate: '-50% 0',
                }}
              >
                <p className='px-1 text-xs leading-snug text-[var(--ds-ink-muted)]'>{t('layout.floorplan.openingUnnamedHelp')}</p>
                <button
                  onClick={() => {
                    setDraft({ a: unnamed.anchor, from: unnamed.at });
                    setUnnamed(null);
                  }}
                  className='ml-auto min-h-11 px-3 py-2 rounded-[var(--ds-radius-sm)] text-xs font-medium bg-[var(--ds-surface-2)] border border-[var(--ds-surface-3)] text-[var(--ds-ink)]'
                >
                  {t('layout.floorplan.openingDrawAnyway')}
                </button>
              </DraftPopover>
            )}
            {openingDraft &&
              modelOpenings &&
              (() => {
                const opening = modelOpenings.openings.find(o => o.id === openingDraft.link.node);
                if (!opening) return null;
                return (
                  <OpeningPopover
                    label={openingLabel(opening, modelOpenings.families)}
                    family={opening.family}
                    count={modelOpenings.families.find(f => f.name === opening.family)?.count ?? 1}
                    kind={openingDraft.kind}
                    link={openingDraft.link}
                    linked={openingsConfig.links.some(l => l.node === opening.id)}
                    single={opening.nodes.length < 2}
                    around={openingDraft.around}
                    onKind={kind => setOpeningDraft({ ...openingDraft, kind })}
                    onChange={link => setOpeningDraft({ ...openingDraft, link })}
                    onSave={saveOpening}
                    onUnlink={() => {
                      setOpenings({ links: openingsConfig.links.filter(l => l.node !== opening.id) });
                      setOpeningDraft(null);
                    }}
                    onCancel={() => setOpeningDraft(null)}
                  />
                );
              })()}
            {draft?.part && draft.around && (
              <PartPopover
                part={draft.part}
                around={draft.around}
                onChange={part => setDraft({ ...draft, part })}
                onAdd={() => {
                  if (draft.part) setFloorplan({ parts: [...parts, draft.part] });
                  setDraft(null);
                }}
                onCancel={() => setDraft(null)}
              />
            )}
            {replay.span && !isEditMode && !backdrop && (
              <div className='absolute right-3 bottom-3 z-30 flex' style={{ left: showColumn ? columnWidth + 24 : 12 }}>
                <ReplayBar
                  start={replay.span.start}
                  end={replay.span.end}
                  time={replay.time}
                  running={replay.running}
                  onSeek={replay.seek}
                  onToggle={replay.toggle}
                />
              </div>
            )}
            {/* En bas à droite, comme sur l'Echo Show : le filtre, puis les étages. */}
            {loaded && !isEditMode && !backdrop && (levels.length > 1 || presentKinds.length > 0) && (
              <div className='absolute right-3 z-30 flex flex-col items-center gap-3' style={{ bottom: replay.span ? 88 : 12 }}>
                {presentKinds.length > 0 && !replaying && <ChipFilter kinds={presentKinds} hidden={hiddenKinds} onToggle={toggleKind} />}
                {levels.length > 1 && <LevelPicker levels={levels} level={level} onChange={setLevelChoice} />}
              </div>
            )}
            {/* Le popover de la lampe touchée. */}
            {lightPop && !isEditMode && !backdrop && (
              <LightPopover entityId={lightPop.entityId} at={lightPop.at} bounds={lightPop.bounds} onClose={() => setLightPop(null)} />
            )}
            {alarm && (
              <AlarmModeModal
                entityId={alarmId}
                open={alarmOpen}
                onClose={() => setAlarmOpen(false)}
                notice={
                  guards.length > 0 && (
                    <p
                      className={cn(
                        'flex items-center gap-2 text-xs font-medium',
                        openedNames.length ? 'text-[var(--ds-alert-text)]' : 'text-[var(--ds-good-text)]'
                      )}
                    >
                      {openedNames.length ? <ShieldAlert size={14} className='shrink-0' /> : <ShieldCheck size={14} className='shrink-0' />}
                      {securityText}
                    </p>
                  )
                }
              />
            )}
            {/* En haut à gauche, à droite de la colonne : le retour à toute la maison, les chips d'état. */}
            {loaded && !isEditMode && !backdrop && (
              // Sur un écran étroit, sous le menu : côte à côte, ils se recouvraient.
              // Étroit (téléphone) : toute la largeur, en lignes. Bornés à 55 %, ils s'empilaient en colonne
              // et cachaient un tiers de la maquette.
              <div
                className={cn(
                  'absolute z-30 flex flex-wrap items-start gap-2 pointer-events-none *:pointer-events-auto',
                  !narrow && 'max-w-[55%]'
                )}
                style={{ left: showColumn ? columnWidth + 24 : 12, top: narrow ? 76 : 12, right: narrow ? 12 : buttonsWidth + 20 }}
              >
                {!focusRoom && (
                  <HomePill
                    onClick={() => {
                      setFocusId(null);
                      setCompass(false);
                      three.current?.resetView();
                    }}
                  />
                )}
                {focusRoom && (
                  <motion.button
                    initial={motionAllowed ? { opacity: 0, x: -8 } : false}
                    animate={{ opacity: 1, x: 0 }}
                    onClick={() => setFocusId(null)}
                    title={t('layout.floorplan.focusBack')}
                    // La puce « maison » de l'Echo Show : le retour à toute la maison.
                    className='flex h-[52px] items-center gap-2 rounded-[var(--ds-radius-pill)] bg-[var(--ds-home)] pl-3 pr-4 text-[1.0625rem] font-semibold text-[var(--ds-home-ink)] shadow-[var(--ds-shadow-pin)]'
                  >
                    <ChevronLeft size={20} />
                    {focusRoom.name}
                  </motion.button>
                )}
                {!replaying && (
                  <StatusChips
                    alarm={alarm}
                    onAlarm={() => setAlarmOpen(true)}
                    lamps={[...new Set(lampChips.map(c => c.entityId))].map(entityId => ({ entityId, entity: entities[entityId] }))}
                    open={guards.length ? openNow : null}
                    security={security}
                    onSecurity={() => setSecurity(on => !on)}
                  />
                )}
                {/* Sous les chips, ce qui est resté ouvert, par son nom. */}
                {showSecurity && <span className='basis-full h-0' />}
                {showSecurity && (
                  <div
                    role='status'
                    className={cn(
                      'flex h-11 max-w-full items-center gap-2 rounded-[var(--ds-radius-pill)] bg-[var(--ds-surface-2)] px-4 text-[0.9375rem] font-semibold text-[var(--ds-ink)] shadow-[var(--ds-shadow-pin)]'
                    )}
                  >
                    {openedNames.length ? (
                      <ShieldAlert size={18} className='shrink-0 text-[var(--ds-alert-text)]' />
                    ) : (
                      <ShieldCheck size={18} className='shrink-0 text-[var(--ds-good-text)]' />
                    )}
                    <span className='truncate'>{securityText}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : !image ? (
          <div className='m-auto w-full max-w-sm flex flex-col items-center gap-3 p-6 rounded-[var(--ds-radius-xl)] bg-[var(--ds-surface-1)] shadow-[var(--ds-shadow-sheet)] text-center'>
            <MapIcon size={28} className='text-[var(--ds-ink-muted)]' />
            <h2 className='text-[var(--ds-ink)] font-semibold'>{t('layout.floorplan.emptyTitle')}</h2>
            <p className='text-[var(--ds-ink-muted)] text-sm'>
              {isEditMode ? t('layout.floorplan.imageHint') : t('layout.floorplan.emptyView')}
            </p>
            {isEditMode && (
              <div className='w-full flex flex-col gap-3 text-left'>
                {picker}
                <p className='text-[var(--ds-ink-muted)] text-xs text-center'>{t('layout.floorplan.orModel')}</p>
                {modelField}
              </div>
            )}
          </div>
        ) : (
          <div
            ref={planRef}
            data-floorplan-plan
            onClick={onPlanClick}
            className={cn('relative m-auto shrink-0 select-none', isEditMode && 'cursor-crosshair')}
            // `inline-size` : les pastilles dimensionnent leur texte en `cqi`,
            // c'est-à-dire en % de la largeur du plan.
            style={{ width: plan.w, height: plan.h, containerType: 'inline-size', ...surface }}
          >
            <img
              src={assetUrl(image)}
              alt=''
              draggable={false}
              onLoad={e => {
                const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                if (w && h) setAspect(w / h);
              }}
              className='absolute inset-0 w-full h-full object-contain'
              style={{ filter: dimmed ? 'brightness(0.5) saturate(0.85)' : undefined, transition: 'filter .3s ease-out' }}
            />

            {/* Un seul calque en `screen` plutôt qu'un par halo : les halos
                s'additionnent entre eux, puis éclaircissent le plan en une fois. */}
            <div className='absolute inset-0 pointer-events-none' style={{ mixBlendMode: 'screen' }}>
              {glows.map(g => {
                const glow = lightGlow(entities[g.entityId]?.state, entities[g.entityId]?.attributes);
                if (!glow) return null;
                const [r, gr, b] = glow.color;
                return (
                  <div
                    key={g.id}
                    className='absolute rounded-full'
                    style={{
                      left: `${g.pos.x}%`,
                      top: `${g.pos.y}%`,
                      width: `${g.size}%`,
                      aspectRatio: '1',
                      translate: '-50% -50%',
                      background: `radial-gradient(closest-side, rgba(${r},${gr},${b},${glow.opacity}), rgba(${r},${gr},${b},0))`,
                    }}
                  />
                );
              })}
            </div>

            {items}
            {addPopover}
          </div>
        )}
      </div>

      {isEditMode && model && (
        <SettingsPanel
          tab={panel === 'image' ? null : panel}
          onTab={setPanel}
          left={showColumn ? columnWidth + 24 : undefined}
          tool={tool}
          onTool={next => {
            setTool(next);
            clearDrafts();
          }}
          hint={hintText}
          tabs={[
            { id: 'model', icon: BoxIcon, label: t('layout.floorplan.tabModel'), content: modelTab },
            { id: 'ambiance', icon: Sun, label: t('layout.floorplan.tabAmbiance'), content: ambianceTab },
            {
              id: 'openings',
              icon: DoorOpen,
              label: t('layout.floorplan.tabOpenings'),
              badge: (modelOpenings ? typedOpenings(modelOpenings, openingsConfig.kinds).length : 0) + parts.length,
              content: openingsTab,
            },
            {
              id: 'elements',
              icon: Layers,
              label: t('layout.floorplan.tabElements'),
              badge: lampChips.length + rooms.length + cables.length + solarFields.length,
              content: elementsTab,
            },
          ]}
        />
      )}
      {isEditMode && !model && image && (
        <div className='absolute left-2 top-2 z-30 w-72 max-w-[calc(100%-1rem)] flex flex-col gap-2 p-3 rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-1)] text-[var(--ds-ink)] shadow-[var(--ds-shadow-sheet)]'>
          <div className='flex flex-wrap items-center gap-2'>
            {panelButton('image', ImageIcon, t('layout.floorplan.image'))}
            {panelButton('model', BoxIcon, t('layout.floorplan.model'))}
            <label className='flex min-h-11 items-center gap-2 text-xs text-[var(--ds-ink-muted)] cursor-pointer select-none'>
              <input
                type='checkbox'
                checked={floorplan?.dimAtNight !== false}
                onChange={e => setFloorplan({ dimAtNight: e.target.checked })}
                className='accent-[var(--ds-accent)]'
              />
              {t('layout.floorplan.dimAtNight')}
            </label>
          </div>
          {panel === 'image' && picker}
          {panel === 'model' && modelField}
          <p className='text-xs text-[var(--ds-ink-muted)] px-1'>{t(`layout.floorplan.${hint}`)}</p>
        </div>
      )}
    </div>
  );
}
