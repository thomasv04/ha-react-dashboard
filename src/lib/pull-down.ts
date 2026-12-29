import type { PointerEvent as ReactPointerEvent } from 'react';

/** À brancher sur `onPointerDown` : appelle `done` quand le doigt a glissé de `distance` px vers le bas. */
export function pullDown(e: ReactPointerEvent, distance: number, done: () => void) {
  const startY = e.clientY;
  const onMove = (m: PointerEvent) => {
    if (m.clientY - startY < distance) return;
    stop();
    done();
  };
  const stop = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('pointercancel', stop);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}
