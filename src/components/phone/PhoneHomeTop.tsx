import { Play, Sparkles } from 'lucide-react';
import { useHass } from '@hakit/core';
import { useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { useHaUrl } from '@/hooks/useHaUrl';
import { useNow } from '@/hooks/useNow';
import { callHAService, friendlyName } from '@/lib/ha-service';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { sinceUnit } from './home-top';

/** En haut de Maison (maquette « Maison — cloche, présence, actions rapides ») : qui est là, d'après les entités `person`. */
export function PhonePresence() {
  const { t } = useI18n();
  const now = useNow().getTime();
  const ids = useHass(s =>
    Object.keys(s.entities)
      // Une personne sans traceur reste « unknown » : rien à dire d'elle.
      .filter(id => id.startsWith('person.') && !['unknown', 'unavailable'].includes(s.entities[id].state))
      .sort()
      .join(',')
  );
  if (!ids) return null;
  return (
    <section>
      <h2 className='mb-2 text-lg font-bold'>{t('layout.phone.presence.title')}</h2>
      <div className='-mr-4 flex gap-2 overflow-x-auto pr-4 scrollbar-none'>
        {ids.split(',').map(id => (
          <Person key={id} entityId={id} now={now} />
        ))}
      </div>
    </section>
  );
}

function Person({ entityId, now }: { entityId: string; now: number }) {
  const { t } = useI18n();
  const resolve = useHaUrl();
  const entity = useHass(s => s.entities[entityId]);
  if (!entity) return null;
  const name = friendlyName(entity) ?? entityId;
  const home = entity.state === 'home';
  // Hors de la maison : « Absent », ou le nom de la zone où la personne se trouve.
  const zone = home ? t('widgets.person.home') : entity.state === 'not_home' ? t('widgets.person.away') : entity.state;
  const since = sinceUnit(now - Date.parse(entity.last_changed));
  const status = since
    ? t('layout.phone.presence.since', { zone, duration: t(`layout.phone.presence.${since.unit}`, { count: since.count }) })
    : zone;
  const picture = resolve(entity.attributes.entity_picture as string | undefined);

  return (
    <div className='flex h-16 min-w-40 flex-1 items-center gap-2 rounded-[18px] bg-[var(--ds-surface-2)] px-3'>
      <span className={cn('relative shrink-0', !home && picture && 'opacity-55')}>
        {picture ? (
          <img src={picture} alt='' className={cn('size-10 rounded-full object-cover', home && 'ring-2 ring-[var(--ds-good)]')} />
        ) : (
          <span
            aria-hidden='true'
            className={cn(
              'flex size-10 items-center justify-center rounded-full bg-[var(--ds-surface-3)] font-bold',
              home ? 'ring-2 ring-[var(--ds-good)]' : 'text-[var(--ds-ink-muted)]'
            )}
          >
            {name.charAt(0).toUpperCase()}
          </span>
        )}
      </span>
      <span className='min-w-0'>
        <span className='block truncate text-[0.9375rem] font-semibold'>{name}</span>
        <span className='block truncate text-xs text-[var(--ds-ink-muted)]'>{status}</span>
      </span>
    </div>
  );
}

/** Les actions rapides choisies dans les Paramètres du téléphone : une scène ou un script, d'un appui. */
export function PhoneQuickActions({ override }: { override?: string[] }) {
  const { t } = useI18n();
  const { behaviourSettings } = useTheme();
  // `override` : celles d'une règle « Maison selon le moment » qui s'applique.
  const ids = useHass(s =>
    (override ?? behaviourSettings.phoneActions).filter(id => s.entities[id] && s.entities[id].state !== 'unavailable').join(',')
  );
  if (!ids) return null;
  return (
    <section>
      <h2 className='mb-2 text-lg font-bold'>{t('layout.phone.actions.title')}</h2>
      <div className='grid grid-cols-2 gap-2 max-[15rem]:grid-cols-1'>
        {ids.split(',').map(id => (
          <QuickAction key={id} entityId={id} />
        ))}
      </div>
    </section>
  );
}

function QuickAction({ entityId }: { entityId: string }) {
  const { t } = useI18n();
  const { addToast } = useToast();
  const helpers = useHass(s => s.helpers);
  const name = useHass(s => friendlyName(s.entities[entityId]) ?? entityId);
  const scene = entityId.startsWith('scene.');

  const run = () => {
    callHAService(helpers, scene ? 'scene' : 'script', 'turn_on', { entity_id: entityId });
    navigator.vibrate?.(15);
    addToast({ title: t('layout.phone.actions.done', { name }), durationMs: 2500, sound: false });
  };

  return (
    <button
      onClick={run}
      className='flex h-19 items-center gap-2 rounded-[20px] bg-[var(--ds-surface-2)] px-3 text-left transition-transform active:scale-[0.98]'
    >
      <span className='flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--ds-surface-3)]'>
        {scene ? <Sparkles size={20} aria-hidden='true' /> : <Play size={20} aria-hidden='true' />}
      </span>
      <span className='line-clamp-2 min-w-0 text-[0.9375rem] font-bold leading-tight'>{name}</span>
    </button>
  );
}
