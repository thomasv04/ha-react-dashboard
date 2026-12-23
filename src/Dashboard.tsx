import { PanelProvider } from '@/context/PanelContext';
import { CustomPanelProvider } from '@/context/CustomPanelContext';
import { DashboardLayoutProvider, useDashboardLayout, useEditMode } from '@/context/DashboardLayoutContext';
import { WidgetConfigProvider } from '@/context/WidgetConfigContext';
import { PageProvider, type Page } from '@/context/PageContext';
import { MoreInfoProvider } from '@/context/MoreInfoContext';
import { PanelOverlay } from '@/components/layout/Panel';
import { DashboardGrid } from '@/components/layout/DashboardGrid';
import { WidgetEditModal } from '@/components/layout/WidgetEditModal';
import { PageBadges } from '@/components/layout/PageBadges';
import { TopBar } from '@/components/shell/TopBar';
import { NavRail } from '@/components/shell/NavRail';
import { Launcher } from '@/components/shell/Launcher';
import { MoreInfoModal } from '@/components/modals/MoreInfoModal';
import { LoadingScreen } from '@/components/layout/LoadingScreen';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AnimatePresence, LayoutGroup } from 'framer-motion';

import { useDashboardConfig } from '@/hooks/useDashboardConfig';
import { usePageRouting } from '@/hooks/usePageRouting';
import { useHAPanel } from '@/hooks/useHAPanel';
import { WallPanelProvider, useScreensaverPlan, useWallPanel } from '@/context/WallPanelContext';
import { WallPanelOverlay } from '@/components/wallpanel/WallPanelOverlay';
import { IdleWatcher, ScreensaverEntityWatcher } from '@/components/wallpanel/ScreensaverWatchers';
import { useIdleDetector } from '@/hooks/useIdleDetector';

import { EditButton } from '@/components/dashboard/EditButton';
import { ActivePanel } from '@/components/dashboard/ActivePanel';
import { DashboardEmptyState } from '@/components/dashboard/DashboardEmptyState';
import { cn } from '@/lib/utils';
import { TourHost } from '@/components/onboarding/TourOverlay';
import { hasDoneOnboarding, Onboarding, START_ONBOARDING_EVENT, type StarterResult } from '@/components/onboarding/Onboarding';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { useI18n } from '@/i18n';
import { ReleaseNotesHost } from '@/components/onboarding/ReleaseNotesModal';
import { WidgetErrorBoundary } from '@/components/ui/WidgetErrorBoundary';
import { QuickBar } from '@/components/dashboard/QuickBar';
import { useTheme } from '@/context/ThemeContext';
import { playSound } from '@/lib/sounds';
import { usePages } from '@/context/PageContext';
import { usePanel } from '@/context/PanelContext';
import { useMoreInfo } from '@/context/MoreInfoContext';
import { layoutWidgets } from '@/lib/panel-grid';
import { useIsPhone } from '@/hooks/useIsMobile';
import { useHomeView } from '@/hooks/useHomeView';
import { PhoneShell, phoneHomePage } from '@/components/phone/PhoneShell';
import { useCameraLink, type CameraLinkRequest } from '@/hooks/useCameraLink';
import { findCamera } from '@/lib/phone-cameras';
import { useHass } from '@hakit/core';

// La page plan ne se télécharge qu'à sa première visite : sans plan, rien à payer.
const FloorplanView = lazy(() => import('@/components/floorplan/FloorplanView').then(m => ({ default: m.FloorplanView })));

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

/**
 * Écran de veille sur une maquette (`floorplan_page`) : la veille montre sa
 * page Plan sans y naviguer. En partant, on retrouve la page où l'on était —
 * celle de l'accueil si l'inactivité y a ramené entre-temps.
 */
function ScreensaverPlanWatcher() {
  const { isActive } = useWallPanel();
  const plan = useScreensaverPlan();
  const { showPage } = usePages();
  useEffect(() => showPage(isActive && plan ? plan : null), [isActive, plan, showPage]);
  return null;
}

/**
 * Tablette : un lien `#camera=…` ouvre la fiche de la caméra, son direct en grand. Quand on sonne
 * (`ha_dashboard_doorbell`), l'écran de veille se lève et la tablette sonne une fois, si elle est réglée
 * pour sonner.
 */
function TabletCameraLink({ request }: { request: CameraLinkRequest | null }) {
  const { openMoreInfo } = useMoreInfo();
  const { isActive, deactivate } = useWallPanel();
  const { behaviourSettings } = useTheme();
  const camera = useHass(s => (request ? findCamera(s.entities, request.name) : undefined));
  useEffect(() => {
    // Attend que les entités soient là : `camera` reste vide tant que HA n'a pas répondu.
    if (!camera) return;
    if (request?.alert) {
      if (isActive) deactivate();
      if (behaviourSettings.doorbellAlert === 'ring') playSound('chime');
    }
    openMoreInfo(camera, 'camera', camera);
    // Une fois par demande : rouvrir à chaque rendu empêcherait de fermer la fiche.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, camera]);
  return null;
}

function DashboardContent() {
  const { layout } = useDashboardLayout();
  const { currentPage } = usePages();
  usePageRouting();
  useHAPanel();
  const widgets = layoutWidgets(layout);
  const { isEditMode } = useEditMode();
  // Sans panneau ni édition, il n'y a rien à dessiner : l'écran d'accueil vide s'en charge.
  const hasBoard = layout.panels.length > 0 || isEditMode;
  const isFloorplan = currentPage?.type === 'floorplan';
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
          <>
            <TopBar launcherOpen={launcherOpen} onToggleLauncher={() => setLauncherOpen(open => !open)} />
            <NavRail />
            <Launcher open={launcherOpen} onClose={closeLauncher} />

            {/* Sous la barre du haut et à droite du rail ; sur téléphone le rail
            passe en bas. Page plan : tout l'écran restant, le plan se lit
            d'un coup d'œil, sans défiler. */}
            <div
              className={cn(
                'pt-[112px] pl-3 pr-3 sm:pl-[124px] sm:pr-6',
                isFloorplan ? 'h-dvh flex flex-col pb-24 sm:pb-6' : 'pb-28 sm:pb-6 md:flex md:h-dvh md:flex-col'
              )}
            >
              {/* Pastilles d'état de la page — n'occupent aucune place si vides */}
              <PageBadges />

              {isFloorplan ? (
                // Un chunk du plan qui ne se charge pas — réseau coupé, ancien index
                // gardé en cache après une mise à jour — n'emporte que le plan.
                <WidgetErrorBoundary messageKey='common.panelUnavailable'>
                  <Suspense fallback={null}>
                    <FloorplanView />
                  </Suspense>
                </WidgetErrorBoundary>
              ) : (
                <>
                  {/* À partir de `md`, le plateau prend tout l'écran restant : ce sont les panneaux qui défilent, pas la page. */}
                  {hasBoard && (
                    <div className='relative md:min-h-0 md:flex-1'>
                      <DashboardGrid />
                    </div>
                  )}

                  {widgets.length === 0 && <DashboardEmptyState />}
                </>
              )}
            </div>

            {/* Bouton d'édition admin, dans la barre du haut */}
            <EditButton />
          </>
        )}

        {/* Widget edit modal */}
        <AnimatePresence>
          <WidgetEditModal />
        </AnimatePresence>

        {/* Panel overlay — le contenu vient d'une config éditable, il peut
            planter. Sans frontière, il emportait tout le dashboard avec lui. */}
        <PanelOverlay>
          <WidgetErrorBoundary messageKey='common.panelUnavailable'>
            <ActivePanel />
          </WidgetErrorBoundary>
        </PanelOverlay>

        {!phone && <TabletCameraLink request={cameraRequest} />}

        {/* Idle detector + WallPanel overlay. L'écran de veille est celui de la tablette murale : sur un
            téléphone il recouvrait une caméra qu'on regardait sans toucher l'écran. */}
        <ReturnHomeWatcher />
        {!phone && (
          <>
            <IdleWatcher />
            <ScreensaverEntityWatcher />
            <ScreensaverPlanWatcher />
            <WallPanelOverlay onOpenLauncher={() => setLauncherOpen(true)} />
          </>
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

        {/* Visite guidée — au premier lancement, puis à la demande. Elle montre le rail et la barre de la tablette. */}
        {!phone && <TourHost />}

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

  if (showOnboarding) return <Onboarding onCreate={createStarter} onClose={() => setOnboarding('closed')} />;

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
