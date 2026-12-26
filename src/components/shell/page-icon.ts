import { LayoutGrid, Map as MapIcon, Music, Settings, Video, type LucideIcon } from 'lucide-react';
import type { Page, PageType } from '@/context/PageContext';
import { resolveIcon } from '@/lib/lucide-icon-map';
import { readableInk } from '@/lib/accent';

const DEFAULT_ICONS: Record<PageType, LucideIcon> = {
  grid: LayoutGrid,
  media: Music,
  settings: Settings,
  floorplan: MapIcon,
  cameras: Video,
};

/** L'icône d'une page : la sienne, sinon celle de son type, sinon (type absent ou inconnu) celle d'une grille. Partagée par le rail et le lanceur. */
export const pageIcon = (page: Page): LucideIcon =>
  (page.icon ? resolveIcon(page.icon) : undefined) ?? DEFAULT_ICONS[page.type] ?? LayoutGrid;

/** Une page à tuiles : le plan et les caméras ont leur propre vue, et leur onglet au téléphone. */
export const isTilePage = (page: Page): boolean => page.type !== 'floorplan' && page.type !== 'cameras';

/** Les pages dans l'ordre choisi par l'utilisateur. */
export const sortPages = (pages: Page[]): Page[] => [...pages].sort((a, b) => a.order - b.order);

/** Les pages de la tablette, dans l'ordre : sans celles réservées au téléphone, sauf en édition. */
export const tabletPages = (pages: Page[], editing: boolean): Page[] => sortPages(pages).filter(p => editing || !p.phoneOnly);

/** Couleurs des pastilles de pages, reprises des apps du lanceur — la page `index` prend la sienne. */
const APP_COLORS = ['var(--ds-app-home)', 'var(--ds-app-music)', 'var(--ds-app-tv)', 'var(--ds-app-photo)', 'var(--ds-app-calendar)'];
export const pageColor = (index: number) => APP_COLORS[index % APP_COLORS.length];

/** Fond et encre d'une pastille d'onglet : la couleur choisie, sinon `fallback` sous une icône blanche. */
export const tabStyle = (color: string | undefined, fallback: string) => ({
  background: color || fallback,
  color: (color && readableInk(color)) || '#ffffff',
});
