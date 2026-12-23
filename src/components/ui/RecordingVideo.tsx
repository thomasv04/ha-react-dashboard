import { useEffect, useState } from 'react';
import { useHass } from '@hakit/core';
import { useHaUrl } from '@/hooks/useHaUrl';

/**
 * Une vidéo Frigate par le proxy VOD de l'intégration, en HLS : le clip d'un
 * événement (`eventId`), ou l'enregistrement continu de `camera` depuis `start`
 * (secondes), une heure au plus. Une `<video>` ne porte pas d'en-tête
 * d'authentification : Home Assistant signe l'adresse, et Frigate ajoute la
 * signature aux segments de la liste de lecture.
 *
 * Pas `clip.mp4` : le proxy le renvoie sans `Range`, et l'iPhone comme l'iPad
 * refusent un MP4 sans réponse `206`.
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
}) {
  const connection = useHass(s => s.connection);
  const resolve = useHaUrl();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !connection) return;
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
          instanceHls.on(Hls.Events.ERROR, (_event, data) => data.fatal && setFailed(true));
          instanceHls.loadSource(url);
          instanceHls.attachMedia(video);
          hls = instanceHls;
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = url;
        }
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      hls?.destroy();
    };
  }, [connection, instance, camera, start, eventId, resolve, videoRef]);

  return (
    <>
      <video
        ref={videoRef}
        autoPlay
        muted={muted}
        controls={controls}
        playsInline
        onPlay={onPlay}
        onPause={onPause}
        onTimeUpdate={e => onTime?.(e.currentTarget.currentTime)}
        onDurationChange={e => onDuration?.(e.currentTarget.duration)}
        onEnded={onEnded}
        onError={() => setFailed(true)}
        className={className}
      />
      {failed && <p className='absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-white/80'>{failedText}</p>}
    </>
  );
}
