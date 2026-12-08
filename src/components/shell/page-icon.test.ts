import { describe, expect, it } from 'vitest';
import type { Page } from '@/context/PageContext';
import { tabletPages } from './page-icon';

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
