import { useEffect, useLayoutEffect, useRef } from 'react';
import { useIsPhone } from '@/hooks/useIsMobile';

/** La clé posée dans `history.state` : combien d'écrans sont ouverts à cette entrée de l'historique. */
const KEY = 'hrdBack';

/** Les écrans ouverts les uns au-dessus des autres, du plus ancien au plus récent. */
const stack: { close: () => void }[] = [];

const depthOf = (state: unknown) => {
  const depth = state && typeof state === 'object' ? (state as Record<string, unknown>)[KEY] : undefined;
  return typeof depth === 'number' ? depth : 0;
};

/**
 * Le retour qu'un écran fermé au bouton doit faire, remis à la fin du geste : si
 * un autre écran s'ouvre dans le même geste (Menu → Paramètres), il reprend
 * l'entrée au lieu d'en poser une. Chrome viserait sinon l'entrée d'avant le
 * geste et refermerait aussitôt le nouvel écran.
 */
let pendingBacks = 0;
let backTimer: ReturnType<typeof setTimeout> | undefined;

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  // Rechargée écran ouvert, la page garde `hrdBack` dans `history.state` alors que la pile repart
  // vide : l'entrée courante redevient la base, sinon le premier retour ne fermerait rien.
  if (depthOf(history.state) > 0) history.replaceState({ ...(history.state as object), [KEY]: 0 }, '');
  // Le retour (geste Android, bouton du navigateur) ramène à une entrée moins profonde : on ferme
  // les écrans de trop, le plus récent d'abord.
  window.addEventListener('popstate', e => {
    const depth = depthOf(e.state);
    while (stack.length > depth) stack.pop()!.close();
  });
}

/**
 * Sur le téléphone, le retour ferme l'écran ouvert au lieu de quitter l'appli :
 * tant que `open` est vrai, une entrée d'historique (même adresse) le
 * représente, et le retour appelle `onClose`. Fermé autrement (bouton,
 * Échap), l'écran retire son entrée.
 *
 * L'état d'historique existant est gardé : Home Assistant y range le sien
 * quand le dashboard est une vue Lovelace.
 */
export function useBackClose(open: boolean, onClose: () => void) {
  const phone = useIsPhone();
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!open || !phone) return;
    listen();
    const entry = { close: () => closeRef.current() };
    stack.push(entry);
    const state: unknown = history.state;
    const next = { ...(state && typeof state === 'object' ? state : {}), [KEY]: stack.length };
    if (pendingBacks > 0) {
      // shortcut: plusieurs écrans fermés dans le même geste laissent leurs autres entrées ; un retour
      // de plus les passe. Rare (fermer deux écrans d'un coup puis en ouvrir un).
      clearTimeout(backTimer);
      pendingBacks = 0;
      history.replaceState(next, '');
    } else history.pushState(next, '');
    return () => {
      const i = stack.indexOf(entry);
      // Fermé par le retour : son entrée est déjà partie.
      if (i < 0) return;
      // shortcut: une entrée qui n'est plus au sommet (une page ouverte par-dessus a posé son hash)
      // reste dans l'historique ; un retour de plus la passe. À reprendre si ça gêne à l'usage.
      const onTop = i === stack.length - 1 && depthOf(history.state) - pendingBacks === stack.length;
      stack.splice(i, 1);
      if (!onTop) return;
      pendingBacks++;
      clearTimeout(backTimer);
      backTimer = setTimeout(() => {
        const n = pendingBacks;
        pendingBacks = 0;
        history.go(-n);
      });
    };
  }, [open, phone]);
}
