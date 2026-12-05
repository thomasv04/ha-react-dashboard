import { useEffect, useState } from 'react';
import { cameraLink } from '@/lib/phone-cameras';

/** Une demande d'ouverture : un objet neuf à chaque lien, même répété (la même notification touchée deux fois). */
export type CameraLinkRequest = { name: string };

/**
 * La caméra que l'adresse demande d'ouvrir (`#camera=sonnette`), à l'arrivée
 * sur la page puis à chaque changement de hash. `usePageRouting` efface ensuite
 * le hash : il ne désigne pas une page.
 */
export function useCameraLink(): CameraLinkRequest | null {
  const [request, setRequest] = useState<CameraLinkRequest | null>(() => {
    const name = cameraLink(window.location.hash);
    return name ? { name } : null;
  });
  useEffect(() => {
    const onHash = () => {
      const name = cameraLink(window.location.hash);
      if (name) setRequest({ name });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return request;
}
