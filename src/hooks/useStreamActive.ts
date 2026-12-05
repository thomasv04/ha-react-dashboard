import { useEffect, useState, type RefObject } from 'react';

/**
 * Vrai quand l'élément mérite de consommer de la bande passante : visible à
 * l'écran **et** page au premier plan.
 *
 * Un flux caméra est une connexion HTTP continue. Sans ce garde-fou il tourne
 * aussi quand la card est défilée hors champ, quand l'économiseur d'écran du
 * panneau mural est actif ou quand l'onglet passe en arrière-plan — soit
 * l'essentiel du temps, sur une tablette allumée en permanence.
 *
 * La coupure attend `STREAM_GRACE_MS` ; la reprise est immédiate.
 *
 * `rootMargin` généreux : on relance un peu avant que la card entre dans le
 * champ, pour qu'elle soit déjà en image quand elle arrive.
 */
export function useStreamActive(ref: RefObject<HTMLElement | null>, enabled = true): boolean {
  const [onScreen, setOnScreen] = useState(false);
  const [pageVisible, setPageVisible] = useState(() => (typeof document === 'undefined' ? true : !document.hidden));

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    // `IntersectionObserver` absent (WebView ancienne) : on ne dégrade pas le
    // fonctionnement, on considère la card visible.
    if (typeof IntersectionObserver === 'undefined') {
      setOnScreen(true);
      return;
    }
    const obs = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { rootMargin: '200px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [ref, enabled]);

  useEffect(() => {
    const onChange = () => setPageVisible(!document.hidden);
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  // Délai de grâce avant de couper : une disparition brève — rotation du téléphone, passage en plein
  // écran, vue Lovelace que Home Assistant reconstruit et qui détache l'arbre un instant — relançait
  // tout le flux, soit plusieurs secondes d'écran noir pour une caméra déjà à l'image.
  const wanted = enabled && onScreen && pageVisible;
  const [active, setActive] = useState(wanted);
  // La reprise se décide au rendu, sans attendre un effet ; seule la coupure attend.
  if (wanted && !active) setActive(true);
  useEffect(() => {
    if (wanted || !active) return;
    const id = setTimeout(() => setActive(false), STREAM_GRACE_MS);
    return () => clearTimeout(id);
  }, [wanted, active]);

  return enabled && active;
}

/** Combien de temps un flux sorti du champ continue avant d'être coupé. */
export const STREAM_GRACE_MS = 10_000;
