import { createElement, type ReactNode } from 'react';
import { History, Maximize, Minimize, Volume2, VolumeX } from 'lucide-react';
import { CameraFeed } from '@/components/ui/CameraFeed/components/CameraFeed';
import { RecordingVideo } from '@/components/ui/RecordingVideo';
import { useHaUrl } from '@/hooks/useHaUrl';
import { useFormats } from '@/hooks/useFormats';
import { frigateIcon, frigateLabel, frigateMedia, frigateWho } from '@/lib/frigate';
import type { CameraStreamMode } from '@/types/widget-types';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { HIGHLIGHT } from './camera-window';
import type { CameraPlayback } from './useCameraPlayback';
import { ZoomPan } from './ZoomPan';

/**
 * L'image d'une caméra, à poser dans un cadre positionné : le direct, le clip
 * de l'événement choisi (ou sa photo) ou l'enregistrement continu, qui se
 * zooment à deux doigts ; dessus, ce qu'on regarde, le son et le plein écran.
 */
export function CameraPlayer({
  entityId,
  frigate,
  playback,
  full,
  onToggleFull,
  rotated = false,
  still,
  onLive,
  overlayClassName = 'inset-0',
  streamMode,
  posterEntity,
}: {
  entityId: string;
  /** La caméra côté Frigate : sans elle, pas d'enregistrement à parcourir. */
  frigate?: { camera: string; instance: string };
  playback: CameraPlayback;
  full: boolean;
  onToggleFull: () => void;
  /** La vue a tourné d'un quart de tour (téléphone) : les gestes aussi. */
  rotated?: boolean;
  /** À la place du direct : une capture, ou un message quand la caméra est hors ligne. */
  still?: { content: ReactNode; label?: string };
  /** Le bouton « Revenir au direct » posé sur l'image. Le téléphone a celui de sa frise. */
  onLive?: () => void;
  /** Où se posent les pastilles et les boutons de l'image : entre les barres de la page Caméras. */
  overlayClassName?: string;
  streamMode?: CameraStreamMode;
  posterEntity?: string;
}) {
  const { t } = useI18n();
  const { formatTime } = useFormats();
  const resolve = useHaUrl();
  const { selected, selectedId, at, position, duration, muted, live, noVideo, videoRef, clockRef } = playback;
  // La phrase GenAI de l'événement, en bas de l'image ; sans GenAI, la pastille du haut suffit.
  const description = selected?.data?.description?.trim();
  const fullLabel = t(full ? 'layout.phone.cameras.exitFullscreen' : 'layout.phone.cameras.fullscreen');
  const media = {
    videoRef,
    muted,
    onPlay: () => playback.setPaused(false),
    onPause: () => playback.setPaused(true),
    onTime: playback.setPosition,
  };

  return (
    <>
      <ZoomPan resetKey={selectedId ?? at ?? (still ? 'still' : null)} rotated={rotated}>
        {!selected && at !== null && frigate ? (
          <RecordingVideo key={at} {...frigate} {...media} start={at} failedText={t('layout.phone.cameras.noRecording')} />
        ) : !selected ? (
          (still?.content ?? (
            <CameraFeed entityId={entityId} className='size-full object-contain' streamMode={streamMode} posterEntity={posterEntity} />
          ))
        ) : selected.has_clip && frigate ? (
          // Pas `clip.mp4` : le proxy le renvoie sans `Range`, et l'iPhone refuse un MP4 sans `206`.
          <RecordingVideo
            key={selected.id}
            {...media}
            instance={frigate.instance}
            eventId={selected.id}
            onDuration={playback.setDuration}
            onEnded={playback.playNext}
            failedText={t('layout.phone.cameras.noClip')}
          />
        ) : (
          <img src={resolve(frigateMedia(selected.id, 'snapshot.jpg'))} alt='' className='size-full object-contain' />
        )}
      </ZoomPan>
      <div className={cn('pointer-events-none absolute [&_button]:pointer-events-auto', overlayClassName)}>
        <div
          ref={clockRef}
          hidden
          aria-hidden='true'
          data-testid='scrub-clock'
          className='absolute inset-0 m-auto flex size-fit flex-col items-center rounded-[24px] bg-[rgba(7,9,12,0.92)] px-6 py-3 font-semibold before:text-base before:content-[attr(data-date)] after:text-5xl after:tabular-nums after:content-[attr(data-time)]'
        />
        {(!live || !still || still.label) && (
          <span className='pointer-events-none absolute left-4 top-3.5 flex h-7 items-center gap-2 rounded-full bg-[rgba(7,9,12,0.66)] px-3 text-[0.8125rem] font-semibold'>
            {!selected && at !== null ? (
              <>
                <History size={14} aria-hidden='true' />
                {t('layout.phone.cameras.recording')} · {formatTime(new Date((at + position) * 1000), { seconds: true })}
              </>
            ) : selected ? (
              <>
                {createElement(frigateIcon(selected.label), { size: 14, 'aria-hidden': true })}
                {frigateWho(selected) ?? frigateLabel(t, selected.label)} ·{' '}
                {formatTime(new Date((selected.start_time + position) * 1000), { seconds: true })}
              </>
            ) : still ? (
              still.label
            ) : (
              <>
                <span aria-hidden='true' className='size-2 rounded-full bg-[#ff7b93]' />
                {t('layout.phone.cameras.live')}
              </>
            )}
          </span>
        )}
        {onLive && !live && (
          <button
            onClick={onLive}
            className='absolute right-3 top-3 flex h-11 items-center gap-2 rounded-full bg-[rgba(7,9,12,0.66)] px-4 text-[0.9375rem] font-semibold'
          >
            <span aria-hidden='true' className='size-2 rounded-full bg-[#ff7b93]' />
            {t('layout.cameras.backToLive')}
          </button>
        )}
        {description && (
          <p className='pointer-events-none absolute inset-x-0 bottom-0 line-clamp-3 bg-[linear-gradient(transparent,rgba(0,0,0,0.6))] pb-4 pl-4 pr-(--reserve-camera-actions) pt-8 text-[0.9375rem] font-semibold leading-snug'>
            {description}
          </p>
        )}
        <div className='absolute bottom-3 right-3 flex gap-2'>
          {!live && !noVideo && (
            <button
              onClick={() => playback.setMuted(m => !m)}
              aria-label={t(muted ? 'layout.phone.cameras.unmute' : 'layout.phone.cameras.mute')}
              title={t(muted ? 'layout.phone.cameras.unmute' : 'layout.phone.cameras.mute')}
              className='flex size-11 items-center justify-center rounded-full bg-[rgba(7,9,12,0.66)]'
            >
              {muted ? <VolumeX size={20} aria-hidden='true' /> : <Volume2 size={20} aria-hidden='true' />}
            </button>
          )}
          <button
            onClick={onToggleFull}
            aria-label={fullLabel}
            title={fullLabel}
            className='flex size-11 items-center justify-center rounded-full bg-[rgba(7,9,12,0.66)]'
          >
            {full ? <Minimize size={20} aria-hidden='true' /> : <Maximize size={20} aria-hidden='true' />}
          </button>
        </div>
      </div>
      {selected?.has_clip && duration > 0 && (
        <div aria-hidden='true' className='pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/20'>
          <div className='h-full' style={{ background: HIGHLIGHT, width: `${Math.min(1, position / duration) * 100}%` }} />
        </div>
      )}
    </>
  );
}
