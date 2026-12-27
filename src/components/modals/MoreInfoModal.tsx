import { Suspense, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { DURATION_FAST, DURATION_NORMAL, EASE_OUT } from '@/lib/motion-tokens';
import { X, Loader2 } from 'lucide-react';
import { useHass } from '@hakit/core';
import { friendlyName } from '@/lib/ha-service';
import { useMoreInfo } from '@/context/MoreInfoContext';
import { MoreInfoReadyContext } from '@/context/MoreInfoReadyContext';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { useIsPhone } from '@/hooks/useIsMobile';
import { MORE_INFO_APPS, MORE_INFO_COMPONENTS, MORE_INFO_FULLSCREEN, MORE_INFO_WIDE } from './more-info-registry';
import { useBackClose } from '@/hooks/useBackClose';
import { useDialogFocus } from '@/hooks/useDialogFocus';

/**
 * Le panneau d'appareil de l'Echo Show : une feuille qui glisse depuis la
 * droite, haute comme l'écran, le reste de la page visible à côté. Au
 * téléphone, tout l'écran, sur le fond de l'appli comme les feuilles.
 */
export function MoreInfoModal() {
  const { t } = useI18n();
  const { state, closeMoreInfo } = useMoreInfo();
  useBackClose(!!state, closeMoreInfo);
  const [contentReady, setContentReady] = useState(false);
  const phone = useIsPhone();
  const dialogRef = useDialogFocus();
  const name = useHass(s => (state ? friendlyName(s.entities?.[state.entityId]) : undefined));

  // Reset contentReady when modal closes
  useEffect(() => {
    if (!state) setContentReady(false);
  }, [state]);

  const app = !!state && MORE_INFO_APPS.has(state.widgetType);

  return (
    <AnimatePresence onExitComplete={() => setContentReady(false)}>
      {state && MORE_INFO_COMPONENTS[state.widgetType] && (
        <motion.div
          key='more-info-overlay'
          data-overlay
          className='fixed inset-0 z-50 bg-black/40'
          onClick={closeMoreInfo}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          {/* Les applis plein écran (Musique, lecteur) partagent une seule surface : passer de l'une à
              l'autre se fait sur place, comme une navigation, au lieu de rejouer la glissade d'une fiche. */}
          <motion.div
            key={app ? 'app' : state.widgetId}
            data-testid='more-info-modal'
            ref={dialogRef}
            tabIndex={-1}
            role='dialog'
            aria-modal='true'
            aria-label={name}
            className={cn(
              'absolute flex flex-col overflow-hidden outline-none text-[var(--ds-ink)] shadow-[var(--ds-shadow-sheet)]',
              app
                ? 'inset-0 bg-[var(--ds-ground)]'
                : phone
                  ? 'inset-0 bg-[var(--ds-ground)] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] [--ds-sheet-section:var(--ds-surface-2)]'
                  : MORE_INFO_FULLSCREEN.has(state.widgetType)
                    ? 'inset-4 rounded-[var(--ds-radius-2xl)] bg-[var(--ds-sheet)] sm:inset-8'
                    : cn(
                        'bottom-4 right-4 top-4 rounded-[var(--ds-radius-2xl)] bg-[var(--ds-sheet)] sm:bottom-10 sm:top-10',
                        MORE_INFO_WIDE.has(state.widgetType)
                          ? 'w-[min(calc(100vw-4rem),92.5rem)] xl:right-12'
                          : 'w-[min(calc(100vw-2rem),35rem)] sm:right-12'
                      )
            )}
            onClick={e => e.stopPropagation()}
            initial={app ? { opacity: 0, scale: 0.985 } : { x: '110%' }}
            animate={app ? { opacity: 1, scale: 1 } : { x: 0 }}
            exit={app ? { opacity: 0, scale: 0.985 } : { x: '110%', transition: { duration: DURATION_FAST, ease: EASE_OUT } }}
            transition={app ? { duration: 0.2, ease: 'easeOut' } : { duration: DURATION_NORMAL, ease: EASE_OUT }}
            onAnimationComplete={() => setContentReady(true)}
          >
            {!MORE_INFO_APPS.has(state.widgetType) && (
              <button
                onClick={closeMoreInfo}
                aria-label={t('common.close')}
                title={t('common.close')}
                className={cn(
                  'absolute z-10 flex size-11 items-center justify-center rounded-full bg-[var(--ds-surface-3)]',
                  phone ? 'right-4 top-[calc(env(safe-area-inset-top)+16px)] bg-[var(--ds-surface-2)]' : 'right-6 top-6'
                )}
              >
                <X size={18} strokeWidth={2.5} />
              </button>
            )}

            <div
              className={cn(
                'flex-1 overflow-y-auto overflow-x-hidden pt-4',
                MORE_INFO_APPS.has(state.widgetType) && '[scrollbar-width:none]'
              )}
              style={{ overscrollBehavior: 'contain' }}
            >
              <MoreInfoReadyContext.Provider value={contentReady}>
                <Suspense
                  fallback={
                    <div className='flex min-h-[400px] items-center justify-center'>
                      <Loader2 size={28} className='animate-spin text-[var(--ds-ink-muted)]' />
                    </div>
                  }
                >
                  {(() => {
                    const Content = MORE_INFO_COMPONENTS[state.widgetType];
                    return <Content entityId={state.entityId} widgetId={state.widgetId} />;
                  })()}
                </Suspense>
              </MoreInfoReadyContext.Provider>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
