import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useBackClose } from '@/hooks/useBackClose';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { DURATION_FAST } from '@/lib/motion-tokens';
import { useI18n } from '@/i18n';
import { tileSizes, type TileSize } from '@/lib/tile-sizes';
import type { GridWidget } from '@/context/DashboardLayoutContext';
import { cn } from '@/lib/utils';

/** Les tailles nommées d'une tuile, en bas de l'écran comme sur l'Echo Show : un appui la redimensionne et referme. */
export function TileSizeSheet({
  open,
  onClose,
  widget,
  cols,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  widget: GridWidget;
  /** Largeur du panneau : une taille qui n'y tient pas reste grisée. */
  cols: number;
  onPick: (size: TileSize) => void;
}) {
  const { t } = useI18n();
  const dialogRef = useDialogFocus();
  useBackClose(open, onClose);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const isCurrent = (s: TileSize) => s.w === widget.w && s.h === widget.h;
  const sizes = tileSizes(widget);
  const tooWide = sizes.find(s => s.w > cols && !isCurrent(s));

  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key='size-backdrop'
            data-overlay
            className='fixed inset-0 z-[60] bg-black/40'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: DURATION_FAST }}
            onClick={onClose}
          />
          <motion.section
            key='size-sheet'
            ref={dialogRef}
            tabIndex={-1}
            role='dialog'
            aria-modal='true'
            aria-labelledby='tile-size-title'
            className='fixed inset-x-4 bottom-6 z-[61] mx-auto flex max-w-[640px] flex-col gap-4 rounded-[var(--ds-radius-2xl)] bg-[var(--ds-sheet)] p-6 text-[var(--ds-ink)] shadow-[var(--ds-shadow-sheet)] outline-none'
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ duration: DURATION_FAST }}
          >
            <h2 id='tile-size-title' className='text-xl font-bold'>
              {t('layout.sizePrompt')}
            </h2>
            <div className='flex flex-wrap gap-2'>
              {sizes.map(s => (
                <button
                  key={s.name}
                  type='button'
                  aria-pressed={isCurrent(s)}
                  disabled={isCurrent(s) || s.w > cols}
                  title={t('layout.sizeCells', { w: s.w, h: s.h })}
                  onClick={() => {
                    onPick(s);
                    onClose();
                  }}
                  className={cn(
                    'flex h-12 min-w-28 items-center justify-center rounded-full px-6 text-base font-semibold',
                    isCurrent(s) || s.w > cols
                      ? 'bg-[var(--ds-sheet-section)] text-[var(--ds-ink-muted)]'
                      : 'bg-[var(--ds-ink)] text-[var(--ds-ground)]'
                  )}
                >
                  {t(`layout.sizes.${s.name}`)}
                </button>
              ))}
            </div>
            {tooWide && (
              <p className='text-sm text-[var(--ds-ink-muted)]'>
                {t('layout.sizeTooWide', { name: t(`layout.sizes.${tooWide.name}`), w: tooWide.w, cols })}
              </p>
            )}
          </motion.section>
        </>
      )}
    </AnimatePresence>,
    document.body
  );
}
