import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, ChevronLeft, CloudOff } from 'lucide-react';
import { useAreas, useHass } from '@hakit/core';
import { CameraFeed } from '@/components/ui/CameraFeed/components/CameraFeed';
import { useFrigateEvents } from '@/hooks/useFrigateEvents';
import { useHaUrl } from '@/hooks/useHaUrl';
import { useNow } from '@/hooks/useNow';
import { useFormats } from '@/hooks/useFormats';
import { friendlyName } from '@/lib/ha-service';
import { frigateLabel, type FrigateEvent } from '@/lib/frigate';
import { findCamera, frigateOf, shownCameras } from '@/lib/phone-cameras';
import type { CameraLinkRequest } from '@/hooks/useCameraLink';
import { useTheme } from '@/context/ThemeContext';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { Chip } from './PhoneRooms';
import { PHONE_ROUND, PHONE_TOP } from './PhoneShell';
import { CAMERA_HOURS, EventRow, LabelCounts, PhoneCamera } from './PhoneCamera';
import { PhoneDoorbell } from './PhoneDoorbell';
import { dayOf } from './camera-timeline';
import { useBackClose } from '@/hooks/useBackClose';

/** Les liens déjà suivis : l'onglet se démonte quand on le quitte, la demande, elle, reste. */
const handledRequests = new WeakSet<CameraLinkRequest>();

/** Les derniers événements montrés sous les caméras ; « Tout voir » ouvre les autres. */
const LATEST = 3;

/** Pas de caméra Frigate connue : pas de Frigate, et rien à dire quand il ne répond pas. */
const NO_IDS: ReadonlySet<string> = new Set();

/**
 * Les caméras de l'intégration Frigate d'après le registre de HA : quand
 * Frigate tombe, ses caméras deviennent indisponibles et perdent leurs
 * attributs, seul le registre les reconnaît encore.
 */
function useFrigateCameraIds(): ReadonlySet<string> {
  const connection = useHass(s => s.connection);
  const [ids, setIds] = useState(NO_IDS);
  useEffect(() => {
    if (!connection) return;
    let live = true;
    connection.sendMessagePromise<{ entities?: { ei: string; pl?: string }[] }>({ type: 'config/entity_registry/list_for_display' }).then(
      r => live && setIds(new Set((r.entities ?? []).filter(e => e.pl === 'frigate' && e.ei.startsWith('camera.')).map(e => e.ei))),
      // Sans le registre, les caméras Frigate se reconnaissent encore à leurs attributs.
      () => {}
    );
    return () => {
      live = false;
    };
  }, [connection]);
  return ids;
}

/** Le filtre : toutes, un étage, ou la liste des événements de toutes les caméras. */
type Filter = { kind: 'all' } | { kind: 'floor'; id: string } | { kind: 'events' };

/**
 * Onglet Caméras (maquette « Caméras ») : la première en direct, en grand, les
 * autres en vignettes rafraîchies, avec l'heure de leur dernier événement
 * Frigate. Les filtres : les étages des pièces où sont les caméras (s'il y en a
 * plusieurs), et « Événements » quand Frigate en a. Un appui ouvre la caméra.
 *
 * Les caméras montrées se choisissent dans les Paramètres (Disposition) ; à
 * défaut, celles de Frigate. Un événement retrouve sa caméra par le nom Frigate
 * que l'intégration pose sur l'entité (`camera_name`), pas par son identifiant.
 */
export function PhoneCameras({ request = null }: { request?: CameraLinkRequest | null }) {
  const { t } = useI18n();
  const { formatDate } = useFormats();
  const { behaviourSettings } = useTheme();
  // En texte : une liste neuve à chaque mise à jour de HA relancerait tout l'onglet.
  const frigateIds = useFrigateCameraIds();
  const joined = useHass(s => shownCameras(s.entities, behaviourSettings.phoneCameras, frigateIds).join(','));
  // `entité=instance/caméra Frigate` pour chacune de ces caméras qui vient de Frigate.
  const frigateJoined = useHass(s =>
    (joined ? joined.split(',') : [])
      .map(id => [id, frigateOf(s.entities[id])] as const)
      .filter(([, f]) => f)
      .map(([id, f]) => `${id}=${f!.instance}/${f!.camera}`)
      .join(',')
  );
  const frigate = useMemo(
    () => (frigateJoined ? frigateJoined.split(',') : []).map(pair => pair.split(/[=/]/) as [string, string, string]),
    [frigateJoined]
  );
  // ponytail: une seule instance Frigate, celle de la première caméra ; plusieurs instances
  // demanderaient une interrogation par instance.
  const instance = frigate[0]?.[1];
  const areas = useAreas();
  const now = useNow().getTime();
  // Une seule interrogation de Frigate pour l'onglet et l'écran d'une caméra, limitée à ses caméras.
  const { events: polled, status } = useFrigateEvents({
    instanceId: instance ?? 'frigate',
    cameras: frigate
      .filter(([, i]) => i === instance)
      .map(([, , c]) => c)
      .join(','),
    hours: CAMERA_HOURS,
    limit: 300,
  });
  const events = instance ? polled : [];
  const hasFrigate = frigateIds.size > 0 || frigate.length > 0;
  // Frigate tombé : ses caméras sont hors ligne et ses événements ne viennent plus.
  const frigateDown = hasFrigate && status === 'error';
  const entityOfCamera = useMemo(() => new Map(frigate.map(([id, , camera]) => [camera, id])), [frigate]);
  const entityOf = (event: FrigateEvent) => entityOfCamera.get(event.camera) ?? `camera.${event.camera}`;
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

  const all = useMemo(() => (joined ? joined.split(',') : []), [joined]);
  const floorOf = useMemo(() => {
    const map = new Map<string, { id: string; name: string; level: number }>();
    for (const a of areas) {
      if (!a.floor) continue;
      for (const e of a.entities) {
        if (e.entity_id.startsWith('camera.'))
          map.set(e.entity_id, { id: a.floor.floor_id, name: a.floor.name, level: a.floor.level ?? 0 });
      }
    }
    return map;
  }, [areas]);
  const floors = [...new Map([...floorOf.values()].map(f => [f.id, f])).values()].sort((a, b) => a.level - b.level);
  const shown = filter.kind === 'floor' ? all.filter(id => floorOf.get(id)?.id === filter.id) : all;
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
        frigate={(([, instance, camera]) => (camera ? { instance, camera } : undefined))(
          frigate.find(([id]) => id === open.id) ?? ['', '', '']
        )}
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
    // Rangés par jour, sous « Aujourd'hui », « Hier » ou la date.
    const days = new Map<string, FrigateEvent[]>();
    for (const e of shownEvents) {
      const at = e.start_time * 1000;
      const day = dayOf(at, now);
      const key = day ? t(`layout.phone.cameras.${day}`) : formatDate(new Date(at));
      days.set(key, [...(days.get(key) ?? []), e]);
    }
    return (
      <div className={cn('flex flex-col gap-2.5 px-4 pb-[180px]', PHONE_TOP)}>
        <div className='flex h-11 items-center gap-3'>
          <button
            onClick={() => setFilter({ kind: 'all' })}
            aria-label={t('layout.phone.back')}
            title={t('layout.phone.back')}
            className={PHONE_ROUND}
          >
            <ChevronLeft size={22} aria-hidden='true' />
          </button>
          <h1 className='min-w-0 flex-1 truncate text-[22px] font-bold'>{t('layout.phone.cameras.events')}</h1>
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
        {[...days].map(([day, list]) => (
          <section key={day}>
            <h2 className='mb-1 mt-2 text-xs font-bold uppercase tracking-wide text-[var(--ds-ink-muted)]'>{day}</h2>
            <ul className='-mx-2 flex flex-col gap-1'>
              {list.map(e => (
                <li key={e.id}>
                  <EventRow
                    event={e}
                    now={now}
                    showDay={false}
                    camera={<CameraName entityId={entityOf(e)} />}
                    onOpen={() => setOpen({ id: entityOf(e), eventId: e.id })}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className={cn('flex flex-col gap-2.5 px-4 pb-[180px]', PHONE_TOP)}>
      <h1 className='flex h-11 items-center text-[30px] font-bold'>{t('layout.phone.tabs.cameras')}</h1>
      {frigateDown && (
        <div
          role='alert'
          className='flex gap-3 rounded-[var(--ds-radius-lg)] bg-[color-mix(in_srgb,var(--ds-warm-light)_12%,transparent)] p-3 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--ds-warm-light)_35%,transparent)]'
        >
          <span className='flex size-9 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--ds-warm-light)_20%,transparent)] text-[var(--ds-warm-text)]'>
            <AlertTriangle size={18} aria-hidden='true' />
          </span>
          <div className='min-w-0'>
            <p className='text-[15px] font-bold'>{t('layout.phone.cameras.frigateDown')}</p>
            <p className='mt-0.5 text-[13px] text-[var(--ds-ink-muted)]'>{t('layout.phone.cameras.frigateDownHint')}</p>
          </div>
        </div>
      )}
      {floors.length > 1 && (
        <div className='-mr-4 flex gap-2 overflow-x-auto pr-4 scrollbar-none'>
          <Chip current={filter.kind === 'all'} onClick={() => setFilter({ kind: 'all' })}>
            {t('layout.phone.rooms.all')}
          </Chip>
          {floors.map(f => (
            <Chip key={f.id} current={filter.kind === 'floor' && filter.id === f.id} onClick={() => setFilter({ kind: 'floor', id: f.id })}>
              {f.name}
            </Chip>
          ))}
        </div>
      )}
      {!first ? (
        <p className='py-10 text-center text-[15px] text-[var(--ds-ink-muted)]'>{t('layout.phone.cameras.empty')}</p>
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
        <section className='mt-1.5 flex flex-col gap-3 rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-1)] p-3.5'>
          <h2 className='text-lg font-bold'>{t('layout.phone.cameras.cameraEvents')}</h2>
          {frigateDown ? (
            <p className='flex items-center gap-2 text-sm text-[var(--ds-ink-muted)]'>
              <CloudOff size={16} aria-hidden='true' className='shrink-0' />
              {t('layout.phone.cameras.eventsDown')}
            </p>
          ) : (
            <div className='flex flex-col items-center gap-2 pb-2.5 pt-4 text-center'>
              <span className='flex size-[52px] items-center justify-center rounded-full bg-[var(--ds-surface-2)] text-[var(--ds-ink-muted)]'>
                <Check size={24} aria-hidden='true' />
              </span>
              <p className='text-base font-bold'>{t('layout.phone.cameras.noEvents', { count: CAMERA_HOURS })}</p>
              <p className='max-w-[270px] text-[13px] text-[var(--ds-ink-muted)]'>{t('layout.phone.cameras.noEventsHint')}</p>
            </div>
          )}
        </section>
      )}
      {/* Les événements de l'Echo Show : les compteurs, qui ouvrent la liste filtrée, et les derniers. */}
      {!frigateDown && events.length > 0 && (
        <section className='mt-1.5 flex flex-col gap-3 rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-1)] p-3.5'>
          <div className='flex items-center justify-between'>
            <h2 className='text-lg font-bold'>{t('layout.phone.cameras.cameraEvents')}</h2>
            <button onClick={() => openEvents(null)} className='text-[15px] font-semibold text-[var(--ds-accent-text)]'>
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

function CameraName({ entityId }: { entityId: string }) {
  return <>{useHass(s => friendlyName(s.entities[entityId]) ?? entityId.replace(/^camera\./, ''))}</>;
}

/** « il y a 3 min », « il y a 2 h », « hier » : le dernier événement d'une caméra. */
function useAgo(at: number | undefined, now: number) {
  const { t } = useI18n();
  if (at === undefined) return undefined;
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 1) return t('layout.phone.rooms.justNow');
  if (minutes < 60) return t('layout.phone.rooms.minutesAgo', { count: minutes });
  if (minutes < 24 * 60) return t('layout.phone.rooms.hoursAgo', { count: Math.round(minutes / 60) });
  return t('layout.phone.cameras.yesterday');
}

/** Une caméra : le direct pour la première, une image rafraîchie toutes les 10 s pour les autres. */
function CameraTile({
  entityId,
  live = false,
  now = 0,
  last,
  onOpen,
}: {
  entityId: string;
  live?: boolean;
  now?: number;
  last?: FrigateEvent;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  const resolveUrl = useHaUrl();
  const name = useHass(s => friendlyName(s.entities[entityId]) ?? entityId);
  const picture = useHass(s => s.entities[entityId]?.attributes?.entity_picture as string | undefined);
  // Le jeton de l'image change rarement : sans ce paramètre, le navigateur garderait la même.
  const tick = Math.floor(useNow(true).getTime() / 10_000);
  const src = !live && picture ? `${resolveUrl(picture)}${picture.includes('?') ? '&' : '?'}t=${tick}` : undefined;
  const offline = useHass(s => s.entities[entityId]?.state === 'unavailable');
  const since = useAgo(last && last.start_time * 1000, now);
  // « Personne · il y a 59 min » : l'âge du dernier événement, pas celui de l'image, qui est récente.
  const ago = !offline && since && last && `${frigateLabel(t, last.label)} · ${since}`;

  return (
    <button
      onClick={onOpen}
      disabled={offline}
      aria-label={offline ? `${name}, ${t('layout.phone.cameras.offline')}` : ago ? `${name}, ${ago}` : name}
      className={cn(
        'relative block overflow-hidden text-left',
        offline
          ? 'bg-[repeating-linear-gradient(135deg,var(--ds-surface-2)_0_10px,var(--ds-surface-1)_10px_20px)] text-[var(--ds-ink-muted)]'
          : 'bg-[var(--ds-surface-3)] text-white',
        live ? 'h-[196px] rounded-[var(--ds-radius-lg)]' : 'h-[104px] rounded-[var(--ds-radius-md)]'
      )}
    >
      {offline ? (
        live && (
          <span className='absolute left-3 top-3 flex h-7 items-center gap-1.5 rounded-full bg-[rgba(7,9,12,0.66)] px-2.5 text-[13px] font-semibold'>
            <CloudOff size={14} aria-hidden='true' />
            {t('layout.phone.cameras.offline')}
          </span>
        )
      ) : live ? (
        <CameraFeed entityId={entityId} className='absolute inset-0 size-full' />
      ) : (
        src && <img src={src} alt='' className='absolute inset-0 size-full object-cover' />
      )}
      {/* Un voile pour que le nom se lise sur n'importe quelle image. */}
      {!offline && (
        <span
          aria-hidden='true'
          className='absolute inset-0 bg-[linear-gradient(rgba(0,0,0,0.35),transparent_40%,transparent_60%,rgba(0,0,0,0.45))]'
        />
      )}
      {live && !offline && (
        <span className='absolute left-3 top-3 flex h-7 items-center gap-1.5 rounded-full bg-[rgba(7,9,12,0.66)] px-2.5 text-[13px] font-semibold'>
          <span aria-hidden='true' className='size-2 rounded-full bg-[#ff7b93]' />
          {t('layout.phone.cameras.live')}
        </span>
      )}
      <span
        className={cn(
          'absolute max-w-[calc(100%-24px)] truncate font-bold',
          live ? 'bottom-3 left-3.5 text-[17px]' : 'left-2.5 top-2 text-sm'
        )}
      >
        {name}
      </span>
      {!live && ago && <span className='absolute bottom-2 left-2.5 text-xs text-[#e3e8ef]'>{ago}</span>}
    </button>
  );
}
