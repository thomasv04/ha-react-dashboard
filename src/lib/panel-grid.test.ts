import { describe, it, expect } from 'vitest';
import {
  colsThatFit,
  colsWidth,
  fillCol,
  usedCols,
  panelsFromLegacy,
  panelStep,
  placePanel,
  toPanelLayout,
  weightForShare,
} from './panel-grid';

describe('trame', () => {
  it('largeur de n colonnes, et combien tiennent', () => {
    expect(colsWidth(1)).toBe(96);
    expect(colsWidth(3)).toBe(3 * 96 + 2 * 16);
    expect(colsThatFit(colsWidth(6))).toBe(6);
    expect(colsThatFit(colsWidth(6) - 1)).toBe(5);
    // Jamais zéro : une tuile s'affiche toujours.
    expect(colsThatFit(10)).toBe(1);
  });

  it('une page presque pleine remplit la largeur, une page peu remplie garde la trame', () => {
    const width = 1132;
    const col = fillCol(9, width);
    expect(9 * col + 8 * 16).toBeCloseTo(width, 0);
    expect(9 * col + 8 * 16).toBeLessThanOrEqual(width);
    expect(fillCol(3, width)).toBe(96);
    // Une colonne de trop : elles se resserrent, 80 px au moins, pour tenir ensemble.
    expect(fillCol(11, width)).toBeCloseTo(88.36);
    // Trop large pour l'écran, ou pas encore mesuré : la trame.
    expect(fillCol(13, width)).toBe(96);
    expect(fillCol(6, 0)).toBe(96);
  });

  it('ne compte que les colonnes occupées, tuiles rangées comme la grille', () => {
    const tile = (w: number, h: number) => ({ w, h });
    expect(usedCols([tile(3, 1), tile(3, 3), tile(3, 2), tile(6, 3)], 8)).toBe(6);
    expect(usedCols([tile(3, 1), tile(3, 3), tile(2, 2)], 8)).toBe(8);
    // Une petite tuile comble le trou d'une grande ; une tuile trop large est ramenée au panneau.
    expect(usedCols([tile(2, 2), tile(3, 1), tile(1, 1)], 4)).toBe(3);
    expect(usedCols([tile(12, 2)], 5)).toBe(5);
    expect(usedCols([], 6)).toBe(6);
  });
});

describe('conversion des dispositions d’avant la 4.0', () => {
  const legacy = {
    widgets: {
      lg: [
        { id: 'b', type: 'light', x: 6, y: 0, w: 6, h: 2 },
        { id: 'c', type: 'cover', x: 0, y: 2, w: 14, h: 2 },
        { id: 'a', type: 'sensor', x: 0, y: 0, w: 6, h: 2 },
      ],
      md: [],
      sm: [],
    },
    cols: { lg: 12, md: 8, sm: 4 },
  };

  it('un panneau, la grille lg dans l’ordre de lecture, sans coordonnées', () => {
    const [panel, ...rest] = panelsFromLegacy(legacy as never);
    expect(rest).toEqual([]);
    expect(panel.cols).toBe(12);
    expect(panel.widgets.map(w => w.id)).toEqual(['a', 'b', 'c']);
    expect(panel.widgets[0]).not.toHaveProperty('x');
    // Plus large que le panneau : ramenée à sa largeur.
    expect(panel.widgets[2].w).toBe(12);
  });

  it('une page vide ne donne aucun panneau', () => {
    expect(panelsFromLegacy({ widgets: { lg: [] } })).toEqual([]);
  });

  it('toPanelLayout laisse passer une disposition déjà en panneaux', () => {
    const layout = { panels: [{ id: 'p', cols: 6, widgets: [] }] };
    expect(toPanelLayout(layout)).toBe(layout);
    expect(toPanelLayout(legacy).panels[0].widgets).toHaveLength(3);
    expect(toPanelLayout(undefined)).toEqual({ panels: [] });
  });
});

describe('placePanel', () => {
  const panel = (id: string, below?: boolean) => ({ id, cols: 4, widgets: [], ...(below ? { below } : {}) });
  /** « A B/C D » : deux colonnes — A au-dessus de B, C au-dessus de D. */
  const shape = (l: { panels: { id: string; below?: boolean }[] }) =>
    l.panels.reduce((s, p) => s + (p.below ? '/' : s ? ' ' : '') + p.id, '');

  it('à gauche ou à droite : une colonne à lui', () => {
    const l = { panels: [panel('A'), panel('B', true), panel('C')] };
    expect(shape(placePanel(l, 'C', 'A', 'left'))).toBe('C A/B');
    expect(shape(placePanel(l, 'A', 'C', 'right'))).toBe('B C A');
  });

  it('au-dessus ou en dessous : dans la colonne visée', () => {
    const l = { panels: [panel('A'), panel('B'), panel('C')] };
    expect(shape(placePanel(l, 'C', 'A', 'below'))).toBe('A/C B');
    expect(shape(placePanel(l, 'C', 'A', 'above'))).toBe('C/A B');
    expect(shape(placePanel(l, 'A', 'C', 'above'))).toBe('B A/C');
  });

  it('retirer une tête de colonne passe la main à son suivant', () => {
    const l = { panels: [panel('A'), panel('B', true), panel('C')] };
    // A part à droite de C : B devient la tête de sa colonne.
    expect(shape(placePanel(l, 'A', 'C', 'right'))).toBe('B C A');
    // B (sous A) rejoint C : A reste seul.
    expect(shape(placePanel(l, 'B', 'C', 'below'))).toBe('A C/B');
  });

  it("le premier panneau n'est jamais « sous » un autre, et un id inconnu ne change rien", () => {
    const l = { panels: [panel('A'), panel('B')] };
    expect(placePanel(l, 'B', 'A', 'above').panels[0].below).toBeUndefined();
    expect(placePanel(l, 'X', 'A', 'left')).toBe(l);
    expect(placePanel(l, 'A', 'A', 'left')).toBe(l);
  });
});

describe('weightForShare', () => {
  // Part obtenue pour un poids `w` face à des voisins de poids `others`.
  const shareOf = (w: number, others: number) => Math.round((w / (w + others)) * 100);

  it.each([
    [50, 1],
    [67, 1],
    [67, 3],
    [25, 2],
    [10, 5],
    [90, 4],
  ])('une part de %i %% face à un poids de %i donne exactement cette part', (share, others) => {
    expect(shareOf(weightForShare(share, others), others)).toBe(share);
  });

  it('borne la part à 10–90 %', () => {
    expect(weightForShare(0, 2)).toBe(weightForShare(10, 2));
    expect(weightForShare(100, 2)).toBe(weightForShare(90, 2));
  });
});

describe('déplacer un panneau au clavier', () => {
  const p = (id: string, below?: boolean) => ({ id, cols: 4, widgets: [], ...(below && { below }) });
  // Deux colonnes : a seul, puis b au-dessus de c.
  const layout = { panels: [p('a'), p('b'), p('c', true)] };

  it.each([
    ['a', 'ArrowRight', { panelId: 'b', zone: 'right' }],
    ['a', 'ArrowLeft', undefined],
    ['a', 'ArrowDown', { panelId: 'c', zone: 'below' }],
    ['a', 'ArrowUp', { panelId: 'b', zone: 'above' }],
    ['b', 'ArrowDown', { panelId: 'c', zone: 'below' }],
    ['b', 'ArrowUp', undefined],
    ['c', 'ArrowLeft', { panelId: 'b', zone: 'left' }],
  ])('%s, %s', (id, key, expected) => {
    expect(panelStep(layout, id, key, false)).toEqual(expected);
  });

  it('empilés : haut et bas seulement', () => {
    expect(panelStep(layout, 'b', 'ArrowUp', true)).toEqual({ panelId: 'a', zone: 'above' });
    expect(panelStep(layout, 'b', 'ArrowLeft', true)).toBeUndefined();
  });
});
