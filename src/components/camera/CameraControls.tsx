import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import type { CameraPlayback } from './useCameraPlayback';

/** Précédent, pause, suivant. `compact` : à côté de la frise du grand écran. */
export function CameraControls({ playback, compact = false }: { playback: CameraPlayback; compact?: boolean }) {
  const { t } = useI18n();
  const { selected, at, live, noVideo, older, newer, paused, select } = playback;
  const side = cn(
    'flex shrink-0 items-center justify-center rounded-full bg-[var(--ds-surface-2)] disabled:opacity-40',
    compact ? 'size-11' : 'size-[52px]'
  );
  return (
    <div className={cn('flex shrink-0 items-center justify-center', compact ? 'gap-2' : 'mt-4 gap-6')}>
      <button
        onClick={() => older && select(older.id)}
        disabled={!older}
        aria-label={t('layout.phone.cameras.previous')}
        title={t('layout.phone.cameras.previous')}
        className={side}
      >
        <SkipBack size={20} aria-hidden='true' className='fill-current' />
      </button>
      {/* Le direct ne se met pas en pause : le bouton s'efface, sa place reste pour ne rien décaler. */}
      <button
        onClick={playback.togglePlay}
        disabled={!selected?.has_clip && at === null}
        aria-hidden={live || noVideo || undefined}
        aria-label={t(paused ? 'widgets.media_player.play' : 'widgets.media_player.pause')}
        className={cn(
          'flex shrink-0 items-center justify-center rounded-full bg-[var(--ds-ink)] text-[var(--ds-ground)] disabled:opacity-40',
          compact ? 'size-[52px]' : 'size-16',
          (live || noVideo) && 'invisible'
        )}
      >
        {paused ? (
          // Correction optique : le triangle paraît décalé à gauche.
          <Play size={compact ? 22 : 26} aria-hidden='true' className='ml-0.5 fill-current' />
        ) : (
          <Pause size={compact ? 22 : 26} strokeWidth={3} aria-hidden='true' />
        )}
      </button>
      <button
        onClick={() => newer !== undefined && select(newer)}
        disabled={newer === undefined}
        aria-label={t('layout.phone.cameras.next')}
        title={t('layout.phone.cameras.next')}
        className={side}
      >
        <SkipForward size={20} aria-hidden='true' className='fill-current' />
      </button>
    </div>
  );
}
