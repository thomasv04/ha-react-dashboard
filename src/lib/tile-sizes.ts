import type { GridWidget } from '@/context/DashboardLayoutContext';
import { SIZE_PRESETS, getDisposition, getMinSize } from '@/widgets';

export interface TileSize {
  /** `custom` : une taille posée à la poignée, hors des tailles nommées. */
  name: 'compact' | 'normal' | 'large' | 'custom';
  w: number;
  h: number;
}

/**
 * Tailles proposées pour une tuile : celles de son manifeste que sa disposition supporte, précédées de la
 * sienne si elle n'y est pas. Sans préréglage : la plus petite possible, et celle d'origine.
 */
export function tileSizes({ type, disposition, w, h }: Pick<GridWidget, 'type' | 'disposition' | 'w' | 'h'>): TileSize[] {
  const min = getMinSize(type, disposition);
  const named: TileSize[] = SIZE_PRESETS[type]?.lg?.map(p => ({ w: p.w, h: p.h, name: p.name.toLowerCase() as TileSize['name'] })) ?? [
    { ...min, name: 'compact' },
    { ...(getDisposition(type, disposition)?.defaultSize.lg ?? min), name: 'normal' },
  ];
  const sizes = named.filter(s => s.w >= min.w && s.h >= min.h);
  return sizes.some(s => s.w === w && s.h === h) ? sizes : [{ name: 'custom', w, h }, ...sizes];
}
