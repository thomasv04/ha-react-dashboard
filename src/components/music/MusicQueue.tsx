import { ListX, Speaker } from 'lucide-react';
import { useHass } from '@hakit/core';
import { useSafeEntity } from '@/hooks/useSafeEntity';
import { useNow } from '@/hooks/useNow';
import { useServiceResponse } from '@/hooks/useServiceResponse';
import { massQueueCommand, useMassQueueItems, type FullQueueItem } from '@/hooks/useMusicAssistant';
import { callHAService, friendlyName } from '@/lib/ha-service';
import { formatMediaTime, interpolatePosition } from '@/lib/media-player';
import { artistLine, type MassItem } from '@/lib/music-assistant';
import { useI18n } from '@/i18n';
import { MusicCover } from './MusicCover';
import { EmptyState, RowsSkeleton } from './MusicItems';
import { MusicQueueList } from './MusicQueueList';

/** Un titre de la file, tel que `music_assistant.get_queue` le décrit. */
interface QueueItem {
  name: string;
  duration?: number | null;
  media_item?: Partial<MassItem> | null;
}

/** Réponse de `music_assistant.get_queue` : HA ne donne que le titre en cours, le suivant, et le compte. */
interface QueueResponse {
  queue_id: string;
  items: number;
  current_index: number | null;
  current_item: QueueItem | null;
  next_item: QueueItem | null;
}

const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/**
 * La file d'attente (maquette « File d'attente ») : le titre en cours à gauche,
 * les titres à suivre à droite, et « Vider la file ».
 *
 * La liste complète — la glisser, retirer un titre, en lancer un — vient de
 * l'add-on du dashboard, qui interroge Music Assistant avec son jeton. Sans
 * jeton configuré, l'écran se contente de ce que HA expose : le titre suivant
 * et le nombre de titres à venir.
 */
export function MusicQueue({ player }: { player: string }) {
  const { t } = useI18n();
  const helpers = useHass(s => s.helpers);
  const entity = useSafeEntity(player);
  const attrs = (entity?.attributes ?? {}) as Record<string, unknown>;
  const playing = entity?.state === 'playing';
  const now = useNow(playing).getTime();
  // La file change avec le titre en cours : c'est lui qui relance la lecture de get_queue.
  const { data, error } = useServiceResponse<QueueResponse>({
    domain: 'music_assistant',
    service: 'get_queue',
    entityId: player,
    revision: `${entity?.state}|${text(attrs.media_title) ?? ''}`,
  });
  const queue = data?.[player];
  const full = useMassQueueItems(queue?.queue_id, `${queue?.items}|${queue?.current_index}|${text(attrs.media_title) ?? ''}`);
  // Les titres après celui en cours ; MA compte la file depuis le début.
  const start = (queue?.current_index ?? -1) + 1;
  const after = full.items?.slice(start) ?? null;

  const current = queue?.current_item;
  const title = current?.media_item?.name ?? current?.name ?? text(attrs.media_title);
  const artist = (current?.media_item && artistLine(current.media_item)) || text(attrs.media_artist);
  const cover = current?.media_item?.image ?? text(attrs.entity_picture);
  const duration = typeof attrs.media_duration === 'number' ? attrs.media_duration : 0;
  const position = interpolatePosition(attrs, playing, now);
  const upcoming = after?.length ?? (queue ? Math.max(0, queue.items - start) : 0);
  const minutes = after ? Math.round(after.reduce((sum, i) => sum + (i.duration ?? 0), 0) / 60) : 0;

  /** Agit sur la file complète, met la liste à jour tout de suite, puis relit MA. */
  const command = (action: 'move' | 'delete' | 'play', body: Parameters<typeof massQueueCommand>[2], optimistic?: FullQueueItem[]) => {
    if (!queue) return;
    if (optimistic) full.setItems([...(full.items ?? []).slice(0, start), ...optimistic]);
    void massQueueCommand(queue.queue_id, action, body).then(full.refresh);
  };
  const next = queue?.next_item;

  if (error) return <EmptyState icon={ListX} title={t('widgets.music.error')} hint={error} />;
  if (!queue) return <RowsSkeleton />;
  if (!title && !next) return <EmptyState icon={ListX} title={t('widgets.music.queueEmpty')} hint={t('widgets.music.queueEmptyHint')} />;

  return (
    <div className='mt-8 grid items-start gap-16 md:grid-cols-[420px_1fr] phone:mt-4 phone:gap-4' data-testid='music-queue'>
      {/* Au téléphone (maquette « File d'attente » du téléphone) : le titre en cours tient dans une carte. */}
      <section className='flex flex-col phone:grid phone:grid-cols-[52px_minmax(0,1fr)] phone:items-center phone:gap-x-3 phone:rounded-[20px] phone:bg-[var(--ds-surface-2)] phone:p-3'>
        <span className='text-[0.9375rem] font-semibold uppercase text-[var(--music-dim)] phone:col-start-2 phone:text-xs phone:text-[var(--music-highlight)]'>
          {t('widgets.music.nowPlaying')}
        </span>
        <MusicCover
          image={cover}
          name={title ?? ''}
          type='track'
          small
          className='mt-3 rounded-[28px] phone:col-start-1 phone:row-span-3 phone:row-start-1 phone:mt-0 phone:rounded-[12px]'
        />
        <p className='mt-6 truncate text-[2rem] font-bold phone:col-start-2 phone:mt-0 phone:text-[0.9375rem]'>{title}</p>
        {artist && (
          <p className='mt-1 truncate text-[1.375rem] text-[var(--ds-ink-muted)] phone:col-start-2 phone:mt-0 phone:text-[0.8125rem]'>
            {artist}
          </p>
        )}
        <span className='mt-4 phone:hidden inline-flex h-11 w-fit items-center gap-2 rounded-[22px] bg-[var(--ds-surface-3)] px-4 text-[1.0625rem] font-semibold'>
          <Speaker size={20} aria-hidden='true' />
          {friendlyName(entity) ?? player}
        </span>
        {duration > 0 && (
          <>
            <div aria-hidden='true' className='mt-6 h-1.5 overflow-hidden rounded-[3px] bg-white/20 phone:hidden'>
              <div
                className='h-full rounded-[3px] bg-[var(--music-highlight)]'
                style={{ width: `${Math.min(100, (position / duration) * 100)}%` }}
              />
            </div>
            <div className='mt-2 flex justify-between text-[0.9375rem] tabular-nums text-[var(--ds-ink-muted)] phone:hidden'>
              <span>{formatMediaTime(position)}</span>
              <span>{formatMediaTime(duration)}</span>
            </div>
          </>
        )}
      </section>

      {/* Remontée de 8 px : l'en-tête de 56 px se centre sur l'étiquette « En cours ». */}
      <section className='-mt-2 min-w-0'>
        <div className='flex h-14 items-center gap-4 phone:h-11 phone:gap-2'>
          <h3 className='text-[1.5rem] font-semibold phone:text-lg phone:font-bold'>{t('widgets.music.upNext')}</h3>
          <span className='text-[1.0625rem] text-[var(--music-dim)] phone:text-sm'>
            {t(`widgets.music.trackCount_${upcoming === 1 ? 'one' : 'other'}`, { count: upcoming })}
            {minutes > 0 && ` · ${t('widgets.music.minutes', { count: minutes })}`}
          </span>
          <button
            type='button'
            onClick={() => callHAService(helpers, 'media_player', 'clear_playlist', { entity_id: player })}
            disabled={upcoming === 0}
            className='ml-auto flex h-[52px] items-center gap-2 rounded-[26px] bg-[var(--ds-surface-3)] px-6 text-[1.125rem] font-semibold disabled:opacity-40 phone:h-11 phone:px-4 phone:text-[0.9375rem]'
          >
            <ListX size={20} aria-hidden='true' />
            {t('widgets.music.clearQueue')}
          </button>
        </div>
        {after ? (
          after.length > 0 ? (
            <MusicQueueList
              items={after}
              onPlay={(_, position) => command('play', { index: start + position })}
              onMove={(item, shift) => {
                const from = after.indexOf(item);
                const next = after.filter(i => i !== item);
                next.splice(from + shift, 0, item);
                command('move', { queue_item_id: item.queue_item_id, pos_shift: shift }, next);
              }}
              onRemove={item =>
                command(
                  'delete',
                  { queue_item_id: item.queue_item_id },
                  after.filter(i => i !== item)
                )
              }
            />
          ) : (
            <p className='mt-4 text-[1.0625rem] text-[var(--ds-ink-muted)]'>{t('widgets.music.queueEnds')}</p>
          )
        ) : next ? (
          <div className='mt-1 flex h-[76px] items-center gap-4 rounded-[18px] px-2'>
            <MusicCover image={next.media_item?.image} name={next.name} type='track' small className='w-14 rounded-[12px]' />
            <span className='min-w-0 flex-1'>
              <span className='block truncate text-[1.25rem] font-semibold'>{next.media_item?.name ?? next.name}</span>
              {next.media_item && (
                <span className='mt-1 block truncate text-[1rem] text-[var(--ds-ink-muted)]'>{artistLine(next.media_item)}</span>
              )}
            </span>
            {typeof next.duration === 'number' && next.duration > 0 && (
              <span className='w-14 text-right text-[1.0625rem] tabular-nums text-[var(--ds-ink-muted)]'>
                {formatMediaTime(next.duration)}
              </span>
            )}
          </div>
        ) : (
          <p className='mt-4 text-[1.0625rem] text-[var(--ds-ink-muted)]'>{t('widgets.music.queueEnds')}</p>
        )}
        {!after && upcoming > 1 && (
          <p className='mt-4 px-2 text-[1.0625rem] text-[var(--ds-ink-muted)]'>
            {t(`widgets.music.queueMore_${upcoming - 1 === 1 ? 'one' : 'other'}`, { count: upcoming - 1 })}
          </p>
        )}
      </section>
    </div>
  );
}
