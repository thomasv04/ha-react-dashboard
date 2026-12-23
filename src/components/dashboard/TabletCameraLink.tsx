import { useEffect } from 'react';
import { useHass } from '@hakit/core';
import { useMoreInfo } from '@/context/MoreInfoContext';
import { useTheme } from '@/context/ThemeContext';
import { useWallPanel } from '@/context/WallPanelContext';
import type { CameraLinkRequest } from '@/hooks/useCameraLink';
import { findCamera } from '@/lib/phone-cameras';
import { playSound } from '@/lib/sounds';

/** Les demandes déjà suivies : une caméra qui disparaît puis revient (Frigate relancé) ne les rejoue pas. */
const handledRequests = new WeakSet<CameraLinkRequest>();

/**
 * Tablette : un lien `#camera=…` ouvre la fiche de la caméra, son direct en grand. Quand on sonne
 * (`ha_dashboard_doorbell`), l'écran de veille se lève et la tablette sonne une fois, si elle est réglée
 * pour sonner.
 */
export function TabletCameraLink({ request }: { request: CameraLinkRequest | null }) {
  const { openMoreInfo } = useMoreInfo();
  const { isActive, deactivate } = useWallPanel();
  const { behaviourSettings } = useTheme();
  const camera = useHass(s => (request ? findCamera(s.entities, request.name) : undefined));
  useEffect(() => {
    if (!request || handledRequests.has(request)) return;
    // Un lien attend que les entités soient là. Un coup de sonnette, non : caméra hors ligne, il sonnerait à son retour.
    if (!camera && !request.alert) return;
    handledRequests.add(request);
    if (request.alert) {
      if (isActive) deactivate();
      if (behaviourSettings.doorbellAlert === 'ring') playSound('chime');
    }
    if (camera) openMoreInfo(camera, 'camera', camera);
  }, [request, camera, isActive, deactivate, behaviourSettings.doorbellAlert, openMoreInfo]);
  return null;
}
