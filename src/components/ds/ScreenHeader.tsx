import { useI18n } from '@/i18n';
import { pullDown } from '@/lib/pull-down';

/** Distance, en px, à tirer vers le bas pour refermer l'écran. */
const PULL = 60;

/** Tête d'un écran plein, comme sur l'Echo Show : une barre à tirer — ou à toucher — pour revenir, le titre au centre. */
export function ScreenHeader({ title, onClose }: { title: string; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <header className='flex shrink-0 touch-none select-none flex-col items-center' onPointerDown={e => pullDown(e, PULL, onClose)}>
      <button
        type='button'
        onClick={onClose}
        aria-label={t('common.close')}
        title={t('common.close')}
        className='flex h-11 w-40 items-center justify-center'
      >
        <span aria-hidden='true' className='h-1.5 w-16 rounded-full bg-[var(--ds-ink)]' />
      </button>
      <h1 className='text-xl font-semibold'>{title}</h1>
    </header>
  );
}
