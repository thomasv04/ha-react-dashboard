import { WIDGET_DISPOSITIONS } from '@/widgets';
import type { DashboardLayout, GridWidget } from '@/context/DashboardLayoutContext';
import type { WidgetConfig, WidgetConfigs } from '@/types/widget-configs';

/**
 * Les appareils d'une pièce, dans l'ordre de la maquette « Pièce — Salon » :
 * le lecteur en tête, le chauffage, les lumières, puis le reste. Tailles en
 * colonnes de la trame du téléphone (4 colonnes) : 2 = une demi-largeur.
 */
const DEVICES: { domain: string; type: GridWidget['type']; w: number; h: number; extra?: Record<string, unknown> }[] = [
  { domain: 'media_player', type: 'media_player', w: 4, h: 2 },
  { domain: 'climate', type: 'thermostat', w: 4, h: 3, extra: { minTemp: 10, maxTemp: 30 } },
  { domain: 'light', type: 'light', w: 2, h: 1 },
  { domain: 'cover', type: 'cover', w: 2, h: 3 },
  { domain: 'fan', type: 'fan', w: 2, h: 1 },
  { domain: 'lock', type: 'lock', w: 2, h: 1 },
  { domain: 'vacuum', type: 'vacuum', w: 4, h: 3 },
];

/** Ce qu'il faut d'une zone Home Assistant pour la mettre en page. */
export interface RoomArea {
  area_id: string;
  entities: { entity_id: string }[];
  /** Les appareils indisponibles (télé débranchée…) : rangés après les autres, pas en tête de pièce. */
  unavailable?: ReadonlySet<string>;
}

/**
 * La page d'une pièce, déduite de sa zone : un seul panneau, une tuile par
 * appareil pilotable. Pure : vérifiable sans Home Assistant.
 */
export function buildRoomLayout(area: RoomArea): { layout: DashboardLayout; widgetConfigs: WidgetConfigs } {
  const widgetConfigs: WidgetConfigs = {};
  const widgets: GridWidget[] = DEVICES.flatMap(({ domain, type, w, h, extra }) =>
    area.entities
      .filter(e => e.entity_id.startsWith(`${domain}.`))
      .map(e => {
        const id = `${type}-${e.entity_id}`;
        const disposition = WIDGET_DISPOSITIONS[type]?.[0];
        widgetConfigs[id] = { type, entityId: e.entity_id, ...extra } as WidgetConfig;
        return { id, type, w, h, ...(disposition && { disposition: disposition.id }) };
      })
  );
  // Tri stable : l'ordre de la maquette reste, les indisponibles passent juste derrière.
  const down = (w: GridWidget) => (area.unavailable?.has(String((widgetConfigs[w.id] as { entityId?: string }).entityId)) ? 1 : 0);
  widgets.sort((a, b) => down(a) - down(b));
  // Une seule card pour les caméras de la pièce : elle passe de l'une à l'autre.
  const cameras = area.entities.filter(e => e.entity_id.startsWith('camera.')).map(e => ({ entityId: e.entity_id }));
  if (cameras.length) {
    widgetConfigs.camera = { type: 'camera', cameras } as WidgetConfig;
    widgets.push({ id: 'camera', type: 'camera', w: 4, h: 3 });
  }
  return { layout: { panels: widgets.length ? [{ id: `room-${area.area_id}`, cols: 4, widgets }] : [] }, widgetConfigs };
}

/** Icônes de pièce courantes de Home Assistant (MDI, Font Awesome) sans homonyme dans Lucide. */
const ROOM_ICON_ALIASES: Record<string, string> = {
  'desk-lamp': 'LampDesk',
  food: 'Utensils',
  'silverware-fork-knife': 'UtensilsCrossed',
  'table-chair': 'UtensilsCrossed',
  'bunk-bed': 'BedDouble',
  'kitchen-set': 'CookingPot',
  stove: 'CookingPot',
  grass: 'Sprout',
  flower: 'Flower2',
  tree: 'TreeDeciduous',
  shower: 'ShowerHead',
  bathtub: 'Bath',
  garage: 'Warehouse',
  home: 'House',
  television: 'Tv',
  'washing-machine': 'WashingMachine',
};

/**
 * Le nom Lucide de l'icône d'une zone (`mdi:sofa` → `Sofa`). `undefined` sans
 * icône ; un nom inconnu de Lucide fait retomber l'appelant sur son repli.
 */
export function roomIconName(icon: string | null | undefined): string | undefined {
  const name = icon?.split(':')[1];
  if (!name) return undefined;
  return ROOM_ICON_ALIASES[name] ?? name.replace(/(^|-)(\w)/g, (_, _dash, c: string) => c.toUpperCase());
}
