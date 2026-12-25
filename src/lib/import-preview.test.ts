import { describe, expect, it } from 'vitest';
import type { ConfigSnapshot } from './config-string';
import { isUsableSnapshot, previewImport } from './import-preview';

const page = (id: string, label: string, order = 0) => ({ id, label, type: 'grid' as const, order });
const tile = (id: string) => ({ id, type: 'light' as const, w: 2, h: 2 });
const panel = (...widgets: ReturnType<typeof tile>[]) => ({ panels: [{ id: 'p', cols: 6, widgets }] });

const base = (): ConfigSnapshot => ({
  v: 1,
  theme: {
    themeId: 'dark',
    perfSettings: { reduceAnimations: false, disableShadows: false, disableModalAnimation: false, lowQualityCamera: false },
    autoTheme: { enabled: false, lightTheme: 'light', darkTheme: 'dark' },
  },
  dashboard: {
    version: 2,
    pages: [page('home', 'Accueil'), page('garage', 'Garage', 1)],
    layouts: { home: panel(tile('a'), tile('b')), garage: panel(tile('c')) },
    widgetConfigs: { home: { a: { type: 'light', entityId: 'light.salon' } }, garage: {} },
  },
});
const NOTHING = {
  pages: { added: [], replaced: [], removed: [], reordered: [] },
  cards: { added: 0, replaced: 0, removed: 0 },
  settings: [],
  dropped: 0,
};

describe('previewImport', () => {
  it('ne trouve rien à changer dans la même configuration', () => {
    expect(previewImport(base(), base())).toEqual(NOTHING);
  });

  it('nomme les pages ajoutées, remplacées, supprimées, et compte les cartes', () => {
    const next = base();
    next.dashboard.pages = [page('home', 'Accueil'), page('jardin', 'Jardin', 1)];
    next.dashboard.layouts = { home: panel(tile('a'), tile('d')), jardin: panel(tile('e'), tile('f')) };
    next.dashboard.widgetConfigs = { home: { a: { type: 'light', entityId: 'light.cuisine' } }, jardin: {} };

    expect(previewImport(base(), next)).toEqual({
      ...NOTHING,
      pages: { added: ['Jardin'], replaced: ['Accueil'], removed: ['Garage'], reordered: [] },
      // Ajoutées : d, e, f. Modifiée : a (autre lampe). Supprimées : b, et c avec sa page.
      cards: { added: 3, replaced: 1, removed: 2 },
    });
  });

  it('signale des pages seulement déplacées', () => {
    const next = base();
    next.dashboard.pages = [page('home', 'Accueil', 1), page('garage', 'Garage')];

    expect(previewImport(base(), next)).toEqual({ ...NOTHING, pages: { ...NOTHING.pages, reordered: ['Garage', 'Accueil'] } });
  });

  it('ne parle pas de déplacement quand une page s’ajoute devant les autres', () => {
    const next = base();
    next.dashboard.pages = [page('jardin', 'Jardin'), page('home', 'Accueil', 1), page('garage', 'Garage', 2)];
    next.dashboard.layouts.jardin = panel();

    expect(previewImport(base(), next).pages).toEqual({ ...NOTHING.pages, added: ['Jardin'] });
  });

  it('nomme les réglages modifiés, défauts compris', () => {
    const next = base();
    next.theme.themeId = 'light';
    next.theme.perfSettings = {} as ConfigSnapshot['theme']['perfSettings'];
    next.theme.autoTheme = { ...next.theme.autoTheme, enabled: true };
    next.dashboard.dock = { panels: ['volets'], labels: true };
    next.dashboard.customPanels = [{ id: 'volets', name: 'Volets', blocks: [] }];
    next.dashboard.wallPanel = { config: { idle_time: 7 }, layout: { panels: [] }, widgetConfigs: {} } as never;

    expect(previewImport(base(), next).settings).toEqual(['theme', 'autoTheme', 'wallPanel', 'customPanels', 'dock']);
  });

  it('compte les cartes illisibles, et lit les dispositions d’avant la 4.0', () => {
    const next = base();
    next.dashboard.layouts.home = { widgets: { lg: [{ ...tile('a'), x: 0, y: 0 }, { type: 'sans id' }] } } as never;

    const preview = previewImport(base(), next);
    expect(preview.dropped).toBe(1);
    expect(preview.cards.removed).toBe(1);
  });
});

describe('isUsableSnapshot', () => {
  it('accepte une configuration exportée d’ici', () => {
    expect(isUsableSnapshot(base())).toBe(true);
  });

  it('accepte des dispositions d’avant la 4.0, un menu et un écran de veille complets', () => {
    const snapshot = base();
    Object.assign(snapshot.dashboard, {
      layouts: { home: { widgets: { lg: [] } } },
      dock: { panels: [], labels: true },
      wallPanel: { config: { image_urls: [], style: {} }, layout: { panels: [] }, widgetConfigs: {} },
    });
    expect(isUsableSnapshot(snapshot)).toBe(true);
  });

  it.each([
    ['sans page', { pages: [] }],
    ['pages sans identifiant', { pages: [{}, null] }],
    ['sans disposition', { layouts: undefined }],
    ['disposition illisible', { layouts: { home: null } }],
    ['sans réglages de cartes', { widgetConfigs: undefined }],
    ['version inconnue', { version: 3 }],
    ['modale sans contenu', { customPanels: [{ id: 'x' }] }],
    ['disposition sans panneaux', { layouts: { home: {} } }],
    ['panneaux illisibles', { layouts: { home: { panels: 'x' } } }],
    ['écran de veille sans réglages', { wallPanel: {} }],
    ['écran de veille aux réglages vides', { wallPanel: { config: {} } }],
    [
      'écran de veille sans photos ni style',
      { wallPanel: { config: { enabled: true, idleTimeout: 60 }, layout: { panels: [] }, widgetConfigs: {} } },
    ],
    ['titre de panneau qui n’est pas un texte', { layouts: { home: { panels: [{ id: 'p', title: {}, cols: 6, widgets: [] }] } } }],
    ['nom de page qui n’est pas un texte', { pages: [page('home', {} as string)] }],
    ['réglages de carte illisibles', { widgetConfigs: { home: { a: null } } }],
    ['bouton de modale illisible', { customPanels: [{ id: 'x', blocks: [], headerButtons: [{ label: {} }] }] }],
    ['délai de veille qui n’est pas un nombre', { wallPanel: { config: { idle_time: '5 min', image_urls: [], style: {} } } }],
    ['menu de gauche vide', { dock: {} }],
    ['menu de gauche sans liste', { dock: { labels: { a: 'b' } } }],
  ])('refuse un tableau incomplet : %s', (_name, part) => {
    const snapshot = base();
    Object.assign(snapshot.dashboard, part);
    expect(isUsableSnapshot(snapshot)).toBe(false);
  });

  it('accepte un champ facultatif à null, et un champ venu d’une version plus récente', () => {
    const snapshot = base();
    Object.assign(snapshot.dashboard.layouts.home.panels[0], { title: null, futur: {} });
    expect(isUsableSnapshot(snapshot)).toBe(true);
  });

  it('refuse un thème incomplet, ou aux champs du mauvais type', () => {
    const { theme } = base();
    expect(isUsableSnapshot({ ...base(), theme: { ...theme, autoTheme: { ...theme.autoTheme, lightTheme: {} } } as never })).toBe(false);
    expect(isUsableSnapshot({ ...base(), theme: { themeId: 'dark' } as never })).toBe(false);
  });
});
