import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { useBackClose } from '@/hooks/useBackClose';
import { tabbable, useDialogFocus } from '@/hooks/useDialogFocus';
import { clamp } from '@/lib/utils';

export interface PopMenuItem {
  label: string;
  Icon: LucideIcon;
  onSelect: () => void;
  disabled?: boolean;
  /** L'action demande un second appui : le menu reste ouvert. */
  keepOpen?: boolean;
}

/** Écart au bord de l'écran et à l'ancre. */
const EDGE = 16;
const GAP = 12;

/**
 * Le menu d'un appui long, comme sur l'Echo Show : des blocs d'actions, posés à
 * côté de `anchor` (`side`) ou dessous (`below`), sans jamais sortir de l'écran.
 */
export function PopMenu({
  anchor,
  place = 'side',
  label,
  groups,
  onClose,
}: {
  /** `null` : fermé. */
  anchor: DOMRect | null;
  place?: 'side' | 'below';
  label: string;
  groups: PopMenuItem[][];
  onClose: () => void;
}) {
  return createPortal(
    <AnimatePresence>
      {anchor && <Menu key='menu' anchor={anchor} place={place} label={label} groups={groups} onClose={onClose} />}
    </AnimatePresence>,
    document.body
  );
}

function Menu({
  anchor,
  place,
  label,
  groups,
  onClose,
}: {
  anchor: DOMRect;
  place: 'side' | 'below';
  label: string;
  groups: PopMenuItem[][];
  onClose: () => void;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const hold = useDialogFocus();
  const setBox = useCallback(
    (node: HTMLDivElement | null) => {
      boxRef.current = node;
      hold(node);
    },
    [hold]
  );
  useBackClose(true, onClose);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    // `offset*` : la taille sans l'échelle de l'animation d'entrée.
    const { offsetWidth: w, offsetHeight: h } = box;
    const right = anchor.right + GAP;
    const left = place === 'below' ? anchor.right - w : right + w + EDGE <= window.innerWidth ? right : anchor.left - GAP - w;
    const top = place === 'below' ? anchor.bottom + GAP : anchor.top;
    setAt({
      left: clamp(left, EDGE, Math.max(EDGE, window.innerWidth - w - EDGE)),
      top: clamp(top, EDGE, Math.max(EDGE, window.innerHeight - h - EDGE)),
    });
  }, [anchor, place]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      return onClose();
    }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step || !boxRef.current) return;
    e.preventDefault();
    const items = tabbable(boxRef.current);
    const i = items.indexOf(e.target as HTMLElement);
    items[(Math.max(i, step < 0 ? 0 : -1) + step + items.length) % items.length]?.focus();
  };

  return (
    <>
      <div data-overlay className='fixed inset-0 z-[70]' onClick={onClose} onContextMenu={e => e.preventDefault()} />
      <motion.div
        ref={setBox}
        role='menu'
        tabIndex={-1}
        aria-label={label}
        onKeyDown={onKeyDown}
        className='fixed z-[71] flex max-h-[calc(100dvh-32px)] min-w-56 max-w-[calc(100vw-32px)] flex-col gap-2 overflow-y-auto rounded-[var(--ds-radius-xl)] bg-[var(--ds-surface-1)] p-2 text-[var(--ds-ink)] shadow-[var(--ds-shadow-sheet)] outline-none'
        style={at ?? { left: 0, top: 0 }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: 0.1 } }}
        exit={{ opacity: 0, transition: { duration: 0.2 } }}
      >
        {groups.map((items, i) => (
          <div
            key={i}
            role='group'
            className='flex shrink-0 flex-col divide-y divide-[color-mix(in_srgb,var(--ds-ink)_16%,transparent)] overflow-hidden rounded-[var(--ds-radius-md)] bg-[var(--ds-surface-3)]'
          >
            {items.map(({ label: text, Icon, onSelect, disabled, keepOpen }) => (
              <button
                key={text}
                type='button'
                role='menuitem'
                disabled={disabled}
                onClick={() => {
                  if (!keepOpen) onClose();
                  onSelect();
                }}
                className='flex min-h-12 items-center gap-3 px-4 text-left text-base font-semibold -outline-offset-2 active:bg-[color-mix(in_srgb,var(--ds-ink)_12%,transparent)] disabled:opacity-40'
              >
                <Icon size={18} aria-hidden='true' className='shrink-0' />
                {text}
              </button>
            ))}
          </div>
        ))}
      </motion.div>
    </>
  );
}
