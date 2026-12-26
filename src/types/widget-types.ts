/**
 * Per-widget configuration types.
 * Each widget type has its own config interface with the entity_ids and options
 * that the user can customize via the edit modal.
 */

import type { SoundPreset } from '@/lib/sounds';
import type { CardActionsConfig } from './card-actions';
import type { CardAppearanceConfig } from './card-appearance';
import type { CardStateStylesConfig } from './card-state-styles';
import type { CardVisibilityConfig } from './card-visibility';

/**
 * Le cœur commun à toutes les cards : actions tap/appui long, visibilité
 * conditionnelle, styles d'état et apparence (sans fond, sans titre). La tuile
 * (`GridItem`) et l'éditeur les appliquent à tous les widgets ; chaque config
 * l'étend et ajoute ses propres champs.
 */
export interface WidgetConfigBase extends CardActionsConfig, CardVisibilityConfig, CardStateStylesConfig, CardAppearanceConfig {}

/** Optional sound overrides — per-action map of custom sound presets */
export interface WidgetSoundOverrides {
  soundOverrides?: Record<string, SoundPreset>;
}

// ── Activity Bar ──────────────────────────────────────────────────────────────
export interface ActivityPill {
  id: string;
  entityId: string;
  label: string;
  icon?: string; // lucide icon name
  /** Template: {state} is replaced by entity state, {attr.X} by attribute X */
  template?: string;
  /** Accent colour — `#hex` or a Nunjucks template; overrides the state-derived colour */
  color?: string;
  /** Icon-only pill: hide the text entirely (like a Mushroom badge without `content`) */
  hideLabel?: boolean;
  /** Click behaviour: nothing, detail sheet, entity toggle, or a HA service */
  action?: 'none' | 'more-info' | 'toggle' | 'service';
  /** action === 'service': 'domain.service', called on the pill entity */
  service?: string;
}

export interface ActivityBarConfig extends WidgetConfigBase {
  type: 'activity';
  pills: ActivityPill[];
  persons?: PersonEntry[];
}

// ── Camera ────────────────────────────────────────────────────────────────────
export interface CameraEntry {
  entityId: string;
  name: string;
  /** Camera entity whose still image is shown while the stream loads */
  posterEntity?: string;
  /**
   * Entité dont le dernier changement date l'événement affiché sous le nom
   * (« il y a 3 min ») — typiquement un détecteur de mouvement de la caméra.
   */
  eventEntity?: string;
}

export type CameraStreamMode = 'auto' | 'mjpeg' | 'hls';

export interface CameraCardConfig extends WidgetConfigBase, WidgetSoundOverrides {
  type: 'camera';
  cameras: CameraEntry[];
  selectorEntity?: string; // input_select for remembering selection
  streamMode?: CameraStreamMode; // 'auto' (default) | 'mjpeg' (caméras nativement MJPEG) | 'hls'
}

// ── Weather ───────────────────────────────────────────────────────────────────

/** All HA weather conditions that can have custom icons */
export type WeatherCondition =
  | 'clear-night'
  | 'cloudy'
  | 'exceptional'
  | 'fog'
  | 'hail'
  | 'lightning'
  | 'lightning-rainy'
  | 'partlycloudy'
  | 'pouring'
  | 'rainy'
  | 'snowy'
  | 'snowy-rainy'
  | 'sunny'
  | 'windy'
  | 'windy-variant';

export interface WeatherCardConfig extends WidgetConfigBase {
  type: 'weather';
  entityId: string; // weather.xxx
  /** Ville affichée au-dessus de la température (« Paris, FR »). Absente : rien. */
  name?: string;
  /** Advanced: override default icons per weather condition.
   *  Value is a Lucide icon name or "custom:/uploads/icons/{file}" */
  customIcons?: Partial<Record<WeatherCondition, string>>;
}

// ── Energy ────────────────────────────────────────────────────────────────────
export interface EnergyCardConfig extends WidgetConfigBase {
  type: 'energy';
  name?: string;
  batteryLevelEntity: string;
  batteryStateEntity: string;
  gridInputPowerEntity: string;
  homeOutputPowerEntity: string;
  solarProductionEntity: string;
  showInfoPanel?: boolean;
}

// ── Energy flow ───────────────────────────────────────────────────────────────
export interface EnergyFlowCardConfig extends WidgetConfigBase {
  type: 'energy_flow';
  name?: string;
  solarProductionEntity: string;
  homeOutputPowerEntity: string;
  gridInputPowerEntity: string;
  batteryLevelEntity: string;
  batteryStateEntity: string;
  /** Inverse la convention de signe du capteur réseau (positif = soutirage) */
  gridInvert?: boolean;
}

// ── Tempo EDF ─────────────────────────────────────────────────────────────────
export interface TempoCardConfig extends WidgetConfigBase {
  type: 'tempo';
  /** Tarif suivi. `ejp` : jours de pointe mobile, `remainingRedEntity` compte les jours EJP restants. Défaut `tempo`. */
  mode?: 'tempo' | 'ejp';
  currentColorEntity: string;
  nextColorEntity: string;
  offPeakEntity: string;
  remainingBlueEntity: string;
  remainingWhiteEntity: string;
  remainingRedEntity: string;
  /** EJP : mois de la saison (`'1'`…`'12'`) où demain reste « en attente » avant l'annonce. Défaut nov.–mars. */
  ejpMonths?: string[];
  /** EJP : heure d'annonce du lendemain ; avant, demain non EJP s'affiche « en attente ». Défaut 14. */
  ejpAnnounceHour?: number;
}

// ── Thermostat ────────────────────────────────────────────────────────────────
export interface ThermostatCardConfig extends WidgetConfigBase, WidgetSoundOverrides {
  type: 'thermostat';
  entityId: string; // climate.xxx
  /** Nom affiché (sinon friendly_name) */
  name?: string;
  minTemp?: number;
  maxTemp?: number;
  showInfoPanel?: boolean;
}

// ── Room Control ──────────────────────────────────────────────────────────────
/** A single control button shown inside a room card */
export interface RoomControl {
  /** Label shown under the icon */
  label: string;
  /** Lucide icon or custom:// */
  icon: string;
  /** HA domain (light, cover, script, …) */
  domain: string;
  /** Service to call (toggle, turn_on, open_cover, …) */
  service: string;
  /** Target entity id */
  entityId?: string;
  /** If set, the button color reflects this entity's state (on/off) */
  stateEntity?: string;
  /** Accent color when active — `#hex` or a Nunjucks template */
  color?: string;
  /**
   * Derived from an area: the entities the button drives, and whose state
   * colours it — actif dès que l'une l'est.
   *
   * Visées une par une, et non par `area_id` : la bascule d'un domaine passe
   * par `homeassistant.toggle`, qui sur une zone entière bascule *toutes* ses
   * entités — le bouton « ventilation » ouvrait aussi les volets.
   */
  entityIds?: string[];
}

// ── Shortcuts ─────────────────────────────────────────────────────────────────
export interface ShortcutEntry {
  id: string;
  label: string;
  icon: string; // lucide icon name
  panelId: string;
  color: string; // tailwind gradient classes
  statusEntity?: string; // optional entity for status display
}

export interface ShortcutsCardConfig extends WidgetConfigBase {
  type: 'shortcuts';
  shortcuts: ShortcutEntry[];
}

// ── Greeting / Clock ──────────────────────────────────────────────────────────
export interface GreetingCardConfig extends WidgetConfigBase {
  type: 'greeting';
  locale?: string;
}

// ── Sensor ────────────────────────────────────────────────────────────────────
export type SensorVariant = 'default' | 'gauge' | 'sparkline' | 'bar';

export interface SensorCardConfig extends WidgetConfigBase, WidgetSoundOverrides {
  type: 'sensor';
  entityId: string;
  name?: string;
  icon?: string;
  variant?: SensorVariant;
  min?: number;
  max?: number;
  thresholds?: { value: number; color: string }[];
  onText?: string;
  offText?: string;
  showInfoPanel?: boolean;
  staleBadge?: boolean;
  staleThresholdMinutes?: number;
}

// ── Light ─────────────────────────────────────────────────────────────────────
export interface LightCardConfig extends WidgetConfigBase, WidgetSoundOverrides {
  type: 'light';
  entityId: string; // light.xxx ou light.group_xxx
  name?: string; // Nom affiché (sinon friendly_name)
  icon?: string; // Icône lucide custom
  /** C'est un groupe : la carte affiche « X/Y allumées » quand la liste de ses lampes est connue. */
  isGroup?: boolean;
  /** Les lampes à compter ; à défaut, celles que Home Assistant liste dans l'attribut `entity_id` du groupe. */
  groupEntities?: string[];
  showInfoPanel?: boolean;
  /** Afficher le slider de luminosité (défaut: true) */
  showBrightness?: boolean;
  /** Afficher le slider de température de couleur (défaut: true) */
  showColorTemp?: boolean;
  /** Afficher le slider de teinte couleur (défaut: true) */
  showColor?: boolean;
}

// ── Person Status ─────────────────────────────────────────────────────────────
export interface PersonEntry {
  entityId: string; // person.user_1, person.user_2
  name?: string; // Nom custom (sinon friendly_name)
}

export interface PersonStatusConfig extends WidgetConfigBase {
  type: 'person';
  persons: PersonEntry[];
  showInfoPanel?: boolean;
}

// ── Cover (volets/stores) ─────────────────────────────────────────────────────
export interface CoverCardConfig extends WidgetConfigBase, WidgetSoundOverrides {
  type: 'cover';
  entityId: string; // cover.living_room
  name?: string; // Nom custom
  icon?: string; // Icône lucide (sinon Blinds par défaut)
  /** Afficher le contrôle de tilt (inclinaison) si supporté */
  showTilt?: boolean;
  showInfoPanel?: boolean;
}

// ── Automation ───────────────────────────────────────────────────────────────
export interface AutomationCardConfig extends WidgetConfigBase, WidgetSoundOverrides {
  type: 'automation';
  /** Entity ID de l'automatisation (domain: automation) */
  entityId: string;
  /** Nom affiché (override du friendly_name) */
  name?: string;
  /** Icône Lucide personnalisée */
  icon?: string;
  showInfoPanel?: boolean;
  /** Sous-titre fixe, à la place de « déclenchée il y a… » */
  subtitle?: string;
  /** `input_datetime` (heure seule) : affiche un réglage d'heure sous l'interrupteur */
  timeEntityId?: string;
}

// ── Automation list ───────────────────────────────────────────────────────────

/** Une ligne de la liste d'automatisations */
export interface AutomationItem {
  /** Entity ID de l'automatisation (domain: automation) */
  entityId: string;
  /** Nom affiché (override du friendly_name) */
  name?: string;
  /** Icône Lucide personnalisée */
  icon?: string;
}

export interface AutomationListCardConfig extends WidgetConfigBase, WidgetSoundOverrides {
  type: 'automation_list';
  /** Titre de la card */
  name?: string;
  /** Automatisations listées, dans l'ordre d'affichage */
  automations: AutomationItem[];
}

// ── Button ────────────────────────────────────────────────────────────────────
export interface ButtonCardConfig extends WidgetConfigBase, WidgetSoundOverrides {
  type: 'button';
  /** Label displayed on the button */
  label: string;
  /** Lucide icon name or custom:// URL */
  icon?: string;
  /** Accent color (hex or css color) */
  color?: string;
  /** HA domain to call (e.g. 'script', 'homeassistant', 'light') */
  domain: string;
  /** Service to call (e.g. 'turn_on', 'toggle') */
  service: string;
  /** Target entity_id (optional) */
  entityId?: string;
  /** Extra service data (JSON string) */
  serviceData?: string;
  /** Show a confirmation dialog before calling (default: false) */
  requireConfirm?: boolean;
  /** Confirmation message shown in dialog */
  confirmText?: string;
  /** Optional subtitle / description shown under the label */
  subtitle?: string;
}

// ── Alarm ─────────────────────────────────────────────────────────────────────
export type ArmMode = 'disarm' | 'home' | 'away' | 'night' | 'vacation';

export interface AlarmCardConfig extends WidgetConfigBase {
  type: 'alarm';
  entityId: string; // alarm_control_panel.xxx
  name?: string;
  /** Whether a PIN code is required to arm/disarm (default: true) */
  requireCode?: boolean;
  /** Which arm mode buttons to show in the card (default: all) */
  armModes?: ArmMode[];
}

// ── Vacuum ────────────────────────────────────────────────────────────────────
export interface VacuumRoom {
  /** Unique ID for this room (e.g. "16") */
  id: string;
  /** Display name */
  name: string;
  /** Roborock segment ID (numeric) for app_segment_clean */
  segmentId?: number;
  /** Optional icon name (lucide) */
  icon?: string;
}

/** A select entity to display as a dropdown control on the vacuum card */
export interface VacuumSelectEntity {
  /** Entity ID (e.g. select.roborock_qrevo_maxv_fan_speed) */
  entityId: string;
  /** Custom label override (falls back to friendly_name) */
  label?: string;
}

export interface VacuumCardConfig extends WidgetConfigBase, WidgetSoundOverrides {
  type: 'vacuum';
  entityId: string; // vacuum.xxx
  name?: string;
  /** Room/segment definitions from Roborock map */
  rooms?: VacuumRoom[];
  /** Select entities to show as controls (fan speed, scrub intensity, mop route…) */
  selects?: VacuumSelectEntity[];
}

// ── Media Player ──────────────────────────────────────────────────────────────
export interface MediaPlayerCardConfig extends WidgetConfigBase, WidgetSoundOverrides {
  type: 'media_player';
  entityId: string; // media_player.xxx
  /**
   * `music_assistant` : pas de lecteur fixé, la card suit l'enceinte Music
   * Assistant qui joue (sinon la dernière choisie). `entity` par défaut.
   */
  source?: 'entity' | 'music_assistant';
  name?: string;
  /** Layout variant: 'horizontal' (default), 'vertical', 'compact' */
  disposition?: 'horizontal' | 'vertical' | 'compact';
  /** Force compact single-row layout regardless of disposition */
  compact?: boolean;
}

// ── Template (Mushroom-style) ─────────────────────────────────────────────────
export interface TemplateCardConfig extends WidgetConfigBase {
  type: 'template';
  entityId?: string; // Entité contextuelle (optionnelle)
  primaryInfo: string; // Template Nunjucks — info principale
  secondaryInfo?: string; // Template Nunjucks — info secondaire
  icon?: string; // Template Nunjucks — icône (mdi:xxx ou lucide)
  iconColor?: string; // Template Nunjucks — couleur icône
  image?: string; // Template Nunjucks — URL image
  showInfoPanel?: boolean;
}

// ── Pellet stove ─────────────────────────────────────────────────────────────
export interface PelletCardConfig extends WidgetConfigBase {
  type: 'pellet';
  entityId: string; // climate.xxx
  name?: string;
}

// ── Group ─────────────────────────────────────────────────────────────────────
/** A child widget entry stored inside a GroupCard */
export interface GroupChild {
  /** Unique ID — also used as key in allWidgetConfigs[pageId] */
  id: string;
  /** Widget type — drives which component is rendered */
  type: Exclude<WidgetType, 'group'>;
}

/** Pseudo-type used before WidgetType is defined — resolved via the union below */
type WidgetType =
  | 'camera'
  | 'weather'
  | 'thermostat'
  | 'shortcuts'
  | 'tempo'
  | 'energy'
  | 'greeting'
  | 'activity'
  | 'sensor'
  | 'light'
  | 'person'
  | 'cover'
  | 'template'
  | 'automation'
  | 'button'
  | 'media_player'
  | 'alarm'
  | 'vacuum'
  | 'pellet'
  | 'room'
  | 'group';

export interface GroupCardConfig extends WidgetConfigBase, WidgetSoundOverrides {
  type: 'group';
  /** Optional title shown at the top */
  title?: string;
  /** Number of columns in the internal mini-grid (default: 2) */
  columns?: 1 | 2 | 3;
  /** Gap between children in px (default: 8) */
  gap?: number;
  /** Ordered list of child widgets */
  children: GroupChild[];
}

// ── Room (standalone) ─────────────────────────────────────────────────────────
export interface RoomCardConfig extends WidgetConfigBase, WidgetSoundOverrides {
  type: 'room';
  label: string;
  icon: string;
  tempEntity?: string;
  humidityEntity?: string;
  lightEntities?: string[];
  controls?: RoomControl[];
  panelId?: string;
  /** HA area id — its entities feed the card, like the built-in area card */
  area?: string;
  /**
   * Which controls the area contributes: `'light'` for a whole domain,
   * `'light.kitchen_strip'` for a single entity. The dot tells them apart.
   */
  areaControls?: string[];
}

// ── Union type ────────────────────────────────────────────────────────────────
/** Rendu du graphique : courbe pour du numérique, frise pour du binaire */
export type ChartVariant = 'line' | 'timeline';

export interface ChartCardConfig extends WidgetConfigBase {
  type: 'chart';
  entityId?: string;
  name?: string;
  /** Fenêtre d'historique, en heures */
  hours?: number;
  variant?: ChartVariant;
  color?: string;
}

export interface BatteriesCardConfig extends WidgetConfigBase {
  type: 'batteries';
  name?: string;
  /** Seuil d'alerte, en % */
  threshold?: number;
  /** N'afficher que les batteries sous le seuil */
  onlyLow?: boolean;
  /** Entités à ignorer (faux positifs du filtre par device_class) */
  exclude?: string[];
}

export interface LockCardConfig extends WidgetConfigBase {
  type: 'lock';
  entityId?: string;
  name?: string;
  /** Demander une confirmation avant de déverrouiller */
  confirmUnlock?: boolean;
}

export interface CalendarCardConfig extends WidgetConfigBase {
  type: 'calendar';
  /** Agendas agrégés dans la card */
  entityIds?: string[];
  /**
   * Agenda unique, écrit par l'ajout de widget avant qu'il sache viser
   * `entityIds`. Lu en repli : les cards déjà posées affichaient le message
   * « choisir un agenda » alors qu'un agenda *avait* été choisi.
   */
  entityId?: string;
  name?: string;
  /** Horizon en jours */
  days?: number;
  /** Nombre maximum d'évènements listés */
  max?: number;
  /** La grande date de l'Echo Show à gauche des évènements, sur une card large. */
  showDate?: boolean;
}

export interface TodoCardConfig extends WidgetConfigBase {
  type: 'todo';
  entityId?: string;
  name?: string;
  /** Afficher aussi les tâches terminées */
  showCompleted?: boolean;
  /** Champ de saisie pour ajouter une tâche */
  allowAdd?: boolean;
}

export interface FanCardConfig extends WidgetConfigBase {
  type: 'fan';
  entityId?: string;
  name?: string;
  /** Masquer le bouton d'oscillation même si l'entité le gère */
  hideOscillate?: boolean;
  showInfoPanel?: boolean;
}

export interface ClockCardConfig extends WidgetConfigBase {
  type: 'clock';
  name?: string;
  /** `date` : la grande date de l'Echo Show (« JEU. OCT. 29 ») à la place de l'heure */
  display?: 'time' | 'date';
  /** Cadran analogique quand la card est assez haute */
  showAnalog?: boolean;
  showDate?: boolean;
  showSeconds?: boolean;
  /** Format 12 h avec AM/PM, sinon 24 h */
  hour12?: boolean;
}

export interface ChipCardConfig extends WidgetConfigBase {
  type: 'chip';
  entityId?: string;
  /** Affiché devant l'état s'il est renseigné — sinon la pastille ne montre que l'état */
  name?: string;
  icon?: string;
  /** Page plan : halo de la couleur de la lampe quand elle est allumée (lumières seulement) */
  glow?: boolean;
  /** Diamètre du halo, en % de la largeur du plan */
  glowSize?: number;
}

export interface WelcomeCardConfig extends WidgetConfigBase {
  type: 'welcome';
  /** Scripts ou scènes proposés sous la salutation, avec un bouton « Lancer ». */
  routines?: string[];
}

export interface CameraEventsCardConfig extends WidgetConfigBase {
  type: 'camera_events';
  name?: string;
  /** Identifiant de l'instance dans l'intégration Frigate. Défaut `frigate`. */
  instanceId?: string;
  /** Caméras, par leur nom Frigate, séparées par des virgules. Vide : toutes. */
  cameras?: string;
  /** Fenêtre des événements, en heures. Défaut 12. */
  hours?: number;
}

/** Une section de la card « Volets par section » : une zone HA, ou des volets choisis (qui l'emportent). */
export interface CoverSection {
  name?: string;
  area?: string;
  covers?: string[];
}

export interface CoverSectionsCardConfig extends WidgetConfigBase {
  type: 'cover_sections';
  sections?: CoverSection[];
  /** Entre deux sections : un trait, de l'espace, ou rien */
  separator?: 'line' | 'space' | 'none';
  /** Volets par ligne, au plus ; absent ou 0 = autant que la largeur en tient */
  columns?: number;
  /** Un volet : pilule et boutons sur une ligne (défaut), ou boutons sous la pilule */
  tileLayout?: 'inline' | 'stacked';
  /** Bloc « Tout ouvrir / Tout fermer » (défaut : affiché) */
  showAll?: boolean;
  /** Bloc sur sa propre ligne sous les sections (défaut), ou à côté du dernier volet sur deux cases */
  allPlacement?: 'row' | 'inline';
  allTitle?: string;
  /** Volets visés par « Tout ouvrir / Tout fermer » ; vide = tous ceux de la card */
  allCovers?: string[];
}

export interface AlarmKeypadCardConfig extends WidgetConfigBase {
  type: 'alarm_keypad';
  entityId?: string;
  name?: string;
}

export type WidgetConfig =
  | ActivityBarConfig
  | CameraCardConfig
  | WeatherCardConfig
  | EnergyCardConfig
  | EnergyFlowCardConfig
  | TempoCardConfig
  | ThermostatCardConfig
  | ShortcutsCardConfig
  | GreetingCardConfig
  | SensorCardConfig
  | LightCardConfig
  | PersonStatusConfig
  | CoverCardConfig
  | TemplateCardConfig
  | AutomationCardConfig
  | AutomationListCardConfig
  | ButtonCardConfig
  | MediaPlayerCardConfig
  | AlarmCardConfig
  | VacuumCardConfig
  | PelletCardConfig
  | GroupCardConfig
  | RoomCardConfig
  | ChartCardConfig
  | BatteriesCardConfig
  | LockCardConfig
  | CalendarCardConfig
  | TodoCardConfig
  | FanCardConfig
  | ClockCardConfig
  | ChipCardConfig
  | WelcomeCardConfig
  | CameraEventsCardConfig
  | CoverSectionsCardConfig
  | AlarmKeypadCardConfig;

/** Map of widget id → its config */
export type WidgetConfigs = Record<string, WidgetConfig>;
