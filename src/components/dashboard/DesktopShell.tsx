import { lazy, Suspense, useEffect } from 'react';
import { DashboardGrid } from '@/components/layout/DashboardGrid';
import { PageBadges } from '@/components/layout/PageBadges';
import { BrightnessVeil } from '@/components/shell/QuickSettings';
import { TopBar } from '@/components/shell/TopBar';
import { NavRail } from '@/components/shell/NavRail';
import { Launcher } from '@/components/shell/Launcher';
import { WallPanelOverlay } from '@/components/wallpanel/WallPanelOverlay';
import { IdleWatcher, ScreensaverEntityWatcher } from '@/components/wallpanel/ScreensaverWatchers';
import { TourHost } from '@/components/onboarding/TourOverlay';
import { WidgetErrorBoundary } from '@/components/ui/WidgetErrorBoundary';
import { useDashboardLayout, useEditMode } from '@/context/DashboardLayoutContext';
import { usePages } from '@/context/PageContext';
import { useScreensaverPlan, useWallPanel } from '@/context/WallPanelContext';
import type { CameraLinkRequest } from '@/hooks/useCameraLink';
import { layoutWidgets } from '@/lib/panel-grid';
import { cn } from '@/lib/utils';
import { DashboardEmptyState } from './DashboardEmptyState';
import { EditButton } from './EditButton';
import { TabletCameraLink } from './TabletCameraLink';

// La page plan ne se télécharge qu'à sa première visite : sans plan, rien à payer.
const FloorplanView = lazy(() => import('@/components/floorplan/FloorplanView').then(m => ({ default: m.FloorplanView })));
// Même chose pour la page Caméras : son lecteur vidéo ne sert qu'à elle.
const CamerasView = lazy(() => import('@/components/camera/CamerasView').then(m => ({ default: m.CamerasView })));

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
 * Le dashboard sur une tablette ou un ordinateur : barre du haut, rail, page.
 * Un téléphone ne télécharge rien de ce fichier (`PhoneShell`).
 */
export function DesktopShell({
  launcherOpen,
  onToggleLauncher,
  onCloseLauncher,
}: {
  launcherOpen: boolean;
  onToggleLauncher: () => void;
  onCloseLauncher: () => void;
}) {
  const { layout } = useDashboardLayout();
  const { currentPage } = usePages();
  const widgets = layoutWidgets(layout);
  const { isEditMode } = useEditMode();
  // Sans panneau ni édition, il n'y a rien à dessiner : l'écran d'accueil vide s'en charge.
  const hasBoard = layout.panels.length > 0 || isEditMode;
  const isFloorplan = currentPage?.type === 'floorplan';
  const isCameras = currentPage?.type === 'cameras';

  return (
    <>
      <TopBar launcherOpen={launcherOpen} onToggleLauncher={onToggleLauncher} />
      <NavRail />
      <Launcher open={launcherOpen} onClose={onCloseLauncher} />

      {/* Sous la barre du haut et à droite du rail ; sur téléphone le rail
          passe en bas. Page plan : tout l'écran restant, le plan se lit
          d'un coup d'œil, sans défiler. */}
      <div
        className={cn(
          'pt-(--reserve-topbar) pl-3 pr-3 sm:pl-(--reserve-rail) sm:pr-6',
          isFloorplan
            ? 'h-dvh flex flex-col pb-24 sm:pb-6'
            : isCameras
              ? 'pb-24 sm:pb-6 lg:flex lg:h-dvh lg:flex-col'
              : 'pb-24 sm:pb-6 md:flex md:h-dvh md:flex-col'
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
        ) : isCameras ? (
          <WidgetErrorBoundary messageKey='common.panelUnavailable'>
            <Suspense fallback={null}>
              <CamerasView />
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
  );
}

/** Ce qui se pose par-dessus la page : écran de veille, luminosité, visite guidée. */
export function DesktopOverlays({
  cameraRequest,
  onOpenLauncher,
}: {
  cameraRequest: CameraLinkRequest | null;
  onOpenLauncher: () => void;
}) {
  return (
    <>
      <TabletCameraLink request={cameraRequest} />
      <IdleWatcher />
      <ScreensaverEntityWatcher />
      <ScreensaverPlanWatcher />
      <WallPanelOverlay onOpenLauncher={onOpenLauncher} />
      <BrightnessVeil />
      {/* Visite guidée — au premier lancement, puis à la demande. Elle montre le rail et la barre de la tablette. */}
      <TourHost />
    </>
  );
}
