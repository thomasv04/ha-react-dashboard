import { useEffect, useState } from 'react';
import { TEXT_SCALE } from '@/lib/panel-grid';

const MOBILE_BREAKPOINT = 640; // Tailwind sm

export function useIsMobile(breakpoint = MOBILE_BREAKPOINT) {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < breakpoint * TEXT_SCALE);

  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth < breakpoint * TEXT_SCALE);
    // Absent de jsdom (tests) : la largeur lue au montage suffit alors.
    const mq = window.matchMedia?.(`(max-width: ${breakpoint * TEXT_SCALE - 1}px)`);
    mq?.addEventListener('change', handler);
    return () => mq?.removeEventListener('change', handler);
  }, [breakpoint]);

  return isMobile;
}

/** Téléphone : étroit, ou couché. Même requête que la variante `phone:` (index.css), en `rem` pour suivre le texte agrandi. */
export const PHONE_QUERY = '(max-width: 39.9375rem), (max-height: 31.1875rem)';

/** La même question hors d'un composant, à un instant donné. */
export const matchesPhone = () => !!window.matchMedia?.(PHONE_QUERY).matches;

/**
 * Le dashboard est-il sur un téléphone ? Par la plus petite dimension et non la
 * largeur seule : couché pour le plein écran d'une caméra, un téléphone dépasse
 * 640 px de large, et l'appli ne doit pas basculer sur l'interface tablette.
 */
export function useIsPhone() {
  const [phone, setPhone] = useState(matchesPhone);
  useEffect(() => {
    const mq = window.matchMedia?.(PHONE_QUERY);
    if (!mq) return;
    const onChange = () => setPhone(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return phone;
}
