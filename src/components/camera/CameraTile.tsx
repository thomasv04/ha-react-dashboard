import { CloudOff } from 'lucide-react';
import { useHass } from '@hakit/core';
import { CameraFeed } from '@/components/ui/CameraFeed/components/CameraFeed';
import { useHaUrl } from '@/hooks/useHaUrl';
import { useNow } from '@/hooks/useNow';
import { friendlyName } from '@/lib/ha-service';
import { frigateLabel, type FrigateEvent } from '@/lib/frigate';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';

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
export function CameraTile({
  entityId,
  live = false,
  now = 0,
  last,
  current = false,
  className,
  onOpen,
}: {
  entityId: string;
  live?: boolean;
  now?: number;
  last?: FrigateEvent;
  /** La caméra affichée en grand, à côté : cerclée. */
  current?: boolean;
  className?: string;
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
      aria-current={current || undefined}
      aria-label={offline ? `${name}, ${t('layout.phone.cameras.offline')}` : ago ? `${name}, ${ago}` : name}
      className={cn(
        'relative block overflow-hidden text-left',
        offline
          ? 'bg-[repeating-linear-gradient(135deg,var(--ds-surface-2)_0_10px,var(--ds-surface-1)_10px_20px)] text-[var(--ds-ink-muted)]'
          : 'bg-[var(--ds-surface-3)] text-white',
        live ? 'h-[196px] rounded-[var(--ds-radius-lg)]' : 'h-[104px] rounded-[var(--ds-radius-md)]',
        current && 'outline-[3px] -outline-offset-[3px] outline-[var(--ds-accent)]',
        className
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
