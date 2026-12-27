import { useEffect, useState } from 'react';
import { useHass } from '@hakit/core';
import { ImageIcon, RotateCcw } from 'lucide-react';
import { useHaUrl } from '@/hooks/useHaUrl';
import { useI18n } from '@/i18n';
import { frigateMedia } from '@/lib/frigate';
import { cn } from '@/lib/utils';

/** Au-delà, la vidéo « tarde » : un clip arrive d'ordinaire en une à trois secondes. */
const SLOW_MS = 8000;

/**
 * Un bouton posé sur l'image. `stopPropagation` : le cadre qui zoome (`ZoomPan`)
 * capture le doigt dès l'appui, et le clic n'arriverait jamais au bouton.
 */
function OverlayButton({
  icon: Icon,
  label,
  onClick,
  className,
}: {
  icon: typeof RotateCcw;
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type='button'
      onPointerDown={e => e.stopPropagation()}
      onClick={onClick}
      className={cn(
        'flex h-11 items-center gap-2 rounded-full bg-[rgba(7,9,12,0.66)] px-4 text-[0.9375rem] font-semibold text-white ring-1 ring-white/25',
        className
      )}
    >
      <Icon size={18} aria-hidden='true' />
      {label}
    </button>
  );
}

/**
 * Une vidéo Frigate par le proxy VOD de l'intégration, en HLS : le clip d'un
 * événement (`eventId`), ou l'enregistrement continu de `camera` depuis `start`
 * (secondes), une heure au plus. Une `<video>` ne porte pas d'en-tête
 * d'authentification : Home Assistant signe l'adresse, et Frigate ajoute la
 * signature aux segments de la liste de lecture.
 *
 * Pas `clip.mp4` : le proxy le renvoie sans `Range`, et l'iPhone comme l'iPad
 * refusent un MP4 sans réponse `206`.
 *
 * La vidéo tarde ou échoue : « Réessayer » la redemande (adresse signée comprise)
 * et, pour un événement, « Voir la photo » montre sa capture à la place.
 */
export function RecordingVideo({
  instance,
  camera,
  start,
  eventId,
  videoRef,
  muted,
  controls,
  className = 'size-full object-contain',
  onPlay,
  onPause,
  onTime,
  onDuration,
  onEnded,
  failedText,
  messageClassName,
}: {
  instance: string;
  camera?: string;
  start?: number;
  eventId?: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  muted: boolean;
  /** Les commandes du navigateur, là où l'écran n'a pas les siennes. */
  controls?: boolean;
  className?: string;
  onPlay?: () => void;
  onPause?: () => void;
  onTime?: (seconds: number) => void;
  onDuration?: (seconds: number) => void;
  onEnded?: () => void;
  failedText: string;
  /** La zone du message et de ses boutons ; par défaut, toute l'image. */
  messageClassName?: string;
}) {
  const connection = useHass(s => s.connection);
  const resolve = useHaUrl();
  const { t } = useI18n();
  const [status, setStatus] = useState<'loading' | 'slow' | 'ready' | 'failed'>('loading');
  const [photo, setPhoto] = useState(false);
  // Change à chaque « Réessayer » : l'effet repart d'une adresse fraîchement signée.
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setPhoto(false);
    setStatus('loading');
    setAttempt(n => n + 1);
  };

  useEffect(() => {
    const timer = setTimeout(() => setStatus(s => (s === 'loading' ? 'slow' : s)), SLOW_MS);
    return () => clearTimeout(timer);
  }, [attempt]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !connection || photo) return;
    let cancelled = false;
    let hls: { destroy: () => void } | null = null;
    const source = eventId
      ? `event/${encodeURIComponent(eventId)}`
      : `${camera}/start/${start}/end/${Math.min((start ?? 0) + 3600, Math.floor(Date.now() / 1000))}`;
    const path = `/api/frigate/${instance}/vod/${source}/index.m3u8`;
    connection
      .sendMessagePromise<{ path: string }>({ type: 'auth/sign_path', path, expires: 3600 })
      .then(async ({ path: signed }) => {
        const url = resolve(signed);
        if (cancelled || !url) return;
        // hls.js n'est chargé qu'à la demande, comme pour le direct.
        const { default: Hls } = await import('hls.js');
        if (cancelled) return;
        if (Hls.isSupported()) {
          const instanceHls = new Hls({ maxBufferLength: 20 });
          instanceHls.on(Hls.Events.ERROR, (_event, data) => data.fatal && setStatus('failed'));
          instanceHls.loadSource(url);
          instanceHls.attachMedia(video);
          hls = instanceHls;
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = url;
        }
      })
      .catch(() => !cancelled && setStatus('failed'));
    return () => {
      cancelled = true;
      hls?.destroy();
      // Safari lit l'adresse lui-même : sans ça, la vidéo continuerait derrière la photo.
      if (!hls && video.hasAttribute('src')) {
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [connection, instance, camera, start, eventId, resolve, videoRef, attempt, photo]);

  // La vidéo tarde ou échoue : le message et ses boutons prennent la place.
  const waiting = status === 'slow' || status === 'failed';

  return (
    <>
      <video
        ref={videoRef}
        autoPlay
        muted={muted}
        // Sans quoi la roue d'attente du navigateur tourne derrière le message.
        controls={controls && !waiting}
        playsInline
        onPlay={onPlay}
        onPause={onPause}
        onTimeUpdate={e => onTime?.(e.currentTarget.currentTime)}
        onDurationChange={e => onDuration?.(e.currentTarget.duration)}
        onEnded={onEnded}
        onLoadedData={() => setStatus('ready')}
        onError={() => setStatus('failed')}
        className={cn(className, (photo || status === 'failed') && 'invisible')}
      />
      {photo && eventId ? (
        <>
          <img
            src={resolve(frigateMedia(eventId, 'snapshot.jpg'))}
            alt={t('layout.phone.cameras.photo')}
            // Captures coupées dans Frigate : la vignette, elle, existe toujours.
            onError={e => {
              const thumbnail = resolve(frigateMedia(eventId, 'thumbnail.jpg'));
              if (thumbnail && e.currentTarget.getAttribute('src') !== thumbnail) e.currentTarget.src = thumbnail;
            }}
            className='absolute inset-0 size-full object-contain'
          />
          <OverlayButton icon={RotateCcw} label={t('layout.phone.cameras.retry')} onClick={retry} className='absolute right-3 top-16' />
        </>
      ) : (
        waiting && (
          <div
            className={cn(
              'absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/50 px-6 text-center text-white',
              messageClassName
            )}
          >
            <p role='status' className='text-sm'>
              {status === 'failed' ? failedText : t('layout.phone.cameras.slowVideo')}
            </p>
            <div className='flex flex-wrap justify-center gap-2'>
              <OverlayButton icon={RotateCcw} label={t('layout.phone.cameras.retry')} onClick={retry} />
              {eventId && <OverlayButton icon={ImageIcon} label={t('layout.phone.cameras.viewPhoto')} onClick={() => setPhoto(true)} />}
            </div>
          </div>
        )
      )}
    </>
  );
}
