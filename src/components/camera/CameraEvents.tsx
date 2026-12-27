import { createElement, type ReactNode } from 'react';
import { Check, ImageOff, Play } from 'lucide-react';
import { useHass } from '@hakit/core';
import { useHaUrl } from '@/hooks/useHaUrl';
import { useFormats } from '@/hooks/useFormats';
import { countByLabel, frigateIcon, frigateLabel, frigateMedia, frigateTitle, frigateWho, type FrigateEvent } from '@/lib/frigate';
import { friendlyName } from '@/lib/ha-service';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { Chip } from '@/components/phone/PhoneRooms';
import { dayOf } from '@/components/phone/camera-timeline';
import { CAMERA_HOURS } from './camera-window';

/**
 * Un événement, comme sur l'Echo Show : la vignette 16:9 (lecture, ou « Photo »
 * sans clip), qui ou quoi en pastille, la phrase de l'événement, puis la caméra,
 * le jour et l'heure.
 */
export function EventRow({
  event,
  now,
  current = false,
  camera,
  showDay = true,
  onOpen,
}: {
  event: FrigateEvent;
  now: number;
  current?: boolean;
  /** Le nom de la caméra, quand la liste les mêle. */
  camera?: ReactNode;
  /** `false` dans une liste déjà rangée par jour. */
  showDay?: boolean;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  const { formatTime, formatDate } = useFormats();
  const resolve = useHaUrl();
  const at = event.start_time * 1000;
  const day = dayOf(at, now);
  const who = frigateWho(event);
  return (
    <button
      onClick={onOpen}
      aria-current={current || undefined}
      className={cn('flex w-full items-center gap-3 rounded-[16px] p-2 text-left', current && 'bg-[rgba(143,184,245,0.14)]')}
    >
      <span className='relative h-[63px] w-[112px] shrink-0 overflow-hidden rounded-[12px] bg-[var(--ds-surface-3)]'>
        {/* Vignette introuvable (Frigate injoignable, événement purgé) : la case grise, pas l'icône cassée. */}
        <img
          src={resolve(frigateMedia(event.id, 'thumbnail.jpg'))}
          alt=''
          loading='lazy'
          onError={e => (e.currentTarget.style.visibility = 'hidden')}
          className='size-full object-cover'
        />
        {event.has_clip ? (
          <span
            aria-hidden='true'
            className='absolute bottom-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-[rgba(7,9,12,0.72)] text-white'
          >
            {/* Correction optique : le triangle paraît décalé à gauche. */}
            <Play size={11} className='ml-px fill-current' />
          </span>
        ) : (
          <span className='absolute bottom-1.5 left-1.5 flex h-5 items-center gap-1 rounded-full bg-[rgba(7,9,12,0.72)] px-2 text-xs font-semibold text-white'>
            <ImageOff size={11} aria-hidden='true' />
            {t('layout.phone.cameras.photo')}
          </span>
        )}
      </span>
      <span className='min-w-0 flex-1'>
        <span
          aria-hidden='true'
          className={cn(
            'mb-1 flex size-6 items-center justify-center rounded-full text-xs font-bold',
            who ? 'bg-[#b4562f] text-white' : 'bg-[var(--ds-surface-3)]'
          )}
        >
          {who ? who[0].toUpperCase() : createElement(frigateIcon(event.label), { size: 13 })}
        </span>
        <span
          className='line-clamp-2 text-[0.9375rem] font-semibold leading-snug'
          style={current ? { color: 'var(--ds-accent-text)' } : undefined}
        >
          {frigateTitle(t, event)}
        </span>
        <span className='mt-1 block truncate text-[0.8125rem] text-[var(--ds-ink-muted)]'>
          {camera && <>{camera} · </>}
          {showDay && `${day ? t(`layout.phone.cameras.${day}`) : formatDate(new Date(at))} · `}
          {formatTime(new Date(at))}
        </span>
      </span>
    </button>
  );
}

/** Les événements rangés par jour, sous « Aujourd'hui », « Hier » ou la date. */
export function EventDays({
  events,
  now,
  selectedId,
  camera,
  onOpen,
}: {
  events: FrigateEvent[];
  now: number;
  selectedId?: string | null;
  /** Le nom de la caméra d'un événement, quand la liste les mêle. */
  camera?: (event: FrigateEvent) => ReactNode;
  onOpen: (event: FrigateEvent) => void;
}) {
  const { t } = useI18n();
  const { formatDate } = useFormats();
  const days = new Map<string, FrigateEvent[]>();
  for (const e of events) {
    const at = e.start_time * 1000;
    const day = dayOf(at, now);
    const key = day ? t(`layout.phone.cameras.${day}`) : formatDate(new Date(at));
    days.set(key, [...(days.get(key) ?? []), e]);
  }
  return [...days].map(([day, list]) => (
    <section key={day}>
      <h2 className='mb-1 mt-2 px-2 text-xs font-bold uppercase tracking-wide text-[var(--ds-ink-muted)]'>{day}</h2>
      <ul className='flex flex-col gap-1'>
        {list.map(e => (
          <li key={e.id}>
            <EventRow event={e} now={now} showDay={false} current={e.id === selectedId} camera={camera?.(e)} onOpen={() => onOpen(e)} />
          </li>
        ))}
      </ul>
    </section>
  ));
}

/**
 * Les compteurs de l'Echo Show (12 personnes, 4 voitures…). Un appui filtre sur
 * l'étiquette, un second retire le filtre.
 */
export function LabelCounts({
  events,
  label,
  onLabel,
  wrap = false,
}: {
  events: FrigateEvent[];
  label: string | null;
  onLabel: (label: string | null) => void;
  /** À la ligne plutôt qu'en défilant : une souris ne fait pas glisser. */
  wrap?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className={cn('flex gap-2', wrap ? 'flex-wrap' : 'overflow-x-auto scrollbar-none')}>
      {countByLabel(events).map(([l, n]) => (
        <Chip key={l} current={label === l} onClick={() => onLabel(label === l ? null : l)}>
          {createElement(frigateIcon(l), { size: 17, 'aria-hidden': true })}
          <span className='ml-2 tabular-nums'>{n}</span>
          <span className='sr-only'>{frigateLabel(t, l)}</span>
        </Chip>
      ))}
    </div>
  );
}

export function CameraName({ entityId }: { entityId: string }) {
  return <>{useHass(s => friendlyName(s.entities[entityId]) ?? entityId.replace(/^camera\./, ''))}</>;
}

/** Rien vu : la liste le dit, au lieu de rester vide. */
export function NoEvents() {
  const { t } = useI18n();
  return (
    <div className='flex flex-col items-center gap-2 pb-2 pt-4 text-center'>
      <span className='flex size-[52px] items-center justify-center rounded-full bg-[var(--ds-surface-2)] text-[var(--ds-ink-muted)]'>
        <Check size={24} aria-hidden='true' />
      </span>
      <p className='text-base font-bold'>{t('layout.phone.cameras.noEvents', { count: CAMERA_HOURS })}</p>
      <p className='max-w-[270px] text-[0.8125rem] text-[var(--ds-ink-muted)]'>{t('layout.phone.cameras.noEventsHint')}</p>
    </div>
  );
}
