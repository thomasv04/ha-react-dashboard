import { createElement, lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlignLeft,
  Bell,
  Check,
  ChevronDown,
  Home,
  Layers,
  LayoutGrid,
  Music,
  Search,
  Sparkle,
  Webcam,
  type LucideIcon,
} from 'lucide-react';
import { useHass } from '@hakit/core';
import { usePages, type Page } from '@/context/PageContext';
import { useDashboardLayout, useEditMode, type DashboardLayout } from '@/context/DashboardLayoutContext';
import { DashboardGrid, LayoutViewCtx } from '@/components/layout/DashboardGrid';
import { DashboardEmptyState } from '@/components/dashboard/DashboardEmptyState';
import { PageBadges } from '@/components/layout/PageBadges';
import { Launcher } from '@/components/shell/Launcher';
import { MusicMiniPlayer } from '@/components/music/MusicMiniPlayer';
import { WidgetErrorBoundary } from '@/components/ui/WidgetErrorBoundary';
import { isTilePage, pageIcon, sortPages } from '@/components/shell/page-icon';
import { pickMassPlayer, rememberedPlayer } from '@/lib/music-assistant';
import { layoutWidgets } from '@/lib/panel-grid';
import { cn } from '@/lib/utils';
import { useNow } from '@/hooks/useNow';
import { useHomeView } from '@/hooks/useHomeView';
import { applyHomeView, type HomeView } from '@/lib/home-rules';
import type { CameraLinkRequest } from '@/hooks/useCameraLink';
import { useTheme } from '@/context/ThemeContext';
import { useI18n } from '@/i18n';
import { PhoneRooms } from './PhoneRooms';
import { PhonePresence, PhoneQuickActions } from './PhoneHomeTop';
import { usePhoneNotifications } from './phone-notifications';
import { useBackClose } from '@/hooks/useBackClose';
import { lazyPart } from '@/lib/lazy-part';

const FloorplanView = lazy(() => import('@/components/floorplan/FloorplanView').then(m => ({ default: m.FloorplanView })));
const MusicApp = lazy(() => import('@/components/music/MusicApp'));

// Rien de ceci n'est à l'écran au lancement : il arrive après Maison.
const loadCameras = () => import('./PhoneCameras').then(m => m.PhoneCameras);
const loadNotifications = () => import('./PhoneNotifications').then(m => m.PhoneNotifications);
const loadSearch = () => import('./PhoneSearch').then(m => m.PhoneSearch);
const loadAssist = () => import('@/components/assist/AssistSheet').then(m => m.AssistSheet);
const PhoneCameras = lazyPart(loadCameras);
const PhoneNotifications = lazyPart(loadNotifications);
const PhoneSearch = lazyPart(loadSearch);
const AssistSheet = lazyPart(loadAssist);
/** Le temps que Maison se peigne avant de télécharger les écrans voisins, pour les ouvrir sans attente. */
const WARM_UP_MS = 3000;

/** Combien de temps un titre en pause garde le mini-lecteur : de quoi relancer après une interruption. */
const PAUSED_SHOWN_MS = 10 * 60_000;

/** `page:<id>` : une page ajoutée à la barre (Paramètres → Disposition, `phoneTabs`). */
export type PhoneTab = 'home' | 'rooms' | 'plan' | 'cameras' | 'music' | `page:${string}`;

/** Bouton rond de 44 px des en-têtes de la maquette « Téléphone ». */
export const PHONE_ROUND =
  'flex size-11 max-[15rem]:size-9 shrink-0 items-center justify-center rounded-full bg-[var(--ds-surface-2)] text-[var(--ds-ink)] active:scale-95 transition-transform';

/** La marge du haut des écrans : la barre d'état du téléphone, puis 16 px. */
export const PHONE_TOP = 'pt-[calc(env(safe-area-inset-top)+16px)]';

/**
 * Le dashboard sur un téléphone (maquette « Téléphone ») : un écran par onglet
 * — Maison, Pièces, Plan, Caméras, Musique —, la barre d'onglets flottante en
 * bas et le mini-lecteur au-dessus d'elle.
 *
 * Maison montre la page d'accueil configurée (ou celle choisie dans la pilule),
 * ses tuiles sur la trame fluide du téléphone. Pièces et Caméras se déduisent
 * de Home Assistant. Pas d'édition ici : elle se fait sur la tablette.
 */
export function PhoneShell({ cameraRequest = null }: { cameraRequest?: CameraLinkRequest | null }) {
  const { pages, setCurrentPage, currentPage } = usePages();
  const { behaviourSettings } = useTheme();
  // La page d'une règle « Maison selon le moment » qui s'applique ; sinon celle des Paramètres du
  // téléphone ; à défaut, celle de la tablette.
  const view = useHomeView();
  const homePage = phoneHomePage(pages, view.page ?? '') ?? phoneHomePage(pages, behaviourSettings.phoneHomePage);
  const musicPlayer = useHass(s => pickMassPlayer(s.entities, rememberedPlayer()));
  // « playing », l'heure de la mise en pause, ou rien.
  const musicState = useHass(s => {
    const e = musicPlayer ? s.entities[musicPlayer] : undefined;
    return e?.state === 'playing' ? 'playing' : e?.state === 'paused' ? e.last_changed : '';
  });
  const now = useNow().getTime();
  // Le mini-lecteur ne montre que la musique en cours : un titre en pause depuis longtemps n'en est plus.
  const musicOn = musicState === 'playing' || (!!musicState && now - Date.parse(musicState) < PAUSED_SHOWN_MS);
  const plan = sortPages(pages).find(p => p.type === 'floorplan');
  const tabPages = phoneTabPages(pages, behaviourSettings.phoneTabs);
  // Un lien `#camera=…` (la notification de la sonnette) ouvre l'onglet Caméras.
  const [tab, setTabState] = useState<PhoneTab>(cameraRequest ? 'cameras' : 'home');
  const [menuOpen, setMenuOpen] = useState(false);
  const [assistOpen, setAssistOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const notifications = usePhoneNotifications();
  // Le centre de notifications, ouvert : l'heure du passage précédent, pour les pastilles « non lue ».
  const [notificationsSeen, setNotificationsSeen] = useState<number | null>(null);
  const openNotifications = () => {
    setNotificationsSeen(notifications.seen);
    notifications.markSeen();
  };
  // Pas d'édition ici : un mode édition resté actif (tablette passée en téléphone) n'a rien pour en sortir.
  const { isEditMode, setEditMode } = useEditMode();
  useEffect(() => {
    if (isEditMode) setEditMode(false);
  }, [isEditMode, setEditMode]);

  useEffect(() => {
    const id = setTimeout(() => {
      for (const load of [loadCameras, loadNotifications, loadSearch, loadAssist]) void load().catch(() => {});
    }, WARM_UP_MS);
    return () => clearTimeout(id);
  }, []);

  // Le plan est une page, celle des caméras du grand écran aussi : l'onglet suit la page affichée, quelle que soit la façon d'y arriver
  // (lien `#maison`, retour du navigateur, écran de veille sur le plan). Un onglet qui disparaît
  // (plus de Music Assistant) ramène à la maison ; un onglet de page dont la page n'est plus affichée aussi.
  const active: PhoneTab =
    currentPage?.type === 'floorplan'
      ? 'plan'
      : currentPage?.type === 'cameras'
        ? 'cameras'
        : tab === 'plan' ||
            (tab === 'music' && !musicPlayer) ||
            (tab.startsWith('page:') && !tabPages.some(p => `page:${p.id}` === tab && p.id === currentPage?.id))
          ? 'home'
          : tab;
  const onPageTab = active.startsWith('page:');

  const setTab = (next: PhoneTab) => {
    // Le plan est une page : y aller, c'est l'ouvrir ; en revenir, retrouver une page à tuiles.
    if (next === 'plan' && plan) setCurrentPage(plan.id);
    else if (next.startsWith('page:')) setCurrentPage(next.slice(5));
    else if ((currentPage && !isTilePage(currentPage)) || onPageTab)
      setCurrentPage(homePage ?? sortPages(pages).find(isTilePage)?.id ?? 'home');
    setTabState(next);
    setNotificationsSeen(null);
    setSearchOpen(false);
    window.scrollTo?.({ top: 0 });
  };
  // Le retour depuis un autre onglet ramène à Maison ; depuis Maison, il quitte.
  useBackClose(active !== 'home', () => setTab('home'));
  useBackClose(notificationsSeen !== null, () => setNotificationsSeen(null));
  useBackClose(searchOpen, () => setSearchOpen(false));

  // Au lancement, et quand elle change (Paramètres, « Maison selon le moment »). Un lien vers une page passe après
  // (`usePageRouting`, monté plus haut, lit le hash ensuite). Sous un autre onglet, elle attend le retour à Maison ;
  // `appliedHome` évite de la réimposer à chaque rechargement des pages.
  const appliedHome = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!homePage || active !== 'home' || appliedHome.current === homePage) return;
    appliedHome.current = homePage;
    setCurrentPage(homePage);
  }, [homePage, active, setCurrentPage]);

  const seenRequest = useRef(cameraRequest);
  useEffect(() => {
    if (!cameraRequest || cameraRequest === seenRequest.current) return;
    seenRequest.current = cameraRequest;
    setTab('cameras');
    // `setTab` change à chaque rendu : seule une nouvelle demande compte.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraRequest]);

  return (
    <div data-testid='phone-shell' className='min-h-dvh text-[var(--ds-ink)]'>
      {searchOpen && <PhoneSearch onBack={() => setSearchOpen(false)} />}
      {!searchOpen &&
        (active === 'home' || onPageTab) &&
        (notificationsSeen !== null ? (
          <PhoneNotifications
            items={notifications.items}
            seen={notificationsSeen}
            onRemove={notifications.remove}
            onBack={() => setNotificationsSeen(null)}
          />
        ) : (
          <PhoneHome
            onMenu={() => setMenuOpen(true)}
            onAssist={() => setAssistOpen(true)}
            onSearch={() => setSearchOpen(true)}
            unread={notifications.unread}
            onNotifications={openNotifications}
            bare={onPageTab}
            view={view}
          />
        ))}
      {!searchOpen && active === 'rooms' && <PhoneRooms onSearch={() => setSearchOpen(true)} />}
      {active === 'cameras' && <PhoneCameras request={cameraRequest} />}
      {active === 'plan' && (
        // Le plan tient dans l'écran : sa marge du bas laisse la place des barres, pas plus.
        <div className={cn('flex h-dvh flex-col px-4', musicOn ? 'pb-(--reserve-phone-music)' : 'pb-(--reserve-phone-nav)', PHONE_TOP)}>
          <WidgetErrorBoundary messageKey='common.panelUnavailable'>
            <Suspense fallback={null}>
              <FloorplanView />
            </Suspense>
          </WidgetErrorBoundary>
        </div>
      )}
      {active === 'music' && musicPlayer && (
        <WidgetErrorBoundary messageKey='common.panelUnavailable'>
          <Suspense fallback={null}>
            <MusicApp entityId={musicPlayer} widgetId='music' />
          </Suspense>
        </WidgetErrorBoundary>
      )}

      {/* L'appli Musique a déjà le sien. */}
      {active !== 'music' && musicPlayer && musicOn && (
        // `music-theme` : les couleurs du mini-lecteur.
        <div className='music-theme'>
          <MusicMiniPlayer entityId={musicPlayer} />
        </div>
      )}
      <PhoneTabBar active={active} onChange={setTab} hasPlan={!!plan} hasMusic={!!musicPlayer} pages={tabPages} />

      <Launcher open={menuOpen} onClose={() => setMenuOpen(false)} onNotifications={openNotifications} unread={notifications.unread} />
      <AssistSheet open={assistOpen} onClose={() => setAssistOpen(false)} />
    </div>
  );
}

/**
 * Onglet Maison : la barre du haut, les pastilles d'état et les panneaux de la page. `bare` : un
 * onglet de page, sa page seule, sans présence ni actions rapides ni choix de page.
 */
function PhoneHome({
  onMenu,
  onAssist,
  onSearch,
  unread,
  onNotifications,
  bare = false,
  view,
}: {
  onMenu: () => void;
  onAssist: () => void;
  onSearch: () => void;
  unread: number;
  onNotifications: () => void;
  bare?: boolean;
  /** Ce que les règles « Maison selon le moment » font de Maison ; sans effet sur un onglet de page. */
  view: HomeView;
}) {
  const { t } = useI18n();
  const { layout } = useDashboardLayout();
  const viewOf = useCallback((stored: DashboardLayout) => applyHomeView(stored, view), [view]);
  const empty = layoutWidgets(layout).length === 0;

  return (
    <div className={cn('flex flex-col gap-4 px-4 pb-(--reserve-phone-music)', PHONE_TOP)}>
      {/* Texte très agrandi : le nom de la page passe sur sa propre ligne, sous les boutons. */}
      <div className='flex items-center gap-2 max-[22.4375rem]:gap-1 max-[15rem]:flex-wrap'>
        <button
          data-focus-return
          onClick={onMenu}
          aria-label={t('layout.phone.menu')}
          title={t('layout.phone.menu')}
          className={PHONE_ROUND}
        >
          <AlignLeft size={18} aria-hidden='true' />
        </button>
        <PagePill fixed={bare} />
        <button
          onClick={onSearch}
          aria-label={t('layout.phone.search.title')}
          title={t('layout.phone.search.title')}
          className={cn(PHONE_ROUND, 'ml-auto')}
        >
          <Search size={20} aria-hidden='true' />
        </button>
        <button
          onClick={onNotifications}
          aria-label={unread ? t('layout.phone.notifications.bell', { count: unread }) : t('layout.phone.notifications.title')}
          title={t('layout.phone.notifications.title')}
          className={cn(PHONE_ROUND, 'relative')}
        >
          <Bell size={20} aria-hidden='true' />
          {unread > 0 && (
            <span
              aria-hidden='true'
              className='absolute -right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--ds-alert-fill)] px-1 text-xs font-bold text-white shadow-[0_0_0_2px_var(--ds-ground)]'
            >
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
        <button
          onClick={onAssist}
          aria-label={t('layout.shell.assist')}
          title={t('layout.shell.assist')}
          className={cn(PHONE_ROUND, 'text-[var(--ds-cool)]')}
        >
          <Sparkle size={20} aria-hidden='true' />
        </button>
      </div>
      {!bare && <PhonePresence />}
      {!bare && <PhoneQuickActions override={view.actions} />}
      <PageBadges />
      {layout.panels.length > 0 && (
        <LayoutViewCtx.Provider value={bare ? null : viewOf}>
          <DashboardGrid />
        </LayoutViewCtx.Provider>
      )}
      {empty && <DashboardEmptyState />}
    </div>
  );
}

/** L'icône d'une page — hors rendu : `pageIcon` peut fabriquer un composant. */
const renderPageIcon = (page: Page, className: string, size: number) =>
  createElement(pageIcon(page), { size, className, 'aria-hidden': true });

/**
 * La pilule « Maison principale » de la maquette : la page affichée, et la
 * liste des autres d'un appui. Le plan a son onglet, il n'y figure pas.
 */
function PagePill({ fixed = false }: { fixed?: boolean }) {
  const { t } = useI18n();
  const { pages, currentPage, setCurrentPage } = usePages();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // `fixed` : la page d'un onglet, sans liste des autres.
  const choices = fixed ? [] : sortPages(pages).filter(isTilePage);

  useEffect(() => {
    if (!open) return;
    // `composedPath` : sous Home Assistant, `e.target` vu de `window` est l'hôte de la shadow root. Le
    // menu se fermait au doigt posé, avant le `click` du choix.
    const close = (e: PointerEvent) => !(ref.current && e.composedPath().includes(ref.current)) && setOpen(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  if (!currentPage) return null;
  const label = currentPage.label || t('layout.shell.home');

  return (
    <div ref={ref} className='relative min-w-0 max-[15rem]:order-last max-[15rem]:w-full'>
      <button
        onClick={() => choices.length > 1 && setOpen(o => !o)}
        aria-haspopup='listbox'
        aria-expanded={open}
        title={label}
        // Petit téléphone : le nom de la page passe avant son icône.
        className='flex h-11 max-w-full min-w-0 items-center gap-2 rounded-full bg-[var(--ds-surface-2)] pl-2 pr-4 text-[0.9375rem] font-semibold max-[22.4375rem]:gap-1 max-[22.4375rem]:px-3 max-[22.4375rem]:text-sm'
      >
        <span className='max-[22.4375rem]:hidden flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--ds-home)] text-[var(--ds-home-ink)]'>
          {renderPageIcon(currentPage, '', 16)}
        </span>
        <span className='truncate'>{label}</span>
        {choices.length > 1 && <ChevronDown size={14} strokeWidth={2.5} aria-hidden='true' className='shrink-0' />}
      </button>
      {open && (
        <div
          role='listbox'
          aria-label={t('layout.shell.pages')}
          className='absolute left-0 top-13 z-30 flex max-h-[60dvh] w-[min(280px,calc(100vw-32px))] flex-col gap-1 overflow-y-auto rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-2)] p-2 shadow-[var(--ds-shadow-sheet)]'
        >
          {choices.map(page => {
            const selected = page.id === currentPage.id;
            return (
              <button
                key={page.id}
                role='option'
                aria-selected={selected}
                onClick={() => {
                  setCurrentPage(page.id);
                  setOpen(false);
                }}
                className={cn(
                  'flex h-12 items-center gap-3 rounded-[var(--ds-radius-md)] px-3 text-left text-[0.9375rem] font-semibold',
                  selected && 'bg-[var(--ds-surface-3)]'
                )}
              >
                {renderPageIcon(page, 'shrink-0 text-[var(--ds-ink-muted)]', 18)}
                <span className='min-w-0 flex-1 truncate'>{page.label}</span>
                {selected && <Check size={18} aria-hidden='true' className='shrink-0 text-[var(--ds-cool)]' />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** La barre d'onglets flottante : l'onglet ouvert en pilule titrée, les autres en icône. */
function PhoneTabBar({
  active,
  onChange,
  hasPlan,
  hasMusic,
  pages,
}: {
  active: PhoneTab;
  onChange: (tab: PhoneTab) => void;
  hasPlan: boolean;
  hasMusic: boolean;
  pages: Page[];
}) {
  const { t } = useI18n();
  const tabs: { id: PhoneTab; Icon: LucideIcon; show: boolean }[] = [
    { id: 'home', Icon: Home, show: true },
    { id: 'rooms', Icon: LayoutGrid, show: true },
    { id: 'plan', Icon: Layers, show: hasPlan },
    { id: 'cameras', Icon: Webcam, show: true },
    { id: 'music', Icon: Music, show: hasMusic },
  ];
  return (
    <nav
      aria-label={t('layout.phone.navigation')}
      // Des onglets de page en plus peuvent dépasser la largeur : la barre défile alors.
      // Couché, elle partage sa rangée avec le mini-lecteur : l'une sur l'autre, elles prenaient la moitié de l'écran.
      className='fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+24px)] couche:bottom-[calc(env(safe-area-inset-bottom)+12px)] couche:[body:has([data-testid=music-mini-player])_&]:left-[calc(50%+6px)] z-30 flex h-16 items-center justify-between overflow-x-auto rounded-[2rem] bg-[var(--ds-surface-1)] px-2 shadow-[0_12px_32px_rgba(0,0,0,0.6),inset_0_0_0_1px_rgba(255,255,255,0.08)] scrollbar-none'
    >
      {tabs
        .filter(tab => tab.show)
        .map(({ id, Icon }) => {
          const label = t(`layout.phone.tabs.${id}`);
          const current = id === active;
          return (
            <TabButton key={id} current={current} label={label} onClick={() => onChange(id)}>
              <Icon size={22} aria-hidden='true' className={cn(current && id === 'home' && 'fill-current')} />
            </TabButton>
          );
        })}
      {pages.map(page => {
        const id: PhoneTab = `page:${page.id}`;
        const current = id === active;
        return (
          <TabButton key={id} current={current} label={page.label} onClick={() => onChange(id)}>
            {renderPageIcon(page, '', 22)}
          </TabButton>
        );
      })}
    </nav>
  );
}

/**
 * Un onglet. Le changement d'onglet s'anime comme la vidéo de référence : l'ancien se rétracte en
 * rond pendant que le nouveau s'étire en pilule — le libellé se dévoile par sa largeur, en fondu, et
 * les couleurs glissent de l'un à l'autre. Le libellé reste rendu : sa largeur est ce qui s'anime.
 */
function TabButton({ current, label, onClick, children }: { current: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-current={current ? 'page' : undefined}
      aria-label={current ? undefined : label}
      title={label}
      className={cn(
        'flex h-12 shrink-0 items-center rounded-full px-3 text-[0.9375rem] font-semibold max-[22.4375rem]:text-xs',
        'transition-[background-color,color,padding] duration-200 ease-out motion-reduce:transition-none',
        current
          ? 'bg-[var(--ds-tile-on)] pl-4 pr-4 max-[22.4375rem]:px-2 text-[var(--ds-tile-on-ink)]'
          : 'bg-transparent text-[var(--ds-ink-muted)]'
      )}
    >
      {children}
      {/* Colonne de grille 0fr → 1fr : la largeur suit exactement celle du libellé, à l'aller comme au retour. */}
      <span
        aria-hidden={!current}
        className={cn(
          'grid transition-[grid-template-columns,opacity,margin] duration-200 ease-out motion-reduce:transition-none',
          current ? 'ml-2 max-[22.4375rem]:ml-1 grid-cols-[1fr] opacity-100' : 'ml-0 grid-cols-[0fr] opacity-0'
        )}
      >
        <span className='min-w-0 max-w-[120px] overflow-hidden text-ellipsis whitespace-nowrap'>{label}</span>
      </span>
    </button>
  );
}

/** La page d'accueil choisie pour le téléphone, si elle existe encore et porte des tuiles (le plan et les caméras ont leur onglet). */
export function phoneHomePage(pages: Page[], chosen: string): string | undefined {
  return pages.some(p => p.id === chosen && isTilePage(p)) ? chosen : undefined;
}

/** Les pages ajoutées à la barre du bas, dans l'ordre choisi : celles qui existent encore, hors plan et caméras (ils ont leur onglet). */
export function phoneTabPages(pages: Page[], chosen: string[]): Page[] {
  return chosen.flatMap(id => pages.filter(p => p.id === id && isTilePage(p)));
}
