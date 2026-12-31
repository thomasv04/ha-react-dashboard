import { PanelProvider } from '@/context/PanelContext';
import { CustomPanelProvider } from '@/context/CustomPanelContext';
import { DashboardLayoutProvider } from '@/context/DashboardLayoutContext';
import { WidgetConfigProvider, useWidgetConfig } from '@/context/WidgetConfigContext';
import { PageProvider, type Page } from '@/context/PageContext';
import { MoreInfoProvider } from '@/context/MoreInfoContext';
import { PanelOverlay } from '@/components/layout/Panel';
import { MoreInfoModal } from '@/components/modals/MoreInfoModal';
import { LoadingScreen } from '@/components/layout/LoadingScreen';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AnimatePresence, LayoutGroup } from 'framer-motion';

import { useDashboardConfig } from '@/hooks/useDashboardConfig';
import { usePageRouting } from '@/hooks/usePageRouting';
import { useHAPanel } from '@/hooks/useHAPanel';
import { WallPanelProvider } from '@/context/WallPanelContext';
import { useIdleDetector } from '@/hooks/useIdleDetector';

import { ActivePanel } from '@/components/dashboard/ActivePanel';
import type { StarterResult } from '@/components/onboarding/Onboarding';
import { hasDoneOnboarding, START_ONBOARDING_EVENT } from '@/components/onboarding/events';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { useI18n } from '@/i18n';
import { ReleaseNotesHost } from '@/components/onboarding/ReleaseNotesModal';
import { WidgetErrorBoundary } from '@/components/ui/WidgetErrorBoundary';
import { QuickBar } from '@/components/dashboard/QuickBar';
import { useTheme } from '@/context/ThemeContext';
import { usePages } from '@/context/PageContext';
import { usePanel } from '@/context/PanelContext';
import { useMoreInfo } from '@/context/MoreInfoContext';
import { lazyPart } from '@/lib/lazy-part';
import { matchesPhone, useIsPhone } from '@/hooks/useIsMobile';
import { useHomeView } from '@/hooks/useHomeView';
import { PhoneShell, phoneHomePage } from '@/components/phone/PhoneShell';
import { useCameraLink } from '@/hooks/useCameraLink';

// Un téléphone ne télécharge pas l'écran de la tablette. Partout ailleurs il est
// demandé sans attendre la configuration : les deux arrivent en même temps.
const loadDesktop = () => import('@/components/dashboard/DesktopShell');
if (!matchesPhone()) void loadDesktop().catch(() => {});
const DesktopShell = lazy(() => loadDesktop().then(m => ({ default: m.DesktopShell })));
const DesktopOverlays = lazy(() => loadDesktop().then(m => ({ default: m.DesktopOverlays })));
const Onboarding = lazy(() => import('@/components/onboarding/Onboarding').then(m => ({ default: m.Onboarding })));
const WidgetEditModal = lazyPart(() => import('@/components/layout/WidgetEditModal').then(m => m.WidgetEditModal));

/**
 * Ramène à la première page après un temps d'inactivité.
 *
 * Le cas d'usage est la tablette murale : quelqu'un consulte la page « Caméras »,
 * s'en va, et l'écran reste sur les caméras jusqu'au prochain passage. Le
 * détecteur d'inactivité existait déjà pour l'économiseur d'écran — il ne
 * manquait que le réglage et ce branchement.
 */
function ReturnHomeWatcher() {
  const { behaviourSettings } = useTheme();
  const { pages, currentPageId, setCurrentPage } = usePages();
  const { closePanel } = usePanel();
  const { closeMoreInfo } = useMoreInfo();

  // Sur le téléphone, sa propre page d'accueil s'il en a choisi une.
  const phone = useIsPhone();
  const view = useHomeView(phone);
  const home = (phone && (phoneHomePage(pages, view.page ?? '') ?? phoneHomePage(pages, behaviourSettings.phoneHomePage))) || pages[0]?.id;

  useIdleDetector({
    // Le réglage est en minutes, le détecteur en secondes.
    idleTime: behaviourSettings.returnHomeAfter * 60,
    enabled: behaviourSettings.returnHomeAfter > 0 && !!home,
    onIdle: () => {
      // Refermer aussi ce qui se superpose : revenir à l'accueil en laissant
      // une fiche ouverte par-dessus ne ramènerait rien de visible.
      closeMoreInfo();
      closePanel();
      if (home && currentPageId !== home) setCurrentPage(home);
    },
    onActive: () => {},
  });

  return null;
}

function DashboardContent() {
  const { editingWidgetId } = useWidgetConfig();
  usePageRouting();
  useHAPanel();
  const [launcherOpen, setLauncherOpen] = useState(false);
  const closeLauncher = useCallback(() => setLauncherOpen(false), []);
  // Téléphone : une appli à onglets à part (maquette « Téléphone »), sans édition.
  const phone = useIsPhone();
  // Lu ici, avant que `usePageRouting` n'efface le hash, qui ne désigne pas une page.
  const cameraRequest = useCameraLink();

  return (
    <LayoutGroup>
      <div className='min-h-screen w-full overflow-x-hidden text-[var(--ds-ink)]'>
        {phone ? (
          <PhoneShell cameraRequest={cameraRequest} />
        ) : (
          <WidgetErrorBoundary messageKey='common.panelUnavailable'>
            <Suspense fallback={null}>
              <DesktopShell
                launcherOpen={launcherOpen}
                onToggleLauncher={() => setLauncherOpen(open => !open)}
                onCloseLauncher={closeLauncher}
              />
            </Suspense>
          </WidgetErrorBoundary>
        )}

        {/* Widget edit modal */}
        {editingWidgetId && <WidgetEditModal />}

        {/* Panel overlay — le contenu vient d'une config éditable, il peut
            planter. Sans frontière, il emportait tout le dashboard avec lui. */}
        <PanelOverlay>
          <WidgetErrorBoundary messageKey='common.panelUnavailable'>
            <ActivePanel />
          </WidgetErrorBoundary>
        </PanelOverlay>

        <ReturnHomeWatcher />
        {/* L'écran de veille est celui de la tablette murale : sur un
            téléphone il recouvrait une caméra qu'on regardait sans toucher l'écran. */}
        {!phone && (
          <Suspense fallback={null}>
            <DesktopOverlays cameraRequest={cameraRequest} onOpenLauncher={() => setLauncherOpen(true)} />
          </Suspense>
        )}

        {/* More Info modal — une modale par domaine, chacune avec ses graphes
            et son historique : beaucoup de surface pour une exception. */}
        <WidgetErrorBoundary messageKey='common.panelUnavailable'>
          <MoreInfoModal />
        </WidgetErrorBoundary>

        {/* Barre de commande rapide — « e » une entité, « c » une page */}
        <AnimatePresence>
          <QuickBar />
        </AnimatePresence>

        {/* Nouveautés — après une mise à jour, puis à la demande */}
        <ReleaseNotesHost />
      </div>
    </LayoutGroup>
  );
}

function Dashboard() {
  const {
    isLoading,
    status,
    error,
    saveConfig,
    pages,
    allLayouts,
    allWidgetConfigs,
    wallPanelConfig,
    wallPanelLayout,
    wallPanelWidgetConfigs,
    customPanels,
    dock,
  } = useDashboardConfig({ feedsDashboard: true });
  const { t } = useI18n();
  const isAdmin = useIsAdmin();
  // Échappatoire : passer outre l'attente et afficher le dashboard tel qu'il
  // peut l'être (cache ou valeurs par défaut). Le chargement continue derrière.
  const [skipped, setSkipped] = useState(false);
  // `again` : relancé depuis l'aide ; `closed` : terminé ou passé dans cette session.
  const [onboarding, setOnboarding] = useState<'again' | 'closed' | null>(null);

  useEffect(() => {
    const open = () => setOnboarding('again');
    window.addEventListener(START_ONBOARDING_EVENT, open);
    return () => window.removeEventListener(START_ONBOARDING_EVENT, open);
  }, []);

  // Installation neuve : le serveur a répondu qu'il n'avait aucune
  // configuration — pas une panne, d'où `!error`. Seul un administrateur
  // peut enregistrer la page construite.
  const fresh = status === 'defaults' && !error;
  const showOnboarding = onboarding === 'again' || (fresh && isAdmin && onboarding === null && !hasDoneOnboarding());

  /**
   * Enregistre la page construite par l'accueil. Sur une installation neuve
   * elle devient l'accueil ; relancée plus tard, elle s'ajoute aux pages
   * existantes sans rien toucher d'autre.
   */
  const createStarter = ({ layout, widgetConfigs }: StarterResult) => {
    const id = fresh ? 'home' : `starter-${Date.now().toString(36)}`;
    const page: Page = {
      id,
      label: fresh ? t('dashboard.pages.home') : t('help.onboarding.rooms.newPage'),
      icon: 'Home',
      type: 'grid',
      order: fresh ? 0 : pages.length,
    };
    return saveConfig({
      version: 2,
      pages: fresh ? [page] : [...pages, page],
      layouts: { ...allLayouts, [id]: layout },
      widgetConfigs: { ...allWidgetConfigs, [id]: widgetConfigs },
      ...(wallPanelConfig && { wallPanel: { config: wallPanelConfig, layout: wallPanelLayout, widgetConfigs: wallPanelWidgetConfigs } }),
      customPanels,
      dock,
    });
  };

  // `isLoading` n'est vrai que sans cache **et** sans réponse serveur : au
  // rechargement, le dashboard se peint immédiatement depuis le cache local.
  if (isLoading && !skipped) {
    return <LoadingScreen stage='config' onSkip={() => setSkipped(true)} />;
  }

  if (showOnboarding)
    return (
      <Suspense fallback={<LoadingScreen stage='config' />}>
        <Onboarding onCreate={createStarter} onClose={() => setOnboarding('closed')} />
      </Suspense>
    );

  return (
    <PageProvider initialPages={pages}>
      <WidgetConfigProvider initialAllWidgetConfigs={allWidgetConfigs}>
        <DashboardLayoutProvider initialLayouts={allLayouts}>
          <WallPanelProvider initialConfig={wallPanelConfig} initialLayout={wallPanelLayout} initialWidgetConfigs={wallPanelWidgetConfigs}>
            <CustomPanelProvider initialPanels={customPanels} initialDock={dock}>
              <MoreInfoProvider>
                <PanelProvider>
                  <DashboardContent />
                </PanelProvider>
              </MoreInfoProvider>
            </CustomPanelProvider>
          </WallPanelProvider>
        </DashboardLayoutProvider>
      </WidgetConfigProvider>
    </PageProvider>
  );
}

export default Dashboard;
