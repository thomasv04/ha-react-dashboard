import { useState, useEffect, useCallback } from 'react';
import { type DashboardConfigV2, type DashboardLayout, type GridWidget } from '@/context/DashboardLayoutContext';
import type { WidgetConfigs } from '@/types/widget-configs';
import { DEFAULT_WIDGET_CONFIGS } from '@/widgets';
import { DEFAULT_PAGES, type Page } from '@/context/PageContext';
import { DEFAULT_WALLPANEL_CONFIG, type WallPanelConfig } from '@/types/wallpanel';
import type { CustomPanel, DockConfig } from '@/types/custom-panel';
import { useToast } from '@/context/ToastContext';
import { useI18n } from '@/i18n';
import { apiFetch } from '@/lib/api-base';
import { EMPTY_LAYOUT, layoutWidgets, toPanelLayout } from '@/lib/panel-grid';
import { withDemoFloorplan } from '@/mocks/demoFloorplan';
import { markStartup, markStartupCached } from '@/lib/startup-timing';
import { isObject } from '@/lib/utils';
import {
  BLOCK_SHAPE,
  CUSTOM_PANEL_SHAPE,
  GESTURES_SHAPE,
  PAGE_SHAPE,
  PANEL_SHAPE,
  STYLE_SHAPE,
  WALLPANEL_SHAPE,
  withoutMistyped,
} from '@/lib/config-shape';

/** Au-delà, on considère le serveur injoignable et on rend depuis le cache. */
const FETCH_TIMEOUT_MS = 8_000;
/** Réessais en arrière-plan, sans jamais bloquer l'affichage. */
const RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000];
const CACHE_KEY = 'ha-dashboard-config-cache';

/**
 * Revision du document servi, partagee par tous les appelants du hook.
 *
 * Elle decrit le fichier cote serveur, pas un composant : gardee par instance,
 * le deuxieme enregistreur (barre d'edition, ecran de veille…) partait avec une
 * revision perimee des que l'autre avait ecrit, et se voyait refuser sa
 * sauvegarde avec un message de conflit qui n'en etait pas un.
 */
let serverRevision = 0;

/**
 * La configuration que décrit `serverRevision` : la dernière chargée par le dashboard ou enregistrée d'ici.
 * `null` tant que le serveur n'a rien rendu.
 */
let served: DashboardConfigV2 | null = null;

/**
 * Chargement en cours, partagé par tous les appelants du hook.
 *
 * Le hook est monté par le dashboard, la barre d'édition, la veille, les
 * réglages… : chacun refaisait sa propre requête — six GET identiques au
 * démarrage — et, serveur injoignable, sa propre alerte. Les appels qui se
 * chevauchent rejoignent la même requête.
 */
let inflight: Promise<{ data: unknown; revision: number }> | null = null;

function fetchConfig(): Promise<{ data: unknown; revision: number }> {
  inflight ??= (async () => {
    // `AbortController` plutôt qu'un `fetch` nu : sans délai maximal, une
    // connexion qui pend (wifi faible, serveur qui ne répond plus) laissait la
    // promesse en suspens — l'écran de chargement ne partait jamais.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await apiFetch('/api/config', { signal: controller.signal });
      // Le corps d'une erreur n'est pas une configuration : lu comme telle, il vidait le dashboard et son cache.
      if (!res.ok) throw new Error(`GET /api/config: ${res.status}`);
      const data: unknown = await res.json();
      return { data, revision: Number(res.headers.get('X-Config-Revision') ?? 0) };
    } finally {
      clearTimeout(timer);
      inflight = null;
    }
  })();
  return inflight;
}

/** Une alerte par page et par sorte : les instances du hook ne se la répètent pas. */
const toastsShown = new Set<'offline' | 'repaired'>();

/** Remet à zéro ce que les instances se partagent — pour les tests, qui n'ont pas de nouvelle page à chaque cas. */
export function resetConfigLoadState() {
  inflight = null;
  served = null;
  toastsShown.clear();
}

/** Étape de chargement, consommée par l'écran de démarrage. */
export type ConfigStatus =
  | 'loading' // premier chargement, rien à afficher
  | 'ready' // config à jour venue du serveur
  | 'cached' // config affichée depuis le cache, serveur injoignable
  | 'defaults'; // aucune config nulle part, dashboard vierge

// ── Validation ────────────────────────────────────────────────────────────────
//
// La config était consommée telle quelle après `JSON.parse`. Un fichier tronqué,
// un import bricolé à la main ou une config écrite par une version future
// suffisaient à faire lever une exception au rendu — écran blanc, sans message,
// et sans moyen d'atteindre les réglages pour réparer.
//
// Une fonction de garde suffit : le schéma est petit et stable. `zod` ajouterait
// une dépendance et une deuxième définition de la même forme.

/** Taille de repli d'un widget dont les dimensions sont illisibles. */
const FALLBACK_BOX = { w: 2, h: 2 };

/**
 * Rend un widget affichable, ou `null` s'il ne peut pas l'être.
 *
 * Deux traitements, parce que les défauts n'ont pas la même gravité :
 *
 * - **`id` ou `type` manquant** → écarté. La grille indexe par `id` et le rendu
 *   choisit le composant par `type` : sans eux, il n'y a rien à afficher.
 * - **dimension illisible** → réparée. Une carte mal dimensionnée reste une carte
 *   que l'utilisateur a créée et configurée ; la supprimer pour un `w` corrompu
 *   détruirait son travail là où un redimensionnement suffit à réparer.
 */
function sanitizeWidget(w: unknown): GridWidget | null {
  if (!w || typeof w !== 'object') return null;
  const g = w as Record<string, unknown>;
  if (typeof g.id !== 'string' || typeof g.type !== 'string') return null;
  // Un type qu'aucun manifeste ne déclare est gardé : c'est souvent un widget
  // plus récent que ce bundle (cache, retour arrière), et l'écarter ici
  // l'effacerait au prochain enregistrement. La grille et la carte le taisent.

  const box: Record<string, number> = {};
  for (const k of ['w', 'h'] as const) {
    box[k] = typeof g[k] === 'number' && Number.isFinite(g[k]) ? (g[k] as number) : FALLBACK_BOX[k];
  }
  return { ...g, ...box } as unknown as GridWidget;
}

const textsOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter(item => typeof item === 'string') : []);

/** Une pastille ou une icône illisible ne doit pas emporter tout l'écran : la page se montre sans. */
const sanitizePage = (page: Page): Page =>
  withoutMistyped(
    { ...page, label: typeof page.label === 'string' ? page.label : page.id, badges: page.badges && textsOf(page.badges) },
    PAGE_SHAPE
  );

/** Un bloc, ou un bouton : même traitement. */
function sanitizeBlock<T extends object>(block: T): T {
  const kept = withoutMistyped(block, BLOCK_SHAPE);
  return 'buttons' in kept && Array.isArray(kept.buttons) ? { ...kept, buttons: kept.buttons.map(sanitizeBlock) } : kept;
}
const sanitizeBlocks = <T extends object>(blocks: T[]): T[] => blocks.filter(isObject).map(b => sanitizeBlock(b as T));

/** Les réglages de cartes sont tous des objets : le reste ferait planter ce qui les parcourt. */
const sanitizeWidgetConfigs = (raw: unknown): WidgetConfigs =>
  Object.fromEntries(Object.entries(isObject(raw) ? raw : {}).filter(([, c]) => isObject(c))) as WidgetConfigs;

const sanitizePanels = (panels: unknown): CustomPanel[] =>
  (Array.isArray(panels) ? panels : [])
    .filter((p): p is CustomPanel => isObject(p) && typeof p.id === 'string' && Array.isArray(p.blocks))
    .map(p =>
      withoutMistyped(
        {
          ...p,
          name: typeof p.name === 'string' ? p.name : p.id,
          blocks: sanitizeBlocks(p.blocks),
          ...(Array.isArray(p.headerButtons) && { headerButtons: sanitizeBlocks(p.headerButtons) }),
        },
        CUSTOM_PANEL_SHAPE
      )
    );

/**
 * Réglages de la veille, champs manquants comblés. `widgetExtent` reste absent s'il l'était : `widgetExtentOf` lui donne
 * une valeur selon le bord choisi.
 */
function sanitizeWallPanelConfig(raw: unknown): WallPanelConfig {
  const texts = isObject(raw) ? textsOf(raw.image_urls) : [];
  const saved: Partial<WallPanelConfig> = isObject(raw) ? withoutMistyped(raw, WALLPANEL_SHAPE) : {};
  return {
    ...DEFAULT_WALLPANEL_CONFIG,
    widgetExtent: undefined,
    ...saved,
    image_urls: texts,
    style: { ...DEFAULT_WALLPANEL_CONFIG.style, ...withoutMistyped(saved.style ?? {}, STYLE_SHAPE) },
    ...(saved.gestures && { gestures: withoutMistyped(saved.gestures, GESTURES_SHAPE) }),
  };
}

/**
 * Écarte ce qui est inexploitable au lieu de laisser planter le rendu.
 *
 * Un widget cassé disparaît de la grille ; une page cassée disparaît de la
 * barre d'onglets. Le reste du dashboard s'affiche. Renvoie le nombre
 * d'éléments retirés, pour pouvoir le dire à l'utilisateur.
 */
export function sanitizeConfig(config: DashboardConfigV2): { config: DashboardConfigV2; dropped: number } {
  let dropped = 0;

  const pages = Array.isArray(config.pages)
    ? config.pages.filter(p => p && typeof p.id === 'string').map(sanitizePage)
    : [...DEFAULT_PAGES];
  dropped += (Array.isArray(config.pages) ? config.pages.length : 0) - pages.length;

  // Les dispositions d'avant la 4.0 (grilles libres en coordonnées) passent
  // ici au format des panneaux.
  const sanitizeLayout = (raw: unknown): DashboardLayout => {
    const panels = toPanelLayout(raw).panels.filter(p => p && typeof p.id === 'string' && Array.isArray(p.widgets));
    return {
      panels: panels.map(p => {
        const kept = p.widgets.map(sanitizeWidget).filter((w): w is GridWidget => w !== null);
        dropped += p.widgets.length - kept.length;
        return { ...withoutMistyped(p, PANEL_SHAPE), cols: typeof p.cols === 'number' && p.cols > 0 ? p.cols : 12, widgets: kept };
      }),
    };
  };

  const layouts: Record<string, DashboardLayout> = {};
  for (const [pageId, layout] of Object.entries(config.layouts ?? {})) layouts[pageId] = sanitizeLayout(layout);
  const wallPanel = isObject(config.wallPanel)
    ? {
        ...config.wallPanel,
        config: sanitizeWallPanelConfig(config.wallPanel.config),
        layout: sanitizeLayout(config.wallPanel.layout),
        widgetConfigs: sanitizeWidgetConfigs(config.wallPanel.widgetConfigs),
      }
    : undefined;
  const widgetConfigs = Object.fromEntries(
    Object.entries(isObject(config.widgetConfigs) ? config.widgetConfigs : {}).map(([pageId, configs]) => [
      pageId,
      sanitizeWidgetConfigs(configs),
    ])
  );
  const customPanels = config.customPanels && sanitizePanels(config.customPanels);
  // Une liste absente faisait planter toute la barre de gauche.
  const dock = isObject(config.dock) ? { ...config.dock, panels: textsOf(config.dock.panels) } : undefined;

  // Aucune page valide : mieux vaut un dashboard vierge, où les réglages
  // restent accessibles, qu'un écran sans rien du tout.
  return {
    config: { ...config, pages: pages.length ? pages : [...DEFAULT_PAGES], layouts, widgetConfigs, wallPanel, customPanels, dock },
    dropped,
  };
}

/**
 * Configs des widgets de l'écran de veille, reprises des pages si besoin.
 *
 * Elles étaient écrites dans `widgetConfigs[page affichée]` faute d'un endroit
 * à elles ; `wallPanel.widgetConfigs` était enregistré vide. Sans cette pêche
 * au premier chargement, les widgets déjà posés sur la veille repartiraient
 * sans entité — donc vides.
 */
export function wallPanelWidgetConfigsOf(v2: DashboardConfigV2): WidgetConfigs {
  const saved = v2.wallPanel?.widgetConfigs;
  if (saved && Object.keys(saved).length > 0) return saved;

  const ids = new Set(layoutWidgets(toPanelLayout(v2.wallPanel?.layout)).map(w => w.id));
  const harvested: WidgetConfigs = {};
  for (const configs of Object.values(v2.widgetConfigs ?? {})) {
    for (const [id, config] of Object.entries(configs)) {
      if (ids.has(id)) harvested[id] = config;
    }
  }
  return harvested;
}

// ── Migration v1 → v2 ─────────────────────────────────────────────────────────
function migrateConfig(data: unknown): DashboardConfigV2 {
  // Already v2
  if (data && typeof data === 'object' && 'version' in data && (data as { version: unknown }).version === 2) {
    return data as DashboardConfigV2;
  }

  // v1 migration: put everything under the "home" page
  let layout: DashboardLayout = EMPTY_LAYOUT;
  let widgetConfigs: WidgetConfigs = DEFAULT_WIDGET_CONFIGS;

  if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>;
    if (d.widgets) {
      // Legacy: layout at root level
      layout = data as DashboardLayout;
    } else if (d.layout) {
      layout = d.layout as DashboardLayout;
      if (d.widgetConfigs) {
        widgetConfigs = { ...DEFAULT_WIDGET_CONFIGS, ...(d.widgetConfigs as WidgetConfigs) };
      }
    }
  }

  return {
    version: 2,
    pages: [...DEFAULT_PAGES],
    layouts: { home: layout },
    widgetConfigs: { home: widgetConfigs },
  };
}

// ── Cache local ───────────────────────────────────────────────────────────────
// La disposition change rarement mais conditionne tout l'affichage : la garder
// en local permet de peindre le dashboard immédiatement au rechargement, sans
// attendre le réseau. Le serveur reste la source de vérité et écrase le cache
// dès qu'il répond.

function readCache(): DashboardConfigV2 | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    // Un cache écrit avant la 4.0 porte encore des grilles en coordonnées.
    return raw ? sanitizeConfig(JSON.parse(raw) as DashboardConfigV2).config : null;
  } catch {
    return null;
  }
}

/**
 * Mode mock (`vite --mode mock`) : la maison 3D de démonstration s'ajoute à
 * toute config affichée — cache, défauts ou serveur. Enregistrer avec l'API
 * lancée l'écrit donc aussi dans la base de développement.
 */
const withDemo = (config: DashboardConfigV2) => (import.meta.env.MODE === 'mock' ? withDemoFloorplan(config) : config);

function writeCache(config: DashboardConfigV2) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(config));
  } catch {
    // Quota dépassé ou navigation privée — le cache est un bonus, pas un dû.
  }
}

/**
 * `feedsDashboard` : cette instance alimente l'écran (`Dashboard`), elle seule retient la révision chargée. Montée plus
 * tard (Paramètres, éditeur de modales…), une autre lirait une révision plus récente que la disposition affichée, et la
 * sauvegarde suivante effacerait sans conflit ce qu'un autre appareil vient d'enregistrer.
 */
export function useDashboardConfig({ feedsDashboard = false }: { feedsDashboard?: boolean } = {}) {
  // Initialiseur paresseux de `useState` plutôt qu'un ref : lu une seule fois,
  // stable pour la vie du hook, et légitimement consultable pendant le rendu.
  const [cached] = useState(readCache);
  const [initial] = useState(() =>
    withDemo({
      version: 2,
      pages: cached?.pages ?? DEFAULT_PAGES,
      layouts: cached?.layouts ?? { home: EMPTY_LAYOUT },
      widgetConfigs: cached?.widgetConfigs ?? { home: DEFAULT_WIDGET_CONFIGS },
    })
  );

  const [pages, setPages] = useState<Page[]>(initial.pages);
  const [allLayouts, setAllLayouts] = useState<Record<string, DashboardLayout>>(initial.layouts);
  const [allWidgetConfigs, setAllWidgetConfigs] = useState<Record<string, WidgetConfigs>>(initial.widgetConfigs);
  const [wallPanelConfig, setWallPanelConfig] = useState<WallPanelConfig>(cached?.wallPanel?.config ?? DEFAULT_WALLPANEL_CONFIG);
  const [wallPanelLayout, setWallPanelLayout] = useState<DashboardLayout>(cached?.wallPanel?.layout ?? EMPTY_LAYOUT);
  const [wallPanelWidgetConfigs, setWallPanelWidgetConfigs] = useState<WidgetConfigs>(cached ? wallPanelWidgetConfigsOf(cached) : {});
  const [customPanels, setCustomPanels] = useState<CustomPanel[]>(cached?.customPanels ?? []);
  const [dock, setDock] = useState<DockConfig | undefined>(cached?.dock);

  // Un cache présent = plus rien à attendre pour peindre : on démarre « prêt ».
  const [status, setStatus] = useState<ConfigStatus>(cached ? 'cached' : 'loading');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const { addToast } = useToast();
  const { t } = useI18n();

  // Load config from server — avec délai maximal et réessais en arrière-plan
  useEffect(() => {
    let cancelled = false;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const hadCache = cached !== null;
    if (hadCache) markStartupCached();

    const apply = (loaded: DashboardConfigV2) => {
      const v2 = withDemo(loaded);
      if (feedsDashboard) served = v2;
      setPages(v2.pages);
      setAllLayouts(v2.layouts);
      setAllWidgetConfigs(v2.widgetConfigs);
      if (v2.wallPanel) {
        setWallPanelConfig(v2.wallPanel.config);
        setWallPanelLayout(v2.wallPanel.layout);
        setWallPanelWidgetConfigs(wallPanelWidgetConfigsOf(v2));
      }
      if (v2.customPanels) setCustomPanels(v2.customPanels);
      if (v2.dock) setDock(v2.dock);
      writeCache(v2);
    };

    const load = async () => {
      try {
        const { data, revision } = await fetchConfig();
        if (cancelled) return;

        if (feedsDashboard) serverRevision = revision;
        markStartup('config');
        toastsShown.delete('offline');

        if (data && typeof data === 'object' && 'message' in data) {
          // Pas encore de config côté serveur : dashboard vierge, pas une erreur.
          setStatus(hadCache ? 'ready' : 'defaults');
        } else {
          const { config, dropped } = sanitizeConfig(migrateConfig(data));
          apply(config);
          setStatus('ready');
          if (dropped > 0 && !toastsShown.has('repaired')) {
            toastsShown.add('repaired');
            console.warn(`[config] ${dropped} élément(s) invalide(s) écarté(s)`);
            addToast({ title: t('dashboard.repairedTitle'), description: t('dashboard.repairedDescription'), sound: false });
          }
        }
        setError(null);
      } catch (err) {
        if (cancelled) return;
        const e = err instanceof Error ? err : new Error(String(err));
        console.error('Erreur de chargement de la config:', e);
        setError(e);

        // On n'affiche jamais un écran bloqué : cache si on en a, défauts sinon.
        setStatus(hadCache ? 'cached' : 'defaults');

        // Un seul toast, au premier échec, et seulement sans cache — sinon le
        // dashboard est utilisable et l'alerte serait du bruit.
        if (attempt === 0 && !hadCache && !toastsShown.has('offline')) {
          toastsShown.add('offline');
          addToast({ title: t('dashboard.offlineTitle'), description: t('dashboard.offlineDescription'), sound: false });
        }

        const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
        attempt += 1;
        retryTimer = setTimeout(load, delay);
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, []);

  // Save full config v2 (pages + all layouts + all widget configs)
  // Renvoie `true` seulement si le serveur a accepté : les appelants ne ferment
  // une modale ou ne quittent l'édition qu'à cette condition.
  // `reloads` (import) : la page va se recharger, l'écran garde l'ancien tableau d'ici là. La révision n'avance donc pas,
  // et une sauvegarde partie de cet écran est refusée (409) au lieu d'effacer l'import.
  const saveConfig = useCallback(
    async (config: DashboardConfigV2, { reloads = false } = {}): Promise<boolean> => {
      setIsSaving(true);
      try {
        const response = await apiFetch('/api/config', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            // Révision lue au dernier chargement. Le serveur refuse (409) si un
            // autre appareil a enregistré entre-temps : sans cet en-tête, le
            // dernier à cliquer effaçait le travail de l'autre sans un mot.
            'X-Expected-Revision': String(serverRevision),
          },
          body: JSON.stringify(config),
        });

        if (response.status === 409) {
          // Pas de fusion automatique : deux dispositions divergentes ne se
          // recollent pas, et deviner produirait un résultat que personne n'a
          // voulu. On prévient, l'utilisateur recharge et refait son geste.
          addToast({
            title: t('dashboard.conflictTitle'),
            description: t('dashboard.conflictDescription'),
            sound: false,
          });
          return false;
        }

        // 413 (config trop lourde), 403, 429, 500… : sans ce message, le refus
        // passait inaperçu et les changements disparaissaient au rechargement.
        if (!response.ok) {
          addToast({ title: t('common.error'), description: t('dashboard.saveFailed'), sound: false });
          return false;
        }

        if (reloads) {
          writeCache(config);
          return true;
        }

        const revision = response.headers.get('X-Config-Revision');
        if (revision !== null) serverRevision = Number(revision);
        served = config;
        setPages(config.pages);
        setAllLayouts(config.layouts);
        setAllWidgetConfigs(config.widgetConfigs);
        writeCache(config);
        return true;
      } catch (err) {
        console.error('Erreur lors de la sauvegarde:', err);
        addToast({ title: t('common.error'), description: t('dashboard.saveFailed'), sound: false });
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [t]
  );

  /**
   * Enregistre une partie seulement, sur la dernière configuration du serveur. Les réglages de la veille et l'éditeur de
   * modales s'ouvrent aussi pendant une édition : envoyer les pages à l'écran y rendait définitif un brouillon que « Abandonner »
   * devait jeter.
   */
  const savePart = (part: Partial<Pick<DashboardConfigV2, 'wallPanel' | 'customPanels' | 'dock'>>) =>
    saveConfig({
      ...(served ?? {
        version: 2,
        pages,
        layouts: allLayouts,
        widgetConfigs: allWidgetConfigs,
        wallPanel: { config: wallPanelConfig, layout: wallPanelLayout, widgetConfigs: wallPanelWidgetConfigs },
        customPanels,
        dock,
      }),
      ...part,
    });

  return {
    pages,
    allLayouts,
    allWidgetConfigs,
    wallPanelConfig,
    wallPanelLayout,
    wallPanelWidgetConfigs,
    customPanels,
    dock,
    status,
    /** Vrai uniquement tant qu'il n'y a strictement rien à afficher. */
    isLoading: status === 'loading',
    /** Config affichée depuis le cache : le serveur n'a pas (encore) répondu. */
    isStale: status === 'cached',
    isSaving,
    error,
    saveConfig,
    savePart,
  };
}
