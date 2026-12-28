import { useEffect, useRef, useState } from 'react';

/**
 * Le plein écran d'un élément : celui du navigateur, ou `full` seul là où il
 * est refusé — l'élément se pose alors lui-même sur tout l'écran.
 * `landscape` : le téléphone se verrouille en paysage.
 */
export function useFullscreen<T extends HTMLElement>({ landscape = false }: { landscape?: boolean } = {}) {
  const [full, setFull] = useState(false);
  const boxRef = useRef<T>(null);
  const wanted = useRef(false);
  const enterFull = async () => {
    wanted.current = true;
    setFull(true);
    try {
      await boxRef.current?.requestFullscreen?.();
      // Sortie demandée pendant que le navigateur entrait en plein écran.
      if (!wanted.current) return exitFull();
      if (landscape) await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape');
    } catch {
      /* refusé ou non pris en charge : la feuille de style prend le relais */
    }
  };
  const exitFull = () => {
    wanted.current = false;
    setFull(false);
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
  };
  // Sortie par le geste retour ou Échap : le plein écran natif se ferme seul.
  useEffect(() => {
    const onChange = () => !document.fullscreenElement && setFull(false);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  // Échap quitte le plein écran sans refermer aussi la fiche qui le porte.
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      exitFull();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [full]);

  return { full, boxRef, enterFull, exitFull };
}
