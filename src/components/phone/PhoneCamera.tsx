import { useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useHass } from '@hakit/core';
import { CameraControls } from '@/components/camera/CameraControls';
import { EventRow, LabelCounts } from '@/components/camera/CameraEvents';
import { CameraPlayer } from '@/components/camera/CameraPlayer';
import { CameraTimeline } from '@/components/camera/CameraTimeline';
import { CAMERA_HOURS } from '@/components/camera/camera-window';
import { useCameraPlayback } from '@/components/camera/useCameraPlayback';
import { useFullscreen } from '@/hooks/useFullscreen';
import { useNow } from '@/hooks/useNow';
import type { FrigateEvent } from '@/lib/frigate';
import { friendlyName } from '@/lib/ha-service';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { PHONE_ROUND, PHONE_TOP } from './PhoneShell';
import { useBackClose } from '@/hooks/useBackClose';

/**
 * Une caméra au téléphone (maquette « Caméra — chronologie ») : le direct en
 * pleine largeur, ou le clip de l'événement choisi ; une frise des dernières
 * heures avec « Direct » ; précédent, pause, suivant ; puis les événements.
 *
 * Frise lâchée au doigt : l'enregistrement continu de Frigate se lit à l'heure
 * passée sous la tête de lecture (proxy VOD de l'intégration, adresse signée).
 *
 * L'image se zoome à deux doigts, et le bouton plein écran passe en paysage :
 * verrouillé sur Android, la vue tournée en CSS sur iPhone (pas d'API).
 */
export function PhoneCamera({
  entityId,
  events,
  initialEventId = null,
  frigate,
  onBack,
}: {
  entityId: string;
  /** La caméra côté Frigate : sans elle, pas d'enregistrement à parcourir. */
  frigate?: { camera: string; instance: string };
  /** Les événements de cette caméra, du plus récent au plus ancien. */
  events: FrigateEvent[];
  initialEventId?: string | null;
  onBack: () => void;
}) {
  const { t } = useI18n();
  const name = useHass(s => friendlyName(s.entities[entityId]) ?? entityId);
  const now = useNow().getTime();
  const playback = useCameraPlayback(events, now, initialEventId);
  const { selected, selectedId, at, position, noVideo, select, aim } = playback;
  // Le filtre des événements sous la frise (Personne, Voiture…) ; `null` : tous.
  const [label, setLabel] = useState<string | null>(null);
  const { full, boxRef, enterFull, exitFull } = useFullscreen<HTMLDivElement>({ landscape: true });
  useBackClose(full, exitFull);
  // Plein écran en portrait : la vue est tournée, les gestes aussi. Relu au pivotement du téléphone :
  // le rendu suivant recalcule `rotated`.
  const [, setTurns] = useState(0);
  useEffect(() => {
    if (!full) return;
    const onResize = () => setTurns(n => n + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [full]);
  const rotated = full && !!window.matchMedia?.('(orientation: portrait)').matches;
  return (
    <div className={cn('flex flex-col pb-(--reserve-phone-music)', PHONE_TOP)}>
      <div className='flex h-11 items-center gap-3 px-4'>
        <button onClick={onBack} aria-label={t('layout.phone.back')} title={t('layout.phone.back')} className={PHONE_ROUND}>
          <ChevronLeft size={22} aria-hidden='true' />
        </button>
        <h1 className='min-w-0 flex-1 truncate text-[1.375rem] font-bold'>{name}</h1>
      </div>

      <div
        ref={boxRef}
        className={cn(
          'overflow-hidden bg-black text-white',
          // Couché, la vidéo prend tout l'écran sans attendre le bouton : la barre d'onglets et le
          // mini-lecteur en cachaient plus de la moitié. Le relever ramène l'écran de la caméra.
          full
            ? 'fixed inset-0 z-[95]'
            : 'relative mt-2 aspect-video w-full landscape:fixed landscape:inset-0 landscape:z-[95] landscape:mt-0 landscape:aspect-auto'
        )}
      >
        {/* La rotation vit sur ce calque et non sur le cadre : en vrai plein écran, le navigateur impose
            `transform: none` à l'élément en plein écran. Paysage : tout l'écran ; portrait (iPhone, ou
            verrou d'orientation refusé) : la vue tourne d'un quart de tour. */}
        <div
          data-testid='phone-camera-view'
          className={cn(
            'absolute',
            full
              ? 'inset-0 portrait:inset-auto portrait:left-0 portrait:top-0 portrait:h-[100vw] portrait:w-[100dvh] portrait:origin-top-left portrait:translate-x-[100vw] portrait:rotate-90'
              : 'inset-0'
          )}
        >
          <CameraPlayer
            entityId={entityId}
            frigate={frigate}
            playback={playback}
            full={full}
            onToggleFull={full ? exitFull : enterFull}
            rotated={rotated}
          />
        </div>
      </div>

      <CameraTimeline
        events={events}
        now={now}
        selected={selected}
        at={at}
        position={position}
        onSelect={select}
        onScrub={frigate ? playback.scrub : undefined}
        onAim={aim}
      />

      <CameraControls playback={playback} />
      {noVideo && <p className='mt-3 px-6 text-center text-sm text-[var(--ds-ink-muted)]'>{t('layout.phone.cameras.noClip')}</p>}

      {events.length > 0 && (
        <section className='mt-6 px-2'>
          <div className='mb-2 flex items-baseline justify-between px-2'>
            <h2 className='text-lg font-bold'>{t('layout.phone.cameras.events')}</h2>
            <span className='text-[0.8125rem] text-[var(--ds-ink-muted)]'>
              {t('layout.phone.cameras.lastHours', { count: CAMERA_HOURS })}
            </span>
          </div>
          <div className='mb-2 px-2'>
            <LabelCounts events={events} label={label} onLabel={setLabel} />
          </div>
          <ul className='flex flex-col gap-1'>
            {events
              .filter(e => !label || e.label === label)
              .map(e => (
                <li key={e.id}>
                  <EventRow event={e} now={now} current={e.id === selectedId} onOpen={() => select(e.id)} />
                </li>
              ))}
          </ul>
        </section>
      )}
    </div>
  );
}
