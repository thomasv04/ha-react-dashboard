import { useEffect, useState, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { setGuestPreview, useIsAdmin } from '@/hooks/useIsAdmin';
import { requestEdit } from '@/lib/panel-grid';
import { useEditMode } from '@/context/DashboardLayoutContext';
import { OPEN_SETTINGS_EVENT } from '@/lib/open-settings';
import {
  Bell,
  ChevronRight,
  CircleHelp,
  Compass,
  Layers,
  LayoutGrid,
  MessageCircle,
  Music,
  Settings,
  Sparkles,
  Wrench,
  X,
  type LucideIcon,
  Eye,
  PencilLine,
} from 'lucide-react';
import { useHass, useUser } from '@hakit/core';
import { useIsPhone } from '@/hooks/useIsMobile';
import { useMoreInfo } from '@/context/MoreInfoContext';
import { pickMassPlayer, rememberedPlayer } from '@/lib/music-assistant';
import { usePages } from '@/context/PageContext';
import { useCustomPanels } from '@/context/CustomPanelContext';
import { usePanel } from '@/context/PanelContext';
import { resolveIcon, useIconCatalog } from '@/lib/lucide-icon-map';
import { DURATION_FAST } from '@/lib/motion-tokens';
import { SHOW_RELEASE_NOTES_EVENT, START_TOUR_EVENT } from '@/components/onboarding/events';
import { lazyPart } from '@/lib/lazy-part';
import { cn } from '@/lib/utils';
import { pageColor, pageIcon, sortPages, tabletPages } from './page-icon';
import { useI18n } from '@/i18n';
import { useBackClose } from '@/hooks/useBackClose';

const loadSettings = () => import('@/components/layout/ThemeControlsModal').then(m => m.ThemeControlsModal);
const ThemeControlsModal = lazyPart(loadSettings);
const AssistSheet = lazyPart(() => import('@/components/assist/AssistSheet').then(m => m.AssistSheet));
const HelpModal = lazyPart(() => import('@/components/onboarding/HelpModal').then(m => m.HelpModal));
const DevToolsSheet = lazyPart(() => import('@/components/devtools/DevToolsSheet').then(m => m.DevToolsSheet));
const CustomPanelEditorModal = lazyPart(() =>
  import('@/components/custom-panels/CustomPanelEditorModal').then(m => m.CustomPanelEditorModal)
);

type Dialog = 'settings' | 'panels' | 'assist' | 'devtools' | 'help' | null;

/**
 * Lanceur d'apps : une feuille qui recouvre l'écran, les pages en favoris à
 * gauche, les panneaux et les outils à droite. C'est aussi la seule porte vers
 * les réglages — la barre du haut ne garde que le bouton qui l'ouvre.
 */
export function Launcher({
  open,
  onClose,
  onNotifications,
  unread = 0,
}: {
  open: boolean;
  onClose: () => void;
  /** Téléphone : le centre de notifications, pour qui a masqué Maison. */
  onNotifications?: () => void;
  unread?: number;
}) {
  useIconCatalog();
  const { t } = useI18n();
  const isAdmin = useIsAdmin();
  const { pages, setCurrentPage } = usePages();
  const { panels: allPanels } = useCustomPanels();
  const panels = allPanels.filter(p => !p.hiddenFromLauncher);
  const { openPanel } = usePanel();
  const { openMoreInfo } = useMoreInfo();
  // L'appli Musique s'ouvre sur le lecteur Music Assistant qui joue ; sans MA, pas d'entrée.
  const musicPlayer = useHass(s => pickMassPlayer(s.entities, rememberedPlayer()));
  const [dialog, setDialog] = useState<Dialog>(null);
  // Téléphone (maquette « Menu ») : un écran plein, une seule liste. Les pages ont la pilule,
  // Musique et Assist leurs boutons ; l'édition et la visite guidée restent sur la tablette.
  const phone = useIsPhone();
  useBackClose(open, onClose);

  // Les réglages se téléchargent pendant que le menu s'ouvre : au toucher suivant, ils sont là.
  useEffect(() => {
    if (open) void loadSettings().catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    const openSettings = () => setDialog('settings');
    window.addEventListener(OPEN_SETTINGS_EVENT, openSettings);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, openSettings);
  }, []);

  const { setEditMode, setOrganizing } = useEditMode();
  /** Le crayon des favoris : ranger les pages, une fois le code d'accès passé. */
  const organizePages = () =>
    requestEdit(() => {
      setEditMode(true);
      setOrganizing(true);
    });

  const sorted = tabletPages(pages, false);
  // La couleur par défaut d'une page suit sa place parmi toutes : masquer une page ne la change pas.
  const order = sortPages(pages);

  /** Ferme la feuille avant d'agir : l'action ouvre un écran qui la remplace. */
  const run = (action: () => void) => () => {
    onClose();
    action();
  };

  return (
    <>
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              key='launcher-backdrop'
              data-overlay
              className='fixed inset-0 z-[60] bg-black/50'
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
            />
            {phone ? (
              <motion.div
                key='launcher'
                role='dialog'
                aria-modal='true'
                aria-label={t('layout.phone.menu')}
                className='fixed inset-0 z-[61] flex flex-col gap-6 overflow-y-auto bg-[var(--ds-ground)] px-4 pb-8 pt-[calc(env(safe-area-inset-top)+16px)] text-[var(--ds-ink)]'
                initial={{ opacity: 0, x: -24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: DURATION_FAST }}
              >
                <div className='flex h-11 shrink-0 items-center gap-3'>
                  <button
                    onClick={onClose}
                    aria-label={t('layout.shell.closeLauncher')}
                    title={t('layout.shell.closeLauncher')}
                    className='flex size-11 items-center justify-center rounded-full bg-[var(--ds-surface-2)]'
                  >
                    <X size={20} aria-hidden='true' />
                  </button>
                  <h1 className='text-[1.375rem] font-bold'>{t('layout.phone.menu')}</h1>
                </div>
                <PhoneUserCard onClick={run(() => setDialog('settings'))} />
                {onNotifications && (
                  <div className='flex flex-col'>
                    <LauncherItem
                      phone
                      Icon={Bell}
                      color='var(--ds-alert-fill)'
                      onClick={run(onNotifications)}
                      trailing={unread > 0 && <Count>{unread > 9 ? '9+' : unread}</Count>}
                    >
                      {t('layout.phone.notifications.title')}
                    </LauncherItem>
                  </div>
                )}
                {panels.length > 0 && (
                  <section className='flex flex-col'>
                    <h2 className={MENU_HEADING}>{t('layout.phone.menuSections.apps')}</h2>
                    {panels.map(panel => (
                      <LauncherItem
                        key={panel.id}
                        phone
                        Icon={resolveIcon(panel.icon) ?? LayoutGrid}
                        color='var(--ds-accent)'
                        onClick={run(() => openPanel(`custom:${panel.id}`))}
                      >
                        {panel.name}
                      </LauncherItem>
                    ))}
                  </section>
                )}
                <section className='flex flex-col'>
                  <h2 className={MENU_HEADING}>{t('layout.phone.menuSections.settings')}</h2>
                  <LauncherItem phone Icon={Settings} color='var(--ds-control)' onClick={run(() => setDialog('settings'))}>
                    {t('layout.shell.settings')}
                  </LauncherItem>
                  <LauncherItem phone Icon={CircleHelp} color='var(--ds-app-help)' onClick={run(() => setDialog('help'))}>
                    {t('help.title')}
                  </LauncherItem>
                  {isAdmin && (
                    <LauncherItem
                      phone
                      Icon={Wrench}
                      color='var(--ds-app-tv)'
                      onClick={run(() => setDialog('devtools'))}
                      trailing={
                        <span className='shrink-0 rounded-full bg-[var(--ds-surface-3)] px-3 py-1 text-xs font-semibold text-[var(--ds-ink-muted)]'>
                          {t('layout.phone.admin')}
                        </span>
                      }
                    >
                      {t('layout.shell.devTools')}
                    </LauncherItem>
                  )}
                  <LauncherItem
                    phone
                    Icon={Sparkles}
                    color='var(--ds-app-calendar)'
                    onClick={run(() => window.dispatchEvent(new Event(SHOW_RELEASE_NOTES_EVENT)))}
                  >
                    {t('layout.shell.releaseNotes')}
                  </LauncherItem>
                </section>
              </motion.div>
            ) : (
              <motion.div
                key='launcher'
                role='dialog'
                aria-modal='true'
                aria-label={t('layout.shell.apps')}
                className='fixed z-[61] left-4 right-4 top-[104px] sm:left-[60px] sm:right-auto sm:w-[min(1240px,calc(100vw-120px))] max-h-[calc(100dvh-140px)] flex flex-col sm:flex-row overflow-hidden rounded-[36px] bg-[var(--ds-sheet)] text-[var(--ds-ink)] shadow-[var(--ds-shadow-sheet)]'
                // Il grandit depuis son bouton, au-dessus à gauche, et y rentre.
                style={{ transformOrigin: '0 -48px' }}
                initial={{ opacity: 0, scale: 0.2 }}
                animate={{ opacity: 1, scale: 1, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } }}
                exit={{ opacity: 0, scale: 0.2, transition: { duration: DURATION_FAST } }}
              >
                <section className='sm:w-56 lg:w-[340px] shrink-0 overflow-y-auto bg-black/15 p-6 flex flex-col gap-1'>
                  <div className='mb-3 flex min-h-11 items-center justify-between'>
                    <h2 className='text-2xl font-semibold'>{t('layout.shell.favorites')}</h2>
                    {isAdmin && (
                      <button
                        type='button'
                        onClick={run(organizePages)}
                        aria-label={t('dashboard.organize')}
                        title={t('dashboard.organize')}
                        className='flex size-11 items-center justify-center rounded-full bg-black/15'
                      >
                        <PencilLine size={20} aria-hidden='true' />
                      </button>
                    )}
                  </div>
                  {sorted.map(page => {
                    const Icon = pageIcon(page);
                    return (
                      <LauncherItem
                        key={page.id}
                        Icon={Icon}
                        color={page.color || pageColor(order.indexOf(page))}
                        onClick={run(() => setCurrentPage(page.id))}
                      >
                        {page.label}
                      </LauncherItem>
                    );
                  })}
                </section>

                <section className='flex-1 overflow-y-auto p-6'>
                  <h2 className='sr-only'>{t('layout.shell.apps')}</h2>
                  <div className='grid gap-x-8 lg:grid-cols-2'>
                    {panels.map(panel => (
                      <LauncherItem
                        key={panel.id}
                        Icon={resolveIcon(panel.icon) ?? LayoutGrid}
                        color='var(--ds-accent)'
                        onClick={run(() => openPanel(`custom:${panel.id}`))}
                      >
                        {panel.name}
                      </LauncherItem>
                    ))}
                    {allPanels.length === 0 && <p className='py-4 text-[var(--ds-ink-muted)]'>{t('layout.shell.noPanels')}</p>}

                    {musicPlayer && (
                      <LauncherItem
                        Icon={Music}
                        color='var(--ds-app-music)'
                        onClick={run(() => openMoreInfo('music', 'music', musicPlayer))}
                      >
                        {t('layout.shell.music')}
                      </LauncherItem>
                    )}
                    <LauncherItem Icon={MessageCircle} color='var(--ds-app-photo)' onClick={run(() => setDialog('assist'))}>
                      {t('layout.shell.assist')}
                    </LauncherItem>
                    {isAdmin && (
                      <LauncherItem Icon={LayoutGrid} color='var(--ds-app-home)' onClick={run(() => requestEdit('add'))}>
                        {t('layout.shell.widgetGallery')}
                      </LauncherItem>
                    )}
                    {isAdmin && (
                      <LauncherItem Icon={PencilLine} color='var(--ds-app-home)' onClick={run(() => requestEdit())} tour='edit'>
                        {t('dashboard.editTooltipEnter')}
                      </LauncherItem>
                    )}
                    {isAdmin && (
                      <LauncherItem Icon={Eye} color='var(--ds-app-photo)' onClick={run(() => setGuestPreview(true))}>
                        {t('dashboard.guestView')}
                      </LauncherItem>
                    )}
                    <LauncherItem Icon={Settings} color='var(--ds-control)' onClick={run(() => setDialog('settings'))}>
                      {t('layout.shell.settings')}
                    </LauncherItem>
                    {isAdmin && (
                      <LauncherItem Icon={Layers} color='var(--ds-app-music)' onClick={run(() => setDialog('panels'))} tour='panels-button'>
                        {t('layout.shell.customPanels')}
                      </LauncherItem>
                    )}
                    {isAdmin && (
                      <LauncherItem Icon={Wrench} color='var(--ds-app-tv)' onClick={run(() => setDialog('devtools'))}>
                        {t('layout.shell.devTools')}
                      </LauncherItem>
                    )}
                    <LauncherItem
                      Icon={Compass}
                      color='var(--ds-app-help)'
                      onClick={run(() => window.dispatchEvent(new Event(START_TOUR_EVENT)))}
                    >
                      {t('layout.shell.tour')}
                    </LauncherItem>
                    <LauncherItem
                      Icon={Sparkles}
                      color='var(--ds-app-calendar)'
                      onClick={run(() => window.dispatchEvent(new Event(SHOW_RELEASE_NOTES_EVENT)))}
                    >
                      {t('layout.shell.releaseNotes')}
                    </LauncherItem>
                  </div>
                </section>
              </motion.div>
            )}
          </>
        )}
      </AnimatePresence>

      <AssistSheet open={dialog === 'assist'} onClose={() => setDialog(null)} />
      <AnimatePresence>{dialog === 'help' && <HelpModal onClose={() => setDialog(null)} />}</AnimatePresence>
      {isAdmin && <DevToolsSheet open={dialog === 'devtools'} onClose={() => setDialog(null)} />}
      <ThemeControlsModal open={dialog === 'settings'} onClose={() => setDialog(null)} />
      <AnimatePresence>{dialog === 'panels' && <CustomPanelEditorModal onClose={() => setDialog(null)} />}</AnimatePresence>
    </>
  );
}

/** La carte de l'utilisateur en tête du menu du téléphone : son initiale, son nom, la maison. */
function PhoneUserCard({ onClick }: { onClick: () => void }) {
  const user = useUser();
  const home = useHass(s => (s.config as { location_name?: string } | undefined)?.location_name);
  if (!user?.name) return null;
  return (
    <button
      onClick={onClick}
      className='flex h-[72px] shrink-0 items-center gap-4 rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-2)] px-4 text-left'
    >
      <span className='flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--ds-surface-3)] text-xl font-bold'>
        {user.name.charAt(0).toUpperCase()}
      </span>
      <span className='min-w-0 flex-1'>
        <span className='block truncate text-[1.0625rem] font-bold'>{user.name}</span>
        {home && <span className='block truncate text-sm text-[var(--ds-ink-muted)]'>{home}</span>}
      </span>
      <ChevronRight size={20} aria-hidden='true' className='shrink-0 text-[var(--ds-ink-muted)]' />
    </button>
  );
}

/** Le titre d'une rubrique du menu du téléphone. */
const MENU_HEADING = 'mb-1 mt-1 text-[0.8125rem] font-semibold uppercase tracking-wide text-[var(--ds-ink-muted)]';

/** Le compteur rouge des notifications non lues. */
function Count({ children }: { children: ReactNode }) {
  return (
    <span className='flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ds-alert-fill)] px-2 text-[0.8125rem] font-bold text-white'>
      {children}
    </span>
  );
}

function LauncherItem({
  Icon,
  color,
  onClick,
  tour,
  phone = false,
  trailing,
  children,
}: {
  Icon: LucideIcon;
  color: string;
  onClick: () => void;
  tour?: string;
  /** La ligne du menu du téléphone : plus basse, sans survol. */
  phone?: boolean;
  /** Après le libellé, à droite : un compteur, une étiquette. */
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      data-tour={tour}
      className={cn(
        'flex items-center gap-4 text-left font-semibold',
        phone ? 'min-h-[58px] flex-1 text-lg' : 'min-h-[62px] shrink-0 rounded-2xl px-2 text-xl hover:bg-black/10'
      )}
    >
      <span
        className={cn(
          'flex shrink-0 items-center justify-center text-white',
          phone ? 'size-10 rounded-[13px]' : 'size-11 rounded-[var(--ds-radius-sm)]'
        )}
        style={{ background: color }}
      >
        <Icon size={phone ? 20 : 22} />
      </span>
      <span className='min-w-0 flex-1 truncate'>{children}</span>
      {trailing}
    </button>
  );
}
