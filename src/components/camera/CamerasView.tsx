import { useState } from 'react';
import { ChevronLeft, CloudOff, LayoutGrid, ListFilter } from 'lucide-react';
import { useHass } from '@hakit/core';
import { useFrigateCameras } from '@/hooks/useFrigateCameras';
import { useNow } from '@/hooks/useNow';
import { Chip } from '@/components/phone/PhoneRooms';
import { usePages } from '@/context/PageContext';
import { useEditMode } from '@/context/DashboardLayoutContext';
import { tabletPages } from '@/components/shell/page-icon';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { CameraName, EventDays, LabelCounts, NoEvents } from './CameraEvents';
import { CameraStage } from './CameraStage';
import { CameraTile } from './CameraTile';
import { CAMERA_HOURS } from './camera-window';
import { useCameraPlayback } from './useCameraPlayback';

const ROUND = 'flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--ds-surface-2)]';

/**
 * La page Caméras du grand écran, comme sur l'Echo Show : une caméra d'un bord à
 * l'autre, sa frise posée dessus. En bas à gauche, la grille de toutes les
 * caméras et la liste des événements, avec leurs filtres, s'ouvrent à la demande.
 */
export function CamerasView() {
  const { t } = useI18n();
  const { pages, setCurrentPage } = usePages();
  const { isEditMode } = useEditMode();
  const home = tabletPages(pages, false).find(p => p.type !== 'cameras');
  const [panel, setPanel] = useState<'cameras' | 'events' | null>(null);
  const { all, events, status, hasFrigate, frigateDown, entityOf, frigateCamera, isFrigate, floorOf, floors } = useFrigateCameras();
  const now = useNow().getTime();
  const [picked, setPicked] = useState<string | null>(null);
  const [pickedFloor, setFloor] = useState<string | null>(null);
  const [eventCamera, setEventCamera] = useState<string | null>(null);
  const [eventLabel, setEventLabel] = useState<string | null>(null);

  const cameraEvents = events.filter(e => entityOf(e) === picked);
  const playback = useCameraPlayback(cameraEvents, now);

  // Un étage qui n'a plus de caméra, ou resté seul, n'a plus de bouton : son filtre tombe avec lui.
  const floor = floors.length > 1 && floors.some(f => f.id === pickedFloor) ? pickedFloor : null;
  const onFloor = (id: string) => !floor || floorOf.get(id)?.id === floor;
  const shown = all.filter(onFloor);
  // La caméra d'office : la première qui répond. Une fois montrée, elle reste, même si elle tombe.
  const online = useHass(s => shown.find(id => s.entities[id]?.state !== 'unavailable'));
  const fallback = online ?? shown[0];
  const valid = picked && (shown.includes(picked) || playback.selected);
  if (!valid && fallback && picked !== fallback) setPicked(fallback);

  const openCamera = (id: string, eventId: string | null = null) => {
    setPicked(id);
    playback.select(eventId);
  };
  const pickFloor = (id: string | null) => {
    setFloor(id);
    // Un étage montre ses caméras : celle d'un autre étage laisse la place.
    if (id && picked && floorOf.get(picked)?.id !== id) {
      setPicked(null);
      playback.select(null);
    }
  };

  if (!picked || !(shown.includes(picked) || playback.selected))
    return <p className='py-24 text-center text-[1.0625rem] text-[var(--ds-ink-muted)]'>{t('layout.phone.cameras.empty')}</p>;

  const floorEvents = events.filter(e => onFloor(entityOf(e)));
  const eventCameras = [...new Set(floorEvents.map(entityOf))];
  // Un filtre dont plus rien ne relève (étage changé, événements passés) ne vide pas la liste sans le dire.
  const camera = eventCamera && eventCameras.includes(eventCamera) ? eventCamera : null;
  const label = floorEvents.some(e => e.label === eventLabel) ? eventLabel : null;
  const shownEvents = floorEvents.filter(e => (!camera || entityOf(e) === camera) && (!label || e.label === label));
  const lastEvent = (id: string) => events.find(e => entityOf(e) === id);

  const toggle = (next: 'cameras' | 'events') => setPanel(p => (p === next ? null : next));

  return (
    // En édition, le rail et la barre d'édition repassent devant.
    <div className={cn('ds-dark fixed inset-0 bg-black text-[var(--ds-ink)]', isEditMode ? 'z-30' : 'z-[45]')}>
      <CameraStage
        entityId={picked}
        title={
          <>
            {!isEditMode && (
              <button
                onClick={() => home && setCurrentPage(home.id)}
                aria-label={t('layout.phone.back')}
                title={t('layout.phone.back')}
                className={ROUND}
              >
                <ChevronLeft size={24} aria-hidden='true' />
              </button>
            )}
            <h1 className='min-w-0 flex-1 truncate text-[1.625rem] font-bold'>
              <CameraName entityId={picked} />
            </h1>
          </>
        }
        events={cameraEvents}
        now={now}
        playback={playback}
        frigate={frigateCamera(picked)}
        frigateState={!isFrigate(picked) ? 'none' : frigateDown || !frigateCamera(picked) ? 'down' : 'ok'}
        tools={
          <div className='flex shrink-0 gap-2'>
            <button
              onClick={() => toggle('cameras')}
              aria-expanded={panel === 'cameras'}
              aria-label={t('layout.cameras.grid')}
              title={t('layout.cameras.grid')}
              className={ROUND}
            >
              <LayoutGrid size={20} aria-hidden='true' />
            </button>
            {hasFrigate && (
              <button
                onClick={() => toggle('events')}
                aria-expanded={panel === 'events'}
                className='flex h-11 items-center gap-2 rounded-full bg-[var(--ds-surface-2)] px-4 text-sm font-semibold'
              >
                <ListFilter size={18} aria-hidden='true' />
                {t('layout.phone.cameras.events')}
              </button>
            )}
          </div>
        }
      />

      {/* Sous le titre et la barre du bas, mais sur l'image : la grille prend tout l'écran. */}
      {panel === 'cameras' && <div aria-hidden='true' className='absolute inset-0 z-[5] bg-black' />}
      {panel === 'cameras' && (
        <div className='absolute inset-x-0 bottom-[108px] top-[92px] z-20 flex flex-col gap-4 overflow-y-auto p-6'>
          {floors.length > 1 && (
            <div className='flex shrink-0 flex-wrap gap-2'>
              <Chip current={!floor} onClick={() => pickFloor(null)}>
                {t('layout.phone.rooms.all')}
              </Chip>
              {floors.map(f => (
                <Chip key={f.id} current={floor === f.id} onClick={() => pickFloor(f.id)}>
                  {f.name}
                </Chip>
              ))}
            </div>
          )}
          <ul aria-label={t('layout.phone.cameras.allCameras')} className='grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4'>
            {shown.map(id => (
              <li key={id}>
                <CameraTile
                  entityId={id}
                  now={now}
                  last={lastEvent(id)}
                  current={id === picked}
                  className='aspect-video h-auto w-full'
                  onOpen={() => {
                    openCamera(id);
                    setPanel(null);
                  }}
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      {panel === 'events' && hasFrigate && (
        <aside
          aria-label={t('layout.phone.cameras.cameraEvents')}
          className='absolute bottom-[108px] right-6 top-[92px] z-20 flex w-[380px] max-w-[calc(100%-48px)] flex-col gap-3 rounded-[var(--ds-radius-xl)] bg-[var(--ds-surface-1)] p-4'
        >
          <div className='flex shrink-0 items-baseline justify-between gap-3'>
            <h2 className='text-xl font-bold'>{t('layout.phone.cameras.events')}</h2>
            <span className='text-[0.8125rem] text-[var(--ds-ink-muted)]'>
              {t('layout.phone.cameras.lastHours', { count: CAMERA_HOURS })}
            </span>
          </div>
          {floorEvents.length > 0 && (
            <div className='shrink-0'>
              <LabelCounts events={floorEvents} label={label} onLabel={setEventLabel} wrap />
            </div>
          )}
          {eventCameras.length > 1 && (
            <div className='flex shrink-0 flex-wrap gap-2'>
              <Chip current={!camera} onClick={() => setEventCamera(null)}>
                {t('layout.phone.cameras.allCameras')}
              </Chip>
              {eventCameras.map(id => (
                <Chip key={id} current={camera === id} onClick={() => setEventCamera(camera === id ? null : id)}>
                  <CameraName entityId={id} />
                </Chip>
              ))}
            </div>
          )}
          <div className='-mx-2 min-h-0 flex-1 overflow-y-auto'>
            {shownEvents.length > 0 ? (
              <EventDays
                events={shownEvents}
                now={now}
                selectedId={playback.selectedId}
                camera={e => <CameraName entityId={entityOf(e)} />}
                onOpen={e => openCamera(entityOf(e), e.id)}
              />
            ) : floorEvents.length > 0 ? (
              <p className='px-2 py-6 text-center text-[0.9375rem] text-[var(--ds-ink-muted)]'>{t('layout.cameras.noMatch')}</p>
            ) : frigateDown ? (
              <p className='flex items-center gap-2 px-2 text-sm text-[var(--ds-ink-muted)]'>
                <CloudOff size={16} aria-hidden='true' className='shrink-0' />
                {t('layout.phone.cameras.eventsDown')}
              </p>
            ) : (
              status === 'ready' && <NoEvents />
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
