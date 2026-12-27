import { useEffect } from 'react';

const isClipped = (el: HTMLElement) => {
  const { textOverflow, webkitLineClamp } = getComputedStyle(el);
  if (textOverflow !== 'ellipsis' && !(Number(webkitLineClamp) > 0)) return false;
  return el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1;
};

/** Pose en `title` le texte entier de l'élément survolé quand des points de suspension le raccourcissent. */
export function revealClippedText(path: EventTarget[]) {
  // Le survol peut viser un `span` du nom : c'est son parent, tout près, qui le raccourcit.
  for (const el of path.slice(0, 3)) {
    if (!(el instanceof HTMLElement)) return;
    const ours = el.dataset.fullText !== undefined;
    if (el.title && !ours) return;
    if (isClipped(el)) {
      el.title = el.textContent ?? '';
      el.dataset.fullText = '';
      return;
    }
    if (ours) {
      el.removeAttribute('title');
      delete el.dataset.fullText;
    }
  }
}

/**
 * À la souris, un nom raccourci se lit en entier dans une bulle : un seul écouteur pour toute
 * l'interface plutôt qu'un `title` par card. Au doigt, c'est la fiche de l'appareil qui le montre.
 */
export function useFullTextTitle() {
  useEffect(() => {
    // `composedPath` : la carte Lovelace vit dans un shadow DOM, où `target` serait l'hôte.
    const over = (e: PointerEvent) => revealClippedText(e.composedPath());
    document.addEventListener('pointerover', over);
    return () => document.removeEventListener('pointerover', over);
  }, []);
}
