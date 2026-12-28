import { useEffect, useState } from 'react';
import { AlertTriangle, ChevronLeft, CloudOff } from 'lucide-react';
import { useHass } from '@hakit/core';
import { CameraName, EventDays, EventRow, LabelCounts, NoEvents } from '@/components/camera/CameraEvents';
import { CameraTile } from '@/components/camera/CameraTile';
import { useFrigateCameras } from '@/hooks/useFrigateCameras';
import { useNow } from '@/hooks/useNow';
import { findCamera } from '@/lib/phone-cameras';
import type { CameraLinkRequest } from '@/hooks/useCameraLink';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { Chip } from './PhoneRooms';
import { PHONE_ROUND, PHONE_TOP } from './PhoneShell';
import { PhoneCamera } from './PhoneCamera';
import { PhoneDoorbell } from './PhoneDoorbell';
import { useBackClose } from '@/hooks/useBackClose';

/** Les liens déjà suivis : l'onglet se démonte quand on le quitte, la demande, elle, reste. */
const handledRequests = new WeakSet<CameraLinkRequest>();

/** Les derniers événements montrés sous les caméras ; « Tout voir » ouvre les autres. */
const LATEST = 3;

/** Le filtre : toutes, un étage, ou la liste des événements de toutes les caméras. */
type Filter = { kind: 'all' } | { kind: 'floor'; id: string } | { kind: 'events' };

/**
 * Onglet Caméras (maquette « Caméras ») : la première en direct, en grand, les
 * autres en vignettes rafraîchies, avec l'heure de leur dernier événement
 * Frigate. Les filtres : les étages des pièces où sont les caméras (s'il y en a
 * plusieurs), et « Événements » quand Frigate en a. Un appui ouvre la caméra.
 * Les caméras et leurs événements viennent de `useFrigateCameras`.
 */
export function PhoneCameras({ request = null }: { request?: CameraLinkRequest | null }) {
  const { t } = useI18n();
  const { all, events, status, hasFrigate, frigateDown, entityOf, frigateCamera, floorOf, floors } = useFrigateCameras();
  const now = useNow().getTime();
  const [filter, setFilter] = useState<Filter>({ kind: 'all' });
  // `ring` : l'écran d'appel de la sonnette ; `alert` : il sonne lui-même.
  const [open, setOpen] = useState<{ id: string; eventId: string | null; ring?: boolean; alert?: boolean } | null>(null);
  // Filtres de la liste des événements : une caméra, un type (Personne, Voiture…). `null` : tous.
  const [eventCamera, setEventCamera] = useState<string | null>(null);
  const [eventLabel, setEventLabel] = useState<string | null>(null);

  // Un lien `#camera=…` ouvre sa caméra en direct dès que HA l'a fait connaître — une fois par
  // demande, même si l'onglet est quitté puis rouvert.
  // On sonne : l'écran d'appel s'ouvre même si la caméra est hors ligne, pour répondre et ouvrir la porte.
  const linked = useHass(s => (request ? (findCamera(s.entities, request.name, request.ring) ?? '') : ''));
  useEffect(() => {
    if (!request || handledRequests.has(request)) return;
    // Un lien attend que les entités soient là. Un coup de sonnette, non : il sonnerait plus tard, sans personne à la porte.
    if (!linked && !request.alert) return;
    handledRequests.add(request);
    if (linked) setOpen({ id: linked, eventId: null, ring: request.ring, alert: request.alert });
  }, [request, linked]);

  // Un étage qui n'a plus de caméra, ou resté seul, n'a plus de bouton : son filtre tombe avec lui.
  const floor = filter.kind === 'floor' && floors.length > 1 ? floors.find(f => f.id === filter.id)?.id : undefined;
  const shown = floor ? all.filter(id => floorOf.get(id)?.id === floor) : all;
  const [first, ...others] = shown;
  const lastEvent = (id: string) => events.find(e => entityOf(e) === id);

  useBackClose(filter.kind === 'events', () => setFilter({ kind: 'all' }));
  useBackClose(!!open, () => setOpen(null));

  if (open?.ring)
    return (
      <PhoneDoorbell
        key={open.id}
        entityId={open.id}
        events={events.filter(e => entityOf(e) === open.id)}
        alert={open.alert}
        onClose={() => setOpen(null)}
        onOpenEvent={eventId => setOpen({ id: open.id, eventId })}
      />
    );

  if (open)
    return (
      <PhoneCamera
        key={open.id}
        entityId={open.id}
        events={events.filter(e => entityOf(e) === open.id)}
        initialEventId={open.eventId}
        frigate={frigateCamera(open.id)}
        onBack={() => setOpen(null)}
      />
    );

  const openEvents = (label: string | null) => {
    setEventLabel(label);
    setEventCamera(null);
    setFilter({ kind: 'events' });
  };

  if (filter.kind === 'events') {
    const cameras = [...new Set(events.map(entityOf))];
    const shownEvents = events.filter(e => (!eventCamera || entityOf(e) === eventCamera) && (!eventLabel || e.label === eventLabel));
    return (
      <div className={cn('flex flex-col gap-2 px-4 pb-(--reserve-phone-music)', PHONE_TOP)}>
        <div className='flex h-11 items-center gap-3'>
          <button
            onClick={() => setFilter({ kind: 'all' })}
            aria-label={t('layout.phone.back')}
            title={t('layout.phone.back')}
            className={PHONE_ROUND}
          >
            <ChevronLeft size={22} aria-hidden='true' />
          </button>
          <h1 className='min-w-0 flex-1 truncate text-[1.375rem] font-bold'>{t('layout.phone.cameras.events')}</h1>
        </div>
        <div className='-mr-4 pr-4'>
          <LabelCounts events={events} label={eventLabel} onLabel={setEventLabel} />
        </div>
        {cameras.length > 1 && (
          <div className='-mr-4 flex gap-2 overflow-x-auto pr-4 scrollbar-none'>
            <Chip current={!eventCamera} onClick={() => setEventCamera(null)}>
              {t('layout.phone.cameras.allCameras')}
            </Chip>
            {cameras.map(id => (
              <Chip key={id} current={eventCamera === id} onClick={() => setEventCamera(eventCamera === id ? null : id)}>
                <CameraName entityId={id} />
              </Chip>
            ))}
          </div>
        )}
        <div className='-mx-2'>
          <EventDays
            events={shownEvents}
            now={now}
            camera={e => <CameraName entityId={entityOf(e)} />}
            onOpen={e => setOpen({ id: entityOf(e), eventId: e.id })}
          />
        </div>
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col gap-2 px-4 pb-(--reserve-phone-music)', PHONE_TOP)}>
      <h1 className='flex h-11 items-center text-[1.875rem] font-bold'>{t('layout.phone.tabs.cameras')}</h1>
      {frigateDown && (
        <div
          role='alert'
          className='flex gap-3 rounded-[var(--ds-radius-lg)] bg-[color-mix(in_srgb,var(--ds-warm-light)_12%,transparent)] p-3 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ds-warm-light)_35%,transparent)]'
        >
          <span className='flex size-9 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--ds-warm-light)_20%,transparent)] text-[var(--ds-warm-text)]'>
            <AlertTriangle size={18} aria-hidden='true' />
          </span>
          <div className='min-w-0'>
            <p className='text-[0.9375rem] font-bold'>{t('layout.phone.cameras.frigateDown')}</p>
            <p className='mt-1 text-[0.8125rem] text-[var(--ds-ink-muted)]'>{t('layout.phone.cameras.frigateDownHint')}</p>
          </div>
        </div>
      )}
      {floors.length > 1 && (
        <div className='-mr-4 flex gap-2 overflow-x-auto pr-4 scrollbar-none'>
          <Chip current={!floor} onClick={() => setFilter({ kind: 'all' })}>
            {t('layout.phone.rooms.all')}
          </Chip>
          {floors.map(f => (
            <Chip key={f.id} current={floor === f.id} onClick={() => setFilter({ kind: 'floor', id: f.id })}>
              {f.name}
            </Chip>
          ))}
        </div>
      )}
      {!first ? (
        <p className='py-12 text-center text-[0.9375rem] text-[var(--ds-ink-muted)]'>{t('layout.phone.cameras.empty')}</p>
      ) : (
        <div className='flex flex-col gap-2'>
          <CameraTile entityId={first} live onOpen={() => setOpen({ id: first, eventId: null })} />
          {others.length > 0 && (
            <div className='grid grid-cols-2 gap-2'>
              {others.map(id => (
                <CameraTile key={id} entityId={id} now={now} last={lastEvent(id)} onOpen={() => setOpen({ id, eventId: null })} />
              ))}
            </div>
          )}
        </div>
      )}
      {/* Frigate tombé ou rien vu : le bloc reste et le dit, au lieu de disparaître. */}
      {(frigateDown || (hasFrigate && status === 'ready' && events.length === 0)) && (
        <section className='mt-1 flex flex-col gap-3 rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-1)] p-4'>
          <h2 className='text-lg font-bold'>{t('layout.phone.cameras.cameraEvents')}</h2>
          {frigateDown ? (
            <p className='flex items-center gap-2 text-sm text-[var(--ds-ink-muted)]'>
              <CloudOff size={16} aria-hidden='true' className='shrink-0' />
              {t('layout.phone.cameras.eventsDown')}
            </p>
          ) : (
            <NoEvents />
          )}
        </section>
      )}
      {/* Les événements de l'Echo Show : les compteurs, qui ouvrent la liste filtrée, et les derniers. */}
      {!frigateDown && events.length > 0 && (
        <section className='mt-1 flex flex-col gap-3 rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-1)] p-4'>
          <div className='flex items-center justify-between'>
            <h2 className='text-lg font-bold'>{t('layout.phone.cameras.cameraEvents')}</h2>
            <button
              onClick={() => openEvents(null)}
              className='-my-3 min-h-11 px-2 text-[0.9375rem] font-semibold text-[var(--ds-accent-text)]'
            >
              {t('layout.phone.cameras.seeAll')}
            </button>
          </div>
          <LabelCounts events={events} label={null} onLabel={openEvents} />
          <ul className='-mx-2 flex flex-col gap-1'>
            {events.slice(0, LATEST).map(e => (
              <li key={e.id}>
                <EventRow
                  event={e}
                  now={now}
                  camera={<CameraName entityId={entityOf(e)} />}
                  onOpen={() => setOpen({ id: entityOf(e), eventId: e.id })}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
