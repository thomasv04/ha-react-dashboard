import { describe, expect, it } from 'vitest';
import type { Page } from '@/context/PageContext';
import { LayoutGrid } from 'lucide-react';
import { isTilePage, pageIcon, tabletPages } from './page-icon';

const pages = [
  { id: 'volets', label: 'Volets', type: 'grid', order: 2, phoneOnly: true },
  { id: 'home', label: 'Accueil', type: 'grid', order: 0 },
  { id: 'salon', label: 'Salon', type: 'grid', order: 1 },
] as Page[];

describe('tabletPages', () => {
  it('cache les pages du téléphone, dans l’ordre', () => {
    expect(tabletPages(pages, false).map(p => p.id)).toEqual(['home', 'salon']);
  });

  it('les montre en édition, pour les régler', () => {
    expect(tabletPages(pages, true).map(p => p.id)).toEqual(['home', 'salon', 'volets']);
  });
});

describe('pageIcon', () => {
  // Sans icône, React plantait hors de toute barrière : écran noir à chaque chargement.
  it.each([undefined, 'inconnu'])('donne l’icône d’une grille à une page de type %s', type => {
    expect(pageIcon({ id: 'jardin', label: 'Jardin', order: 0, type } as unknown as Page)).toBe(LayoutGrid);
  });
});

describe('isTilePage', () => {
  it('ni le plan ni les caméras, qui ont leur propre vue', () => {
    const types = ['grid', 'floorplan', 'cameras', undefined];
    expect(types.map(type => isTilePage({ id: 'p', label: 'P', order: 0, type } as Page))).toEqual([true, false, false, true]);
  });
});
