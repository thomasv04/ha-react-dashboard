import { useDrag } from '@use-gesture/react';
import { Lock, MoveDiagonal, Settings, X } from 'lucide-react';
import type { GridWidget } from '@/context/DashboardLayoutContext';
import { useI18n } from '@/i18n';
import { tileSizes } from '@/lib/tile-sizes';
import { cn } from '@/lib/utils';

interface GridItemOverlayProps {
  label: string;
  widget: GridWidget;
  /** Appui sur le fond du calque : la tuile se déplace. */
  onDragStart: (widgetId: string, start: { clientX: number; clientY: number }) => void;
  onMoveKey: (widgetId: string, step: -1 | 1) => void;
  onResizeKey: (widgetId: string, dw: number, dh: number) => void;
  onConfigure: () => void;
  onSize: () => void;
  onRemove: () => void;
}

/** Les touches qui agissent sur l'élément qui a le focus clavier. Son bouton porte `group`. */
export function KeyHint({ keys, className }: { keys: string; className?: string }) {
  return (
    <span
      aria-hidden='true'
      className={cn(
        'pointer-events-none absolute hidden whitespace-nowrap rounded-[var(--ds-radius-pill)] bg-[var(--ds-ink)] px-3 py-1 text-center text-sm font-semibold text-[var(--ds-ground)] group-focus-visible:block',
        className
      )}
    >
      {keys}
    </span>
  );
}

/** Pas d'une flèche : [colonnes, rangées]. */
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const ROUND = 'flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--ds-surface-3)] text-[var(--ds-ink)]';

/** Appui prolongé, en ms, avant qu'une tuile se laisse saisir au doigt. */
const TOUCH_HOLD = 220;
/** Mouvement, en px, avant que le geste ne choisisse son axe pendant cet appui. */
const TOUCH_SLOP = 8;

/**
 * Calque d'édition d'une tuile, comme sur l'Echo Show : la card assombrie reste en
 * place sous un contour plein, ⚙ en haut à gauche, ✕ en haut à droite, la taille en
 * bas à gauche, et la poignée au centre. Le fond se saisit pour la déplacer ; les
 * boutons gardent leur geste pour eux.
 */
export function GridItemOverlay({
  label,
  widget,
  onDragStart,
  onMoveKey,
  onResizeKey,
  onConfigure,
  onSize,
  onRemove,
}: GridItemOverlayProps) {
  const id = widget.id;
  const { t } = useI18n();
  const keep = (e: React.PointerEvent) => e.stopPropagation();

  /**
   * À la souris, la tuile se saisit aussitôt. Au doigt, il faut la tenir un
   * instant — ou la tirer de côté : sans ça, poser le doigt pour faire défiler
   * le panneau déplacerait une tuile à chaque fois. `preventScroll` tranche :
   * avant `TOUCH_HOLD`, un geste vertical rend la main au défilement, un geste
   * horizontal saisit la tuile. Seul le départ compte ici, `dragSession` suit.
   */
  const bind = useDrag(({ first, xy: [clientX, clientY] }) => first && onDragStart(id, { clientX, clientY }), {
    preventScroll: TOUCH_HOLD,
    preventScrollAxis: 'y',
    axisThreshold: { touch: TOUCH_SLOP },
    // Les flèches ont leur propre geste, une place à la fois : pas celui, en pixels, de la bibliothèque.
    pointer: { keys: false },
  });

  // Une seule rangée (80 px) : deux lignes de boutons de 40 px n'y tiennent pas. Tout passe alors sur une ligne.
  const squat = widget.h === 1;

  const configure = (
    <button
      type='button'
      onPointerDown={keep}
      onClick={onConfigure}
      className={cn(ROUND, !squat && 'absolute left-2 top-2')}
      title={t('layout.configureWidget')}
      aria-label={t('layout.configureWidget')}
    >
      <Settings size={18} />
    </button>
  );

  if (widget.static) {
    return (
      <div className='absolute inset-0 z-10 flex items-center p-2'>
        {configure}
        <span className={cn(ROUND, 'absolute right-2 top-2')} title={label}>
          <Lock size={16} />
        </span>
      </div>
    );
  }

  /** Une flèche agit d'un pas, sans faire défiler le panneau. */
  const onArrow = (act: (dw: number, dh: number) => void) => (e: React.KeyboardEvent) => {
    const step = ARROWS[e.key];
    if (!step) return;
    e.preventDefault();
    act(...step);
  };

  const size = tileSizes(widget).find(s => s.w === widget.w && s.h === widget.h)!;
  const sizeText = size.name === 'custom' ? `${size.w}×${size.h}` : t(`layout.sizes.${size.name}`);
  const bars = (
    <svg
      width='32'
      height='14'
      viewBox='0 0 32 14'
      aria-hidden='true'
      className={cn('pointer-events-none', squat ? 'mx-auto min-w-0' : 'absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2')}
    >
      <path d='M0 2h32M0 12h32' stroke='currentColor' strokeWidth='4' />
    </svg>
  );

  // `touch-pan-y` : le navigateur tranche entre défilement et glisser-déposer au
  // premier mouvement du doigt, avant que notre appui prolongé n'ait pu parler.
  // Un geste horizontal sur une tuile ne doit donc pas faire glisser le plateau
  // (il le fait en lecture) : il appartient au déplacement de la tuile.
  return (
    <div
      {...bind()}
      data-tile-overlay
      title={`${t('layout.panel.moveTile')} : ${label}`}
      className={cn(
        'absolute inset-0 z-10 flex cursor-grab touch-pan-y select-none rounded-[var(--ds-radius-lg)] bg-[color-mix(in_srgb,var(--ds-ground)_50%,transparent)] text-[var(--ds-ink)] outline-3 outline-solid outline-[var(--ds-ink)] active:cursor-grabbing',
        squat && 'items-center gap-2 p-2'
      )}
    >
      {/* Le fond du calque se saisit à la souris ; au clavier, c'est ce bouton, sous les autres. */}
      <button
        type='button'
        data-move-tile
        aria-label={`${t('layout.panel.moveTile')} : ${label}`}
        aria-keyshortcuts='ArrowLeft ArrowRight ArrowUp ArrowDown'
        onKeyDown={onArrow((dw, dh) => onMoveKey(id, dw + dh < 0 ? -1 : 1))}
        className='group pointer-events-none absolute inset-0'
        style={{ borderRadius: 'var(--ds-radius-lg)', outlineOffset: -6 }}
      >
        <KeyHint
          keys='← →'
          className={squat ? 'left-2 top-1/2 -translate-y-1/2' : 'left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2'}
        />
      </button>
      {configure}
      <button
        type='button'
        onPointerDown={keep}
        onClick={onSize}
        onKeyDown={onArrow((dw, dh) => onResizeKey(id, dw, dh))}
        aria-haspopup='dialog'
        aria-keyshortcuts='ArrowLeft ArrowRight ArrowUp ArrowDown'
        aria-label={`${t('layout.changeSize')} : ${sizeText}`}
        title={t('layout.changeSize')}
        // Une seule case : la place de deux boutons, régler et retirer. La taille reste dans les réglages.
        className={cn(ROUND, 'group', squat ? widget.w === 1 && 'hidden' : 'absolute bottom-2 left-2')}
      >
        <MoveDiagonal size={18} />
        <KeyHint keys='← → ↑ ↓' className='bottom-0 left-full z-10 ml-2' />
      </button>
      {bars}
      <button
        type='button'
        onPointerDown={keep}
        onClick={onRemove}
        className={cn(ROUND, !squat && 'absolute right-2 top-2')}
        title={t('layout.removeWidget')}
        aria-label={t('layout.removeWidget')}
      >
        <X size={20} strokeWidth={2.5} />
      </button>
    </div>
  );
}
