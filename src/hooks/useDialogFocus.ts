import { useCallback, useRef } from 'react';

const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** L'élément qui a le focus, y compris dans la shadow root du mode carte. */
const focusedIn = (node: Node) => (node.getRootNode() as Document | ShadowRoot).activeElement as HTMLElement | null;

/** Ce que Tab peut atteindre : ni désactivé, ni masqué. */
const tabbable = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => !el.matches(':disabled') && el.checkVisibility?.() !== false);

function hold(dialog: HTMLElement) {
  const root = dialog.getRootNode() as Document | ShadowRoot;
  const opener = focusedIn(dialog);
  if (!dialog.contains(opener)) dialog.focus({ preventScroll: true });

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const items = tabbable(dialog);
    const current = focusedIn(dialog);
    if (items.length === 0) return e.preventDefault();
    const last = items[items.length - 1];
    if (e.shiftKey ? current === items[0] || current === dialog : current === last) {
      e.preventDefault();
      (e.shiftKey ? last : items[0]).focus();
    }
  };
  dialog.addEventListener('keydown', onKeyDown);

  return () => {
    dialog.removeEventListener('keydown', onKeyDown);
    // Le focus est resté dans la fenêtre qui part : il retourne là d'où il venait. Ailleurs, on n'y touche pas.
    const current = document.activeElement;
    const lost = !current || current === document.body || !current.isConnected || dialog.contains(focusedIn(dialog));
    if (!lost || !opener) return;
    const back = opener.isConnected && !dialog.contains(opener) ? opener : root.querySelector<HTMLElement>('[data-focus-return]');
    back?.focus({ preventScroll: true });
  };
}

/**
 * Le focus clavier d'une fenêtre : il y entre à l'ouverture, Tab y tourne en
 * rond, et il revient à la fermeture sur l'élément qui l'a ouverte. Sans ça, il
 * restait sur la carte masquée derrière la fiche. À poser en `ref`, avec
 * `tabIndex={-1}` et `outline-none`, sur l'élément `role='dialog'`.
 *
 * Ouverte depuis le lanceur, qui se referme aussitôt, elle rend le focus au
 * bouton marqué `data-focus-return`. Un champ à activer d'office le fait dans un
 * `useEffect` : avec `autoFocus`, il passerait avant que l'on note d'où l'on vient.
 */
export function useDialogFocus() {
  const release = useRef<(() => void) | null>(null);
  return useCallback((node: HTMLElement | null) => {
    release.current?.();
    release.current = node ? hold(node) : null;
  }, []);
}
