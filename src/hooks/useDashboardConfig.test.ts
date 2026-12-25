import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { resetConfigLoadState, sanitizeConfig, useDashboardConfig, wallPanelWidgetConfigsOf } from './useDashboardConfig';
import { DEFAULT_WALLPANEL_CONFIG } from '@/types/wallpanel';
import type { DashboardConfigV2 } from '@/context/DashboardLayoutContext';

// ── Mocks ───────────────────────────────────────────────────────────────────────

const mockAddToast = vi.fn();

vi.mock('@/context/ToastContext', () => ({
  useToast: () => ({ addToast: mockAddToast }),
}));

vi.mock('@/lib/api-base', () => ({
  apiUrl: (path: string) => path,
  // Hors mode carte, `apiFetch` n'ajoute rien : les assertions portent
  // toujours sur `global.fetch`.
  apiFetch: (path: string, init?: RequestInit) => fetch(path, init),
}));

beforeEach(() => {
  vi.restoreAllMocks();
  mockAddToast.mockClear();
  resetConfigLoadState();
  // Le hook démarre désormais depuis un cache local : sans nettoyage, un test
  // hériterait de la config écrite par le précédent.
  localStorage.clear();
});

// ── Helpers ─────────────────────────────────────────────────────────────────────

function mockFetch(response: unknown, ok = true, revision = '0') {
  global.fetch = vi.fn().mockResolvedValue({
    ok,
    status: ok ? 200 : 500,
    headers: new Headers({ 'X-Config-Revision': revision }),
    json: () => Promise.resolve(response),
  }) as Mock;
}

function mockFetchReject(error: Error) {
  global.fetch = vi.fn().mockRejectedValue(error) as Mock;
}

// ── Tests ───────────────────────────────────────────────────────────────────────

describe('useDashboardConfig', () => {
  it('loads config from /api/config on mount', async () => {
    const v2Config = {
      version: 2,
      pages: [{ id: 'home', label: 'Home', icon: 'LayoutGrid', type: 'grid', order: 0 }],
      layouts: { home: { panels: [{ id: 'p', title: 'Favoris', cols: 6, widgets: [{ id: 'w', type: 'light', w: 2, h: 2 }] }] } },
      widgetConfigs: { home: {} },
    };
    mockFetch(v2Config);

    const { result } = renderHook(() => useDashboardConfig());

    expect(result.current.isLoading).toBe(true);

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // Le second argument porte le `signal` du délai maximal.
    expect(global.fetch).toHaveBeenCalledWith('/api/config', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(result.current.pages).toEqual(v2Config.pages);
    expect(result.current.allLayouts).toEqual(v2Config.layouts);
    expect(result.current.allWidgetConfigs).toEqual(v2Config.widgetConfigs);
  });

  it('migrates a v1 config to v2', async () => {
    // v1 config has layout at root level with a widgets key
    const v1Config = {
      widgets: { lg: [{ id: 'w1', type: 'light' }], md: [], sm: [] },
    };
    mockFetch(v1Config);

    const { result } = renderHook(() => useDashboardConfig());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // After migration the v1 layout ends up under "home" page. Les coordonnées
    // absentes du format v1 sont complétées plutôt que de faire disparaître la
    // carte (cf. `sanitizeWidget`).
    expect(result.current.allLayouts.home.panels[0].widgets).toEqual([{ id: 'w1', type: 'light', w: 2, h: 2 }]);
  });

  it('handles "no config" (message response) by using defaults', async () => {
    mockFetch({ message: 'No config found' });

    const { result } = renderHook(() => useDashboardConfig());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // Should keep defaults — at least one page called "home"
    expect(result.current.pages.length).toBeGreaterThanOrEqual(1);
    expect(result.current.pages[0].id).toBe('home');
    expect(result.current.error).toBeNull();
  });

  const NEW_CONFIG = {
    version: 2 as const,
    pages: [{ id: 'custom', label: 'Custom', icon: 'Star', type: 'grid' as const, order: 0 }],
    layouts: { custom: { panels: [] } },
    widgetConfigs: { custom: {} },
  };

  it('saveConfig() sends a POST and updates local state', async () => {
    mockFetch({ message: 'No config found' }); // initial load

    const { result } = renderHook(() => useDashboardConfig());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // Now mock the POST response
    (global.fetch as Mock).mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ 'X-Config-Revision': '1' }),
      json: () => Promise.resolve({}),
    });

    await act(async () => {
      await result.current.saveConfig(NEW_CONFIG);
    });

    // PUT, pas POST : c'est le verbe qu'utilise le hook (et qu'expose l'API).
    expect(global.fetch).toHaveBeenLastCalledWith('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Expected-Revision': '0' },
      body: JSON.stringify(NEW_CONFIG),
    });
    expect(result.current.pages).toEqual(NEW_CONFIG.pages);
    expect(result.current.allLayouts).toEqual(NEW_CONFIG.layouts);
  });

  it('renvoie la révision reçue du serveur à la sauvegarde suivante', async () => {
    mockFetch({ message: 'No config found' }, true, '7');

    const { result } = renderHook(() => useDashboardConfig({ feedsDashboard: true }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    (global.fetch as Mock).mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ 'X-Config-Revision': '8' }),
      json: () => Promise.resolve({}),
    });
    await act(async () => {
      await result.current.saveConfig(NEW_CONFIG);
    });
    expect((global.fetch as Mock).mock.lastCall?.[1].headers['X-Expected-Revision']).toBe('7');

    // La révision renvoyée par le serveur remplace celle du chargement : sans
    // ça, la deuxième sauvegarde d'affilée se ferait refuser par sa propre
    // écriture précédente.
    (global.fetch as Mock).mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ 'X-Config-Revision': '9' }),
      json: () => Promise.resolve({}),
    });
    await act(async () => {
      await result.current.saveConfig(NEW_CONFIG);
    });
    expect((global.fetch as Mock).mock.lastCall?.[1].headers['X-Expected-Revision']).toBe('8');
  });

  it("une instance montée plus tard ne rajeunit pas la révision : l'écran montre encore l'ancienne config", async () => {
    mockFetch({ message: 'No config found' }, true, '5');
    const dashboard = renderHook(() => useDashboardConfig({ feedsDashboard: true }));
    await waitFor(() => expect(dashboard.result.current.isLoading).toBe(false));

    // Un autre appareil enregistre la révision 6, puis on ouvre les Paramètres ici.
    mockFetch({ message: 'No config found' }, true, '6');
    const settings = renderHook(() => useDashboardConfig());
    await waitFor(() => expect(settings.result.current.status).not.toBe('loading'));

    await act(async () => {
      await settings.result.current.saveConfig(NEW_CONFIG);
    });
    // Avec 6, le serveur aurait accepté l'ancienne disposition par-dessus la nouvelle.
    expect((global.fetch as Mock).mock.lastCall?.[1].headers['X-Expected-Revision']).toBe('5');
  });

  it("après un import, l'écran encore sur l'ancien tableau garde l'ancienne révision", async () => {
    mockFetch({ version: 2, pages: [{ id: 'ancien' }], layouts: {}, widgetConfigs: {} }, true, '5');
    const dashboard = renderHook(() => useDashboardConfig({ feedsDashboard: true }));
    await waitFor(() => expect(dashboard.result.current.pages[0].id).toBe('ancien'));
    const settings = renderHook(() => useDashboardConfig());
    await act(async () => {});

    mockFetch({}, true, '6');
    const imported = { version: 2, pages: [{ id: 'importe' }], layouts: {}, widgetConfigs: {} } as unknown as DashboardConfigV2;
    await act(async () => void (await settings.result.current.saveConfig(imported, { reloads: true })));
    await act(async () => void (await dashboard.result.current.savePart({ customPanels: [] })));

    // Révision 5 face à 6 : le serveur refuse, l'import reste.
    expect((global.fetch as Mock).mock.lastCall?.[1].headers['X-Expected-Revision']).toBe('5');
  });

  it('prévient sans rien écraser quand un autre appareil a enregistré (409)', async () => {
    mockFetch({ message: 'No config found' });

    const { result } = renderHook(() => useDashboardConfig());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const pagesBefore = result.current.pages;

    (global.fetch as Mock).mockResolvedValueOnce({
      ok: false,
      status: 409,
      headers: new Headers(),
      json: () => Promise.resolve({ error: 'Conflict', current_revision: 3 }),
    });

    await act(async () => {
      await result.current.saveConfig(NEW_CONFIG);
    });

    expect(mockAddToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'dashboard.conflictTitle' }));
    // L'état local ne bouge pas : il refléterait sinon une config que le
    // serveur a refusée.
    expect(result.current.pages).toEqual(pagesBefore);
  });

  it('prévient et renvoie false quand le serveur refuse la sauvegarde (500)', async () => {
    mockFetch({ message: 'No config found' });

    const { result } = renderHook(() => useDashboardConfig());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const pagesBefore = result.current.pages;

    (global.fetch as Mock).mockResolvedValueOnce({
      ok: false,
      status: 500,
      headers: new Headers(),
      json: () => Promise.resolve({ error: 'Internal Server Error' }),
    });

    let saved: boolean | undefined;
    await act(async () => {
      saved = await result.current.saveConfig(NEW_CONFIG);
    });

    // Un refus silencieux laissait croire la config enregistrée : elle
    // disparaissait au rechargement.
    expect(saved).toBe(false);
    expect(mockAddToast).toHaveBeenCalledWith(expect.objectContaining({ description: 'dashboard.saveFailed' }));
    expect(result.current.pages).toEqual(pagesBefore);
  });

  it('savePart() garde les pages du serveur : le brouillon affiché ne part pas', async () => {
    const onServer = { ...NEW_CONFIG, customPanels: [{ id: 'p1', name: 'Volets', blocks: [] }] };
    mockFetch(onServer, true, '3');
    renderHook(() => useDashboardConfig({ feedsDashboard: true }));
    const editor = renderHook(() => useDashboardConfig());
    await waitFor(() => expect(editor.result.current.status).toBe('ready'));

    await act(async () => {
      await editor.result.current.savePart({ dock: { panels: ['p1'], labels: true } });
    });
    const sent = JSON.parse((global.fetch as Mock).mock.lastCall?.[1].body);
    expect(sent).toEqual({ ...onServer, dock: { panels: ['p1'], labels: true } });
  });

  it("une erreur du serveur n'est pas lue comme une configuration vide", async () => {
    localStorage.setItem('ha-dashboard-config-cache', JSON.stringify(NEW_CONFIG));
    mockFetch({ error: 'Internal Server Error' }, false);
    const { result } = renderHook(() => useDashboardConfig());
    await waitFor(() => expect(result.current.error).not.toBeNull());

    expect(result.current.status).toBe('cached');
    expect(result.current.pages).toEqual(NEW_CONFIG.pages);
    expect(JSON.parse(localStorage.getItem('ha-dashboard-config-cache')!)).toEqual(NEW_CONFIG);
  });

  it('écarte les widgets illisibles au lieu de laisser planter le rendu', async () => {
    mockFetch({
      version: 2,
      pages: [{ id: 'home', label: 'Home', icon: 'LayoutGrid', type: 'grid', order: 0 }],
      layouts: {
        home: {
          widgets: {
            lg: [
              { id: 'ok', type: 'light', x: 0, y: 0, w: 2, h: 2 },
              { id: 'sans-type', x: 0, y: 2, w: 2, h: 2 }, // écarté : rien à rendre
              // Gardé : un type que ce bundle ne connaît pas peut venir d'une version
              // plus récente ; l'écarter l'effacerait au prochain enregistrement.
              { id: 'pieces-v1', type: 'rooms', x: 0, y: 4, w: 4, h: 4 },
              { id: 'position-cassée', type: 'light', x: null, y: 'trois' }, // réparé
              null,
            ],
            md: [],
            sm: [],
          },
        },
      },
      widgetConfigs: { home: {} },
    });

    const { result } = renderHook(() => useDashboardConfig());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // La carte sans type disparaît, celle dont la position est cassée survit
    // avec des coordonnées de repli — supprimer le travail de l'utilisateur
    // pour un `x` corrompu serait pire que le défaut lui-même.
    expect(result.current.allLayouts.home.panels[0].widgets.map(w => w.id)).toEqual(['ok', 'position-cassée', 'pieces-v1']);
    expect(result.current.allLayouts.home.panels[0].widgets[1]).toMatchObject({ w: 2, h: 2 });
    expect(mockAddToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'dashboard.repairedTitle' }));
  });

  it("retombe sur une page par défaut si aucune page n'est exploitable", async () => {
    // Un dashboard vierge laisse au moins l'accès aux réglages — un écran
    // blanc, non.
    mockFetch({ version: 2, pages: [null, { pasDId: true }], layouts: {}, widgetConfigs: {} });

    const { result } = renderHook(() => useDashboardConfig());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.pages.length).toBeGreaterThanOrEqual(1);
    expect(result.current.pages[0].id).toBe('home');
  });

  it('handles network errors and shows a toast', async () => {
    mockFetchReject(new Error('Network error'));

    const { result } = renderHook(() => useDashboardConfig());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.error?.message).toBe('Network error');
    expect(mockAddToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'dashboard.offlineTitle' }));
  });

  it('plusieurs instances partagent une seule requête et une seule alerte', async () => {
    mockFetchReject(new Error('Network error'));

    const { result } = renderHook(() => [useDashboardConfig(), useDashboardConfig(), useDashboardConfig()]);
    await waitFor(() => expect(result.current.every(c => !c.isLoading)).toBe(true));

    // Le dashboard, la barre d'édition et la veille montent tous le hook : sans
    // partage, chacun faisait son GET et affichait son propre « Hors ligne ».
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(mockAddToast.mock.calls.filter(([toast]) => toast.title === 'dashboard.offlineTitle')).toHaveLength(1);
  });

  // ── Non-régression : « des fois ça reste bloqué » ─────────────────────────
  // Le symptôme d'origine était un `fetch` sans délai maximal : sur une
  // connexion qui pend, la promesse ne se résolvait jamais et l'écran de
  // chargement restait à l'écran indéfiniment.

  it('ne reste jamais bloqué quand le serveur ne répond pas', async () => {
    // Une requête qui ne se résout jamais — le cas exact du wifi faible.
    global.fetch = vi.fn().mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        })
    ) as Mock;

    const { result } = renderHook(() => useDashboardConfig());
    expect(result.current.isLoading).toBe(true);

    // Le délai maximal du hook (8 s) doit finir par débloquer l'affichage.
    await waitFor(() => expect(result.current.isLoading).toBe(false), { timeout: 12_000 });
    expect(result.current.status).toBe('defaults');
  }, 15_000);

  it('affiche immédiatement depuis le cache local, sans attendre le réseau', async () => {
    const cachedConfig = {
      version: 2,
      pages: [{ id: 'home', label: 'Depuis le cache', icon: 'LayoutGrid', type: 'grid', order: 0 }],
      layouts: { home: { panels: [] } },
      widgetConfigs: { home: {} },
    };
    localStorage.setItem('ha-dashboard-config-cache', JSON.stringify(cachedConfig));
    // Réseau muet : le rendu ne doit rien lui devoir.
    global.fetch = vi.fn().mockImplementation(() => new Promise(() => {})) as Mock;

    const { result } = renderHook(() => useDashboardConfig());

    // Dès le premier rendu, sans `waitFor` : rien n'est attendu.
    expect(result.current.isLoading).toBe(false);
    expect(result.current.status).toBe('cached');
    expect(result.current.pages[0].label).toBe('Depuis le cache');
  });
});

// ── Configs des widgets de l'écran de veille ────────────────────────────────

const cfg = (entityId: string) => ({ type: 'weather', entityId }) as never;

const base = (over: Partial<DashboardConfigV2>): DashboardConfigV2 =>
  ({ version: 2, pages: [], layouts: {}, widgetConfigs: {}, ...over }) as DashboardConfigV2;

const wallPanelWith = (widgetIds: string[], widgetConfigs = {}) => ({
  config: {} as never,
  layout: {
    widgets: { lg: widgetIds.map(id => ({ id, type: 'weather', x: 0, y: 0, w: 2, h: 2 })), md: [], sm: [] },
    cols: { lg: 12, md: 8, sm: 4 },
  } as never,
  widgetConfigs,
});

describe('sanitizeConfig', () => {
  const repair = (part: object) =>
    sanitizeConfig({
      version: 2,
      pages: [{ id: 'home', label: 'Accueil', type: 'grid', order: 0 }],
      layouts: {},
      widgetConfigs: {},
      ...part,
    } as never).config;

  it.each([{}, { labels: { a: 'b' } }, { panels: 'x' }])('rend au menu de gauche une liste : %o', dock => {
    expect(repair({ dock }).dock?.panels).toEqual([]);
  });

  it.each([{ config: {} }, {}, { config: { image_urls: 'x', style: null } }])('complète l’écran de veille : %o', wallPanel => {
    const { config, layout } = repair({ wallPanel }).wallPanel!;
    expect(config).toEqual({ ...DEFAULT_WALLPANEL_CONFIG, widgetExtent: undefined });
    expect(layout).toEqual({ panels: [] });
  });

  it('garde les réglages présents, et n’invente ni menu ni écran de veille', () => {
    const wallPanel = {
      config: { enabled: true, idle_time: 7, image_urls: ['a.jpg'], style: { backgroundBlur: 3 }, widgetAnchor: 'left' },
    };
    expect(repair({ wallPanel }).wallPanel!.config).toMatchObject(wallPanel.config);
    expect(repair({ dock: { panels: ['volets'], labels: true } }).dock).toEqual({ panels: ['volets'], labels: true });
    expect(repair({})).toMatchObject({ dock: undefined, wallPanel: undefined, customPanels: undefined });
  });

  it('montre sans icône ni pastilles la page dont elles sont illisibles, et écarte la modale sans contenu', () => {
    const config = repair({
      pages: [{ id: 'home', label: 'Accueil', type: 'grid', order: 0, icon: [], badges: [{}, 'light.salon'] }],
      customPanels: [null, { id: 'vide' }, { id: 'volets', name: 'Volets', icon: {}, blocks: [] }],
    });
    expect(config.pages[0]).toEqual({ id: 'home', label: 'Accueil', type: 'grid', order: 0, badges: ['light.salon'] });
    expect(config.customPanels).toEqual([{ id: 'volets', name: 'Volets', blocks: [] }]);
  });

  it('retire d’un panneau, d’une modale et de l’écran de veille les champs du mauvais type, et garde les autres', () => {
    const widgets = [{ id: 'a', type: 'light', w: 2, h: 2 }];
    const button = { id: 'b', label: 'Tout éteindre' };
    const config = repair({
      layouts: { home: { panels: [{ id: 'p', title: {}, cols: 6, below: true, weight: 'x', widgets }] } },
      widgetConfigs: { home: { a: null, b: { type: 'light' } }, garage: null },
      customPanels: [
        { id: 'v', name: 'V', columns: {}, blocks: [null, { id: 'h', title: {} }], headerButtons: [null, { ...button, icon: {} }] },
      ],
      wallPanel: {
        config: { idle_time: '5 min', image_duration: 12, gestures: { enabled: false, hints: 'x' } },
        widgetConfigs: { c: null },
      },
    });
    expect(config.layouts.home.panels).toEqual([{ id: 'p', cols: 6, below: true, widgets }]);
    expect(config.widgetConfigs).toEqual({ home: { b: { type: 'light' } }, garage: {} });
    expect(config.customPanels).toEqual([{ id: 'v', name: 'V', blocks: [{ id: 'h' }], headerButtons: [button] }]);
    expect(config.wallPanel).toMatchObject({
      config: { idle_time: DEFAULT_WALLPANEL_CONFIG.idle_time, image_duration: 12, gestures: { enabled: false } },
      widgetConfigs: {},
    });
  });
});

describe('wallPanelWidgetConfigsOf', () => {
  it("reprend les configs des pages quand l'écran de veille n'en a pas", () => {
    // Le cas d'un dashboard enregistré avant que la veille ait ses propres
    // configs : elles ont atterri sur la page affichée à ce moment-là.
    const v2 = base({
      widgetConfigs: { home: { 'w-1': cfg('weather.home') }, salon: { 'w-2': cfg('light.salon') } },
      wallPanel: wallPanelWith(['w-1']),
    });

    expect(wallPanelWidgetConfigsOf(v2)).toEqual({ 'w-1': cfg('weather.home') });
  });

  it('garde les configs déjà propres à la veille', () => {
    const v2 = base({
      widgetConfigs: { home: { 'w-1': cfg('weather.autre') } },
      wallPanel: wallPanelWith(['w-1'], { 'w-1': cfg('weather.veille') }),
    });

    expect(wallPanelWidgetConfigsOf(v2)).toEqual({ 'w-1': cfg('weather.veille') });
  });

  it('renvoie un objet vide sans écran de veille', () => {
    expect(wallPanelWidgetConfigsOf(base({}))).toEqual({});
  });
});
