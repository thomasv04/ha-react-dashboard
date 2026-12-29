import { createElement, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useFormats } from '@/hooks/useFormats';
import { useHaUrl } from '@/hooks/useHaUrl';
import { useLowPowerMotion } from '@/hooks/useLowPowerMotion';
import { frigateIcon, frigateLabel, frigateMedia, type FrigateEvent } from '@/lib/frigate';
import { clamp, cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { buildTimeline, timeAtX, timelineX } from '@/components/phone/camera-timeline';
import { CAMERA_HOURS } from './camera-window';

/** L'air à droite de la frise : la tête de lecture du direct ne colle pas à « Direct ». */
const END_GAP = 40;
/** En deçà, un appui de souris qui tremble reste un clic. */
const DRAG_PX = 4;
/** Page préc. / Page suiv. : un saut dans l'enregistrement, en secondes. */
const JUMP_S = 300;
/** Côté d'une vignette : carrée, comme celles de Frigate, et assez grande pour le doigt. */
const THUMB = 44;

/**
 * La frise : un trait par minute, les événements à leur heure (leur photo, ou un
 * bloc bleu quand le suivant est trop près), la tête de lecture, et « Direct » à droite. Elle défile au doigt ; elle se
 * recale sur la tête de lecture quand on change d'événement.
 *
 * `wide`, au grand écran : la souris la fait glisser (lâchée, elle lit
 * l'enregistrement à l'heure du repère), un clic hors des blocs lit cette
 * heure, la molette la parcourt sans rien lancer, et le clavier va d'un
 * événement à l'autre. Le repère y suit le défilement au lieu de rester au
 * milieu : sur une frise large, les dernières minutes n'y passeraient jamais.
 */
export function CameraTimeline({
  events,
  now,
  selected,
  at,
  position,
  live = !selected && at === null,
  onSelect,
  onScrub,
  onAim,
  wide = false,
}: {
  events: FrigateEvent[];
  now: number;
  selected: FrigateEvent | undefined;
  /** L'enregistrement lu depuis cet instant (secondes), hors événement. */
  at: number | null;
  position: number;
  /** On regarde le direct. `false` devant une capture, qui n'est ni un événement ni le direct. */
  live?: boolean;
  onSelect: (id: string | null) => void;
  /** Frise lâchée au doigt : l'instant (secondes) passé sous sa tête de lecture. Absent sans Frigate. */
  onScrub?: (time: number) => void;
  /** Pendant le geste, l'instant (secondes) visé, à chaque pixel ; `null` à la fin. */
  onAim?: (time: number | null) => void;
  wide?: boolean;
}) {
  const { t } = useI18n();
  const { formatTime } = useFormats();
  const resolve = useHaUrl();
  const motionAllowed = useLowPowerMotion();
  const hintId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLSpanElement>(null);
  const timeline = buildTimeline(events, now, CAMERA_HOURS);
  const total = timeline.width + END_GAP;
  const head = selected
    ? timelineX((selected.start_time + position) * 1000, now, CAMERA_HOURS)
    : at !== null
      ? timelineX((at + position) * 1000, now, CAMERA_HOURS)
      : timeline.width;

  /** La position de la frise sous le repère. */
  const markerX = (el: HTMLElement) =>
    wide ? (el.scrollLeft * total) / Math.max(1, total - el.clientWidth) : el.scrollLeft + el.clientWidth / 2;
  const timeAt = (x: number) => Math.floor(timeAtX(clamp(x, 0, timeline.width), now, CAMERA_HOURS) / 1000);

  // Un défilement qu'un doigt a commencé, et non le recentrage ci-dessous : lui seul déplace la lecture.
  const touched = useRef(false);
  const settle = useRef<number | undefined>(undefined);
  const aimRef = useRef(onAim);
  useEffect(() => {
    aimRef.current = onAim;
  });
  useEffect(
    () => () => {
      clearTimeout(settle.current);
      aimRef.current?.(null);
    },
    []
  );
  /** L'instant visé et le repère du grand écran : seulement pendant le geste. Hors de React, à chaque pixel. */
  const showMarker = (shown: boolean) => {
    const el = scrollRef.current;
    const marker = markerRef.current;
    if (marker) marker.hidden = !shown;
    if (!el || !shown) return onAim?.(null);
    const x = markerX(el);
    if (marker) marker.style.left = `${x - el.scrollLeft}px`;
    onAim?.(timeAt(x));
  };
  const onScroll = () => {
    if (!touched.current || !onScrub) return;
    showMarker(true);
    clearTimeout(settle.current);
    // La frise est lâchée quand elle ne bouge plus depuis 400 ms (l'élan compris).
    settle.current = window.setTimeout(() => {
      const el = scrollRef.current;
      if (!el) return;
      touched.current = false;
      showMarker(false);
      onScrub(wide ? timeAt(markerX(el)) : Math.floor(timeAtX(markerX(el), now, CAMERA_HOURS) / 1000));
    }, 400);
  };
  const touch = () => {
    touched.current = true;
  };

  // La souris : maintenue, elle fait glisser la frise ; `moved` empêche le clic qui suit de compter.
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!wide) return touch();
    suppressClick.current = false;
    if (e.pointerType !== 'mouse') return touch();
    touched.current = false;
    clearTimeout(settle.current);
    if (e.button === 0) drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // Lâchée hors de la frise avant d'avoir glissé, donc sans capture : le geste est fini, on l'apprend au retour.
    if (!(e.buttons & 1)) {
      drag.current = null;
      return showMarker(false);
    }
    if (!d.moved) {
      if (Math.abs(e.clientX - d.x) <= DRAG_PX) return;
      d.moved = true;
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        /* bouton déjà lâché : rien à capturer */
      }
    }
    e.currentTarget.scrollLeft = d.left - (e.clientX - d.x);
    if (onScrub) showMarker(true);
  };
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    showMarker(false);
    suppressClick.current = true;
    if (!cancelled) onScrub?.(timeAt(markerX(e.currentTarget)));
  };

  // La molette verticale parcourt la frise ; au bout, elle rend la main à la page. Posé à la main :
  // React écoute la molette en passif, et la page défilerait en même temps.
  useEffect(() => {
    const el = scrollRef.current;
    if (!wide || !el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const before = el.scrollLeft;
      el.scrollLeft += e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
      if (el.scrollLeft !== before) e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [wide]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    touched.current = false;
    // Au grand écran, l'heure choisie d'un clic est déjà sous les yeux : la frise ne bouge que si elle n'y est pas.
    if (wide && !selected && at !== null && head > el.scrollLeft && head < el.scrollLeft + el.clientWidth) return;
    el.scrollTo?.({ left: head - el.clientWidth / 2, behavior: motionAllowed ? 'smooth' : 'auto' });
    // Seulement au changement d'événement : pendant la lecture, la frise reste où le doigt l'a mise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, wide && at]);

  // Le téléphone tourne ou la fenêtre change de taille : la frise change de largeur et gardait son
  // ancien défilement, loin de la tête de lecture. On la recale dessus, comme au changement d'événement.
  const recenterRef = useRef(() => {});
  useEffect(() => {
    recenterRef.current = () => {
      const el = scrollRef.current;
      if (!el) return;
      touched.current = false;
      el.scrollLeft = head - el.clientWidth / 2;
    };
  });
  useEffect(() => {
    const recenter = () => recenterRef.current();
    // Au grand écran, la liste des événements qui arrive à côté la rétrécit sans que la fenêtre change.
    if (wide && scrollRef.current && typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(recenter);
      observer.observe(scrollRef.current);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', recenter);
    return () => window.removeEventListener('resize', recenter);
  }, [wide]);

  // Clavier (grand écran) : un seul bloc dans l'ordre de tabulation — le dernier visité, sinon celui
  // qu'on lit, sinon le plus récent. Les blocs vont du plus récent au plus ancien.
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const { blocks } = timeline;
  const tabStop = [focusedId, selected?.id].find(id => blocks.some(b => b.id === id)) ?? blocks[0]?.id;
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!wide || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      if (!onScrub) return;
      e.preventDefault();
      const from = selected ? selected.start_time + position : at !== null ? at + position : now / 1000;
      const oldest = now / 1000 - CAMERA_HOURS * 3600;
      return onScrub(Math.floor(Math.max(oldest, from + (e.key === 'PageUp' ? -JUMP_S : JUMP_S))));
    }
    const last = blocks.length - 1;
    const i = blocks.findIndex(b => b.id === tabStop);
    const next = { ArrowLeft: Math.min(last, i + 1), ArrowRight: Math.max(0, i - 1), Home: last, End: 0 }[e.key];
    if (next === undefined || last < 0) return;
    e.preventDefault();
    e.currentTarget.querySelectorAll('button')[next]?.focus();
  };

  const strip = (
    <div
      className={cn(
        'flex h-[72px] overflow-hidden rounded-[20px] bg-[var(--ds-surface-2)]',
        wide ? 'relative min-w-0 flex-1 select-none' : 'mx-4 mt-4'
      )}
    >
      <div
        ref={scrollRef}
        role='group'
        aria-label={t('layout.phone.cameras.timeline')}
        aria-describedby={wide && onScrub ? hintId : undefined}
        tabIndex={wide && onScrub && blocks.length === 0 ? 0 : undefined}
        className={cn('relative min-w-0 flex-1 overflow-x-auto scrollbar-none', wide && 'cursor-grab active:cursor-grabbing')}
        onPointerDown={onPointerDown}
        onPointerMove={wide ? onPointerMove : undefined}
        onPointerUp={wide ? onPointerEnd : undefined}
        onPointerCancel={wide ? e => onPointerEnd(e, true) : undefined}
        onTouchStart={touch}
        onWheel={wide ? undefined : touch}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
        onClickCapture={e => {
          if (!suppressClick.current) return;
          suppressClick.current = false;
          e.stopPropagation();
        }}
        onClick={e => {
          if (!wide || !onScrub || (e.target as HTMLElement).closest('button')) return;
          touched.current = false;
          onScrub(timeAt(e.clientX - e.currentTarget.getBoundingClientRect().left + e.currentTarget.scrollLeft));
        }}
      >
        {/* Au milieu, le repère de ce qu'on lira en lâchant la frise.
            Correction optique : 1 px, la moitié du trait. */}
        {onScrub && !wide && (
          <span
            aria-hidden='true'
            className='pointer-events-none sticky left-1/2 top-0 z-10 float-left -ml-px h-1.5 w-0.5 rounded-b bg-[var(--ds-ink-muted)]'
          />
        )}
        <div className='relative h-full' style={{ width: total }}>
          <div
            aria-hidden='true'
            className='absolute inset-x-0 top-6 h-5 bg-[repeating-linear-gradient(90deg,#4a5566_0_2px,transparent_2px_20px)]'
          />
          {blocks.map((b, i) => {
            const current = b.id === selected?.id;
            const name = frigateLabel(t, b.label);
            // Du plus récent au plus ancien : le voisin de droite est le précédent de la liste.
            const photo = i === 0 || blocks[i - 1].left - b.left >= THUMB + 4;
            const label = wide ? `${name}, ${formatTime(new Date(timeAtX(b.left, now, CAMERA_HOURS)))}` : name;
            return (
              <button
                key={b.id}
                onClick={() => {
                  touched.current = false;
                  onSelect(b.id);
                }}
                onFocus={() => setFocusedId(b.id)}
                tabIndex={wide && b.id !== tabStop ? -1 : undefined}
                aria-label={label}
                title={wide ? label : undefined}
                aria-pressed={current}
                className={cn(
                  'absolute flex items-center rounded-[8px] bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]',
                  photo ? 'top-1 h-11 overflow-hidden' : 'top-5 h-7 justify-center',
                  photo ? current && 'ring-2 ring-[var(--ds-ink)]' : !current && 'opacity-70',
                  wide &&
                    'hover:z-10 hover:opacity-100 focus-visible:z-10 focus-visible:opacity-100 focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[var(--ds-accent)]'
                )}
                style={{ left: b.left, width: photo ? Math.max(THUMB, b.width) : b.width }}
              >
                {photo ? (
                  <span className='relative flex size-11 shrink-0 items-center justify-center'>
                    {createElement(frigateIcon(b.label), { size: 20, 'aria-hidden': true })}
                    {/* Chargée une fois en vue ; introuvable, elle laisse voir l'icône. Sans pointeur : la
                        souris attraperait l'image au lieu de faire glisser la frise. */}
                    <img
                      src={resolve(frigateMedia(b.id, 'thumbnail.jpg'))}
                      alt=''
                      loading='lazy'
                      draggable={false}
                      onError={e => (e.currentTarget.style.visibility = 'hidden')}
                      className='pointer-events-none absolute inset-0 size-full object-cover'
                    />
                  </span>
                ) : (
                  createElement(frigateIcon(b.label), { size: 14, 'aria-hidden': true })
                )}
              </button>
            );
          })}
          {timeline.marks.map(m => (
            <span
              key={m.at}
              aria-hidden='true'
              className='absolute bottom-[5px] -translate-x-1/2 text-xs text-[var(--ds-ink-muted)]'
              style={{ left: m.left }}
            >
              {formatTime(new Date(m.at))}
            </span>
          ))}
          <span aria-hidden='true' className='pointer-events-none absolute inset-y-2 w-0.5 bg-[var(--ds-ink)]' style={{ left: head }} />
        </div>
      </div>
      {wide && onScrub && (
        // Hors de ce qui défile. L'heure qu'il vise s'écrit en grand sur l'image.
        <span
          ref={markerRef}
          hidden
          aria-hidden='true'
          data-testid='timeline-marker'
          className='pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-[var(--ds-accent)]'
        />
      )}
      <button
        onClick={() => onSelect(null)}
        aria-pressed={live}
        className='flex w-[76px] shrink-0 items-center justify-center border-l border-[var(--ds-surface-3)] text-[0.9375rem] font-bold'
        style={live ? { color: 'var(--ds-accent-text)' } : undefined}
      >
        {t('layout.phone.cameras.live')}
      </button>
    </div>
  );
  if (!wide) return strip;
  return (
    <>
      {strip}
      {onScrub && (
        <p id={hintId} className='sr-only'>
          {t('layout.cameras.keyboardHint')}
        </p>
      )}
    </>
  );
}
