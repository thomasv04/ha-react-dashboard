import { useEffect, useState } from 'react';
import { cameraLink } from '@/lib/phone-cameras';
import { HA_EVENT_TYPES } from '@/lib/ha-events';
import { useHAEvent } from '@/hooks/useHAEvent';

/**
 * Une demande d'ouverture : un objet neuf à chaque lien, même répété (la même notification touchée deux fois).
 * `ring` : on vient de sonner, le téléphone montre l'écran d'appel. `alert` : il sonne aussi (l'événement
 * `ha_dashboard_doorbell`) ; ouvert depuis la notification, c'est elle qui a sonné.
 */
export type CameraLinkRequest = { name: string; ring: boolean; alert?: boolean };

/**
 * La caméra que l'adresse demande d'ouvrir (`#camera=sonnette`, `#doorbell=sonnette`), à l'arrivée sur la
 * page puis à chaque changement de hash, ou que l'événement `ha_dashboard_doorbell` désigne. `usePageRouting`
 * efface ensuite le hash : il ne désigne pas une page.
 */
export function useCameraLink(): CameraLinkRequest | null {
  const [request, setRequest] = useState<CameraLinkRequest | null>(() => cameraLink(window.location.hash));
  useEffect(() => {
    const onHash = () => {
      const link = cameraLink(window.location.hash);
      if (link) setRequest(link);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useHAEvent<{ camera?: unknown }>(HA_EVENT_TYPES.doorbell, data => {
    if (typeof data?.camera === 'string' && data.camera) setRequest({ name: data.camera, ring: true, alert: true });
  });
  return request;
}
