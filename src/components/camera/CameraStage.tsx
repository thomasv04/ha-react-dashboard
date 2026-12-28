import { useState, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, VideoOff } from 'lucide-react';
import { useHass } from '@hakit/core';
import { useFullscreen } from '@/hooks/useFullscreen';
import { useHaUrl } from '@/hooks/useHaUrl';
import type { FrigateEvent } from '@/lib/frigate';
import type { CameraStreamMode } from '@/types/widget-types';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { CameraControls } from './CameraControls';
import { CameraPlayer } from './CameraPlayer';
import { CameraTimeline } from './CameraTimeline';
import type { CameraPlayback } from './useCameraPlayback';

/** Ce que Frigate dit d'une caméra : ses événements, rien parce qu'il est tombé, ou rien parce qu'elle n'en vient pas. */
export type FrigateState = 'ok' | 'down' | 'none';

/** « Frigate ne répond pas » ou « cette caméra ne vient pas de Frigate » : ce qui manque, et ce qui marche encore. */
export function FrigateNotice({ state }: { state: 'down' | 'none' }) {
  const { t } = useI18n();
  const down = state === 'down';
  const Icon = down ? AlertTriangle : VideoOff;
  return (
    <div
      role='status'
      className={cn(
        'flex items-center gap-3 rounded-[var(--ds-radius-lg)] p-3',
        down
          ? 'bg-[color-mix(in_srgb,var(--ds-warm-light)_12%,transparent)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ds-warm-light)_35%,transparent)]'
          : 'bg-[var(--ds-surface-2)]'
      )}
    >
      <Icon
        size={20}
        aria-hidden='true'
        className={cn('mx-1 shrink-0', down ? 'text-[var(--ds-warm-text)]' : 'text-[var(--ds-ink-muted)]')}
      />
      <div className='min-w-0'>
        <p className='text-[0.9375rem] font-bold'>{t(down ? 'layout.phone.cameras.frigateDown' : 'layout.cameras.notFrigate')}</p>
        <p className='mt-1 text-[0.8125rem] text-[var(--ds-ink-muted)]'>
          {t(down ? 'layout.cameras.downHint' : 'layout.cameras.notFrigateHint')}
        </p>
      </div>
    </div>
  );
}

const Message = ({ children }: { children: ReactNode }) => (
  <div className='flex size-full flex-col items-center justify-center gap-2 p-6 text-center text-[0.9375rem] text-white/75'>
    <VideoOff size={28} aria-hidden='true' />
    {children}
  </div>
);

/**
 * Une caméra au grand écran : le direct ou une capture, le clip ou
 * l'enregistrement choisi, et dessous la frise et ses commandes. La page
 * Caméras et la fiche d'une caméra montrent la même. Sans Frigate, un message
 * prend la place de la frise ; l'image reste.
 */
export function CameraStage({
  entityId,
  title,
  events,
  now,
  playback,
  frigate,
  frigateState,
  streamMode,
  posterEntity,
  className,
  headerClassName,
  frameClassName,
}: {
  entityId: string;
  title?: ReactNode;
  /** Les événements de cette caméra, du plus récent au plus ancien. */
  events: FrigateEvent[];
  now: number;
  playback: CameraPlayback;
  frigate?: { camera: string; instance: string };
  frigateState: FrigateState;
  streamMode?: CameraStreamMode;
  posterEntity?: string;
  className?: string;
  headerClassName?: string;
  /** La taille de l'image dans la page ; ignorée en plein écran. */
  frameClassName?: string;
}) {
  const { t } = useI18n();
  const resolve = useHaUrl();
  const token = useHass(s => s.entities[entityId]?.attributes?.access_token as string | undefined);
  const offline = useHass(s => !s.entities[entityId] || s.entities[entityId].state === 'unavailable');
  // Une capture par appui ; `failed` : celle-ci n'est pas venue.
  const [shot, setShot] = useState(0);
  const shotKey = `${entityId}-${shot}`;
  const [failed, setFailed] = useState<string | null>(null);
  const { full, boxRef, enterFull, exitFull } = useFullscreen<HTMLDivElement>();
  const { live, selected, at, position, noVideo, image, select, showImage } = playback;

  const show = (next: boolean) => {
    if (!next) return select(null);
    showImage();
    setShot(n => n + 1);
  };
  const toLive = () => show(false);

  const still = offline
    ? { content: <Message>{t('common.moreInfo.cameraUnavailable')}</Message>, label: t('layout.phone.cameras.offline') }
    : image
      ? {
          content:
            token && failed !== shotKey ? (
              <img
                key={shotKey}
                src={resolve(`/api/camera_proxy/${entityId}?token=${encodeURIComponent(token)}&_=${shot}`)}
                alt={t('common.moreInfo.snapshot')}
                onError={() => setFailed(shotKey)}
                className='size-full object-contain'
              />
            ) : (
              <Message>{t('common.moreInfo.cameraUnavailable')}</Message>
            ),
          label: t('common.moreInfo.snapshot'),
        }
      : undefined;

  return (
    <section className={cn('flex min-w-0 flex-col gap-3', className)}>
      <div className={cn('flex min-h-11 shrink-0 flex-wrap items-center gap-x-4 gap-y-2', headerClassName)}>
        {title}
        <div className='flex items-center gap-2'>
          {image && live && !offline && (
            <button
              onClick={() => setShot(n => n + 1)}
              aria-label={t('common.moreInfo.refresh')}
              title={t('common.moreInfo.refresh')}
              className='flex size-11 items-center justify-center rounded-full bg-[var(--ds-surface-2)]'
            >
              <RefreshCw size={18} aria-hidden='true' />
            </button>
          )}
          <div className='flex gap-2 rounded-[var(--ds-radius-md)] bg-[var(--ds-surface-2)] p-1'>
            {[false, true].map(isImage => {
              const on = live && image === isImage;
              return (
                <button
                  key={String(isImage)}
                  onClick={() => show(isImage)}
                  aria-pressed={on}
                  className={cn(
                    'h-11 rounded-[var(--ds-radius-sm)] px-4 text-sm font-semibold transition-colors',
                    on ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]' : 'text-[var(--ds-ink-muted)]'
                  )}
                >
                  {t(isImage ? 'common.moreInfo.snapshot' : 'layout.phone.cameras.live')}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div
        ref={boxRef}
        data-testid='camera-stage-frame'
        className={cn(
          'overflow-hidden bg-black text-white',
          full ? 'fixed inset-0 z-[95]' : cn('relative aspect-video w-full rounded-[var(--ds-radius-lg)]', frameClassName)
        )}
      >
        <CameraPlayer
          entityId={entityId}
          frigate={frigate}
          playback={playback}
          full={full}
          onToggleFull={full ? exitFull : enterFull}
          still={still}
          onLive={toLive}
          streamMode={streamMode}
          posterEntity={posterEntity}
        />
      </div>

      {noVideo && <p className='shrink-0 text-sm text-[var(--ds-ink-muted)]'>{t('layout.phone.cameras.noClip')}</p>}
      {frigateState !== 'ok' && <FrigateNotice state={frigateState} />}
      {/* Frigate qui rate une interrogation : les événements déjà là restent, et le clip en cours avec eux. */}
      {(frigateState === 'ok' || (frigateState === 'down' && events.length > 0)) && (
        <div className='flex shrink-0 flex-col gap-2'>
          <div className='flex items-center gap-4'>
            <CameraControls playback={playback} compact />
            <CameraTimeline
              wide
              events={events}
              now={now}
              selected={selected}
              at={at}
              live={live && !image}
              position={position}
              onSelect={id => (id === null ? toLive() : select(id))}
              onScrub={frigate ? playback.scrub : undefined}
            />
          </div>
          <p className='text-[0.8125rem] text-[var(--ds-ink-muted)]'>{t('layout.cameras.hint')}</p>
        </div>
      )}
    </section>
  );
}
