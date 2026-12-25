import { useRef, useState, type ReactNode } from 'react';
import { clamp } from '@/lib/utils';

/**
 * Zoom à deux doigts (jusqu'à ×5) et déplacement à un doigt une fois zoomé ;
 * double appui pour revenir. `touch-none` : le navigateur ne zoome pas la page.
 * `resetKey` : une autre image (direct ↔ clip) repart sans zoom. `rotated` : la
 * vue a tourné d'un quart de tour, un glissé vers la droite la fait descendre.
 */
export function ZoomPan({ resetKey, rotated, children }: { resetKey: unknown; rotated: boolean; children: ReactNode }) {
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ dist: number; scale: number } | null>(null);
  const lastTap = useRef(0);
  const boxRef = useRef<HTMLDivElement>(null);
  // L'image ne quitte jamais le cadre : au plus, son bord touche celui du cadre. Tailles locales
  // (`offset*`), comme le déplacement : vraies aussi dans la vue tournée.
  type View = typeof view;
  const bound = (v: View): View => {
    const el = boxRef.current;
    if (!el) return v;
    const mx = ((v.scale - 1) * el.offsetWidth) / (2 * v.scale);
    const my = ((v.scale - 1) * el.offsetHeight) / (2 * v.scale);
    return { ...v, x: clamp(v.x, -mx, mx), y: clamp(v.y, -my, my) };
  };
  const [key, setKey] = useState(resetKey);
  if (key !== resetKey) {
    setKey(resetKey);
    setView({ scale: 1, x: 0, y: 0 });
  }

  const onDown = (e: React.PointerEvent) => {
    // Garder le doigt même s'il sort de l'image ; un pointeur déjà levé fait lever l'appel.
    try {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    } catch {
      /* rien à capturer */
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      start.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: view.scale };
    } else if (Date.now() - lastTap.current < 300) {
      setView({ scale: 1, x: 0, y: 0 });
    }
    lastTap.current = Date.now();
  };
  const onMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && start.current) {
      const [a, b] = [...pointers.current.values()];
      const scale = clamp((start.current.scale * Math.hypot(a.x - b.x, a.y - b.y)) / start.current.dist, 1, 5);
      setView(v => bound({ ...v, scale }));
    } else if (pointers.current.size === 1 && view.scale > 1) {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      const [lx, ly] = rotated ? [dy, -dx] : [dx, dy];
      setView(v => bound({ ...v, x: v.x + lx / v.scale, y: v.y + ly / v.scale }));
    }
  };
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) start.current = null;
  };

  return (
    <div
      ref={boxRef}
      className='size-full touch-none'
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <div className='size-full' style={{ transform: `scale(${view.scale}) translate(${view.x}px, ${view.y}px)` }}>
        {children}
      </div>
    </div>
  );
}
