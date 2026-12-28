import { useEffect, useState } from 'react';
import { Check, Volume2 } from 'lucide-react';
import { useHass } from '@hakit/core';
import { useDebouncedCallback } from '@/hooks/useDebouncedCallback';
import { callHAService, friendlyName } from '@/lib/ha-service';
import { groupVolume, shiftVolumes } from '@/lib/music-assistant';
import { cn } from '@/lib/utils';
import { PillSlider } from '@/components/ds/PillSlider';
import { useI18n } from '@/i18n';

type Entity = { state: string; attributes?: Record<string, unknown> };

const volumeOf = (e: Entity | undefined) => (typeof e?.attributes?.volume_level === 'number' ? e.attributes.volume_level : 0);
const membersOf = (e: Entity | undefined) =>
  Array.isArray(e?.attributes?.group_members)
    ? (e.attributes.group_members as unknown[]).filter((m): m is string => typeof m === 'string')
    : [];

/**
 * Les enceintes Music Assistant et le groupe de l'appli (maquette « Enceintes
 * — choix et groupe »). L'enceinte de l'appli mène le groupe : cocher une
 * autre enceinte la joint (`media_player.join`), la décocher l'en retire
 * (`unjoin`). Chaque enceinte a son volume ; celui du groupe décale toutes
 * les enceintes d'autant, en gardant l'écart entre elles.
 *
 * Seuls les lecteurs MA simples se groupent : un groupe MA déjà défini
 * (« Maison ») a ses membres fixés dans Music Assistant.
 */
export function MusicSpeakers({ player, onDone }: { player: string; onDone: () => void }) {
  const { t } = useI18n();
  const helpers = useHass(s => s.helpers);
  const entities = useHass(s => s.entities) as Record<string, Entity>;

  // Un groupe défini dans MA (« Maison ») a ses membres fixés là-bas : on les montre, sans les changer.
  const fixed = entities[player]?.attributes?.mass_player_type === 'group';
  // HA liste le meneur en premier : si l'enceinte de l'appli suit un autre groupe, c'est lui qui mène.
  const leader = fixed ? player : (membersOf(entities[player])[0] ?? player);
  const group = [leader, ...membersOf(entities[leader]).filter(id => id !== leader)];
  const speakers = Object.entries(entities)
    .filter(([id, e]) => id.startsWith('media_player.') && e.attributes?.mass_player_type === 'player')
    .map(([id, e]) => ({ id, e, name: friendlyName(e) ?? id }))
    .sort((a, b) => Number(b.id === leader) - Number(a.id === leader) || a.name.localeCompare(b.name));

  // Le curseur suit le doigt ; HA reprend la main dès qu'il publie un nouveau volume.
  const [local, setLocal] = useState<Record<string, number>>({});
  const haVolumes = speakers.map(s => `${s.id}=${volumeOf(s.e)}`).join(',');
  useEffect(() => setLocal({}), [haVolumes]);
  const volume = (id: string) => local[id] ?? volumeOf(entities[id]);
  const send = useDebouncedCallback((volumes: Record<string, number>) => {
    for (const [id, v] of Object.entries(volumes))
      callHAService(helpers, 'media_player', 'volume_set', { entity_id: id }, { volume_level: v });
  }, 150);
  const setVolumes = (volumes: Record<string, number>) => {
    setLocal(l => ({ ...l, ...volumes }));
    send(volumes);
  };

  const toggle = (id: string) =>
    group.includes(id)
      ? callHAService(helpers, 'media_player', 'unjoin', { entity_id: id })
      : callHAService(helpers, 'media_player', 'join', { entity_id: leader }, { group_members: [id] });
  const ungroupAll = () => group.slice(1).forEach(id => callHAService(helpers, 'media_player', 'unjoin', { entity_id: id }));

  const groupVolumes = group.map(volume);
  const names = group.map(id => friendlyName(entities[id]) ?? id);

  const status = (id: string, e: Entity) => {
    if (e.state === 'unavailable') return t('widgets.music.playerOffline');
    if (id === leader) return t(e.state === 'playing' ? 'widgets.music.leaderPlaying' : 'widgets.music.leader');
    if (group.includes(id)) return t('widgets.music.inGroup');
    return t(e.state === 'playing' ? 'widgets.music.playerPlayingShort' : 'widgets.music.inactive');
  };

  return (
    <div className='mt-8 grid items-start gap-8 lg:grid-cols-[1fr_500px] phone:mt-4 phone:gap-4' data-testid='music-speakers'>
      <section className='min-w-0'>
        <h3 className='mb-4 text-[1.375rem] font-semibold phone:mb-2 phone:text-lg phone:font-bold'>
          {t('widgets.music.speakersToGroup')}
        </h3>
        <ul className='flex flex-col gap-3 phone:gap-2'>
          {speakers.map(({ id, e, name }) => {
            const offline = e.state === 'unavailable';
            const checked = group.includes(id);
            return (
              <li
                key={id}
                className='flex h-[92px] items-center gap-6 rounded-[24px] bg-[var(--ds-surface-2)] px-6 phone:h-auto phone:flex-wrap phone:gap-x-3 phone:gap-y-2 phone:rounded-[22px] phone:p-4'
              >
                <button
                  type='button'
                  role='checkbox'
                  aria-checked={checked}
                  aria-label={name}
                  onClick={() => toggle(id)}
                  disabled={offline || id === leader || fixed}
                  className={cn(
                    'flex size-11 shrink-0 items-center justify-center rounded-[14px] phone:size-7 phone:rounded-[8px]',
                    checked
                      ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]'
                      : offline
                        ? 'shadow-[inset_0_0_0_2px_var(--music-raised-2)]'
                        : 'shadow-[inset_0_0_0_2px_var(--music-dim)]'
                  )}
                >
                  {checked && <Check size={26} strokeWidth={3} aria-hidden='true' className='phone:size-[18px]' />}
                </button>
                <span className='flex min-w-0 flex-1 flex-col gap-1 phone:basis-[calc(100%-40px)]'>
                  <span className={cn('truncate text-[1.5rem] font-semibold phone:text-[1.0625rem]', offline && 'text-[var(--music-dim)]')}>
                    {name}
                  </span>
                  <span className='truncate text-[1.0625rem] text-[var(--ds-ink-muted)] phone:text-[0.8125rem]'>{status(id, e)}</span>
                </span>
                {!offline && (
                  <>
                    <PillSlider
                      value={Math.round(volume(id) * 100)}
                      onChange={v => setVolumes({ [id]: v / 100 })}
                      label={t('widgets.music.volumeOf', { name })}
                      valueText={`${Math.round(volume(id) * 100)} %`}
                      bubble={v => `${v} %`}
                      icon={Volume2}
                      track='var(--music-track)'
                      className='h-12 w-[380px] shrink rounded-[24px] phone:h-11 phone:w-auto phone:min-w-0 phone:flex-1 phone:basis-[calc(100%-56px)]'
                    />
                    <span className='w-12 shrink-0 text-right text-[1.25rem] font-semibold tabular-nums phone:w-10 phone:text-[1.0625rem]'>
                      {Math.round(volume(id) * 100)}
                    </span>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Au téléphone, le groupe en cours passe en tête (maquette « Enceintes » du téléphone). */}
      <aside className='flex flex-col rounded-[32px] bg-[var(--ds-surface-2)] p-8 phone:order-first phone:rounded-[22px] phone:p-4'>
        <span className='text-[1rem] font-semibold uppercase text-[var(--ds-ink-muted)] phone:text-xs'>
          {t('widgets.music.currentGroup')}
        </span>
        <span className='mt-2 text-[1.875rem] font-semibold phone:mt-1 phone:text-lg phone:font-bold'>{names.join(', ')}</span>
        <span className='mt-2 text-[1.0625rem] text-[var(--ds-ink-muted)] phone:mt-1 phone:text-[0.8125rem]'>
          {group.length > 1 ? t('widgets.music.groupSize', { count: group.length }) : t('widgets.music.groupAlone')}
        </span>
        <span className='mt-8 text-[1.25rem] font-semibold phone:mt-3 phone:text-[0.9375rem]'>{t('widgets.music.groupVolume')}</span>
        <div className='mt-4 flex items-center gap-4 phone:mt-2 phone:gap-3'>
          <PillSlider
            value={groupVolume(groupVolumes)}
            onChange={v => {
              const next = shiftVolumes(groupVolumes, v);
              setVolumes(Object.fromEntries(group.map((id, i) => [id, next[i]])));
            }}
            label={t('widgets.music.groupVolume')}
            valueText={`${groupVolume(groupVolumes)} %`}
            bubble={v => `${v} %`}
            icon={Volume2}
            track='var(--music-track)'
            className='h-[72px] flex-1 rounded-[36px] phone:h-11 phone:rounded-[22px]'
          />
          <span className='w-10 text-right text-[1.75rem] font-semibold tabular-nums phone:text-lg'>{groupVolume(groupVolumes)}</span>
        </div>
        {group.length > 1 && (
          <p className='mt-4 text-[1rem] text-[var(--ds-ink-muted)] phone:mt-2 phone:text-[0.8125rem]'>
            {t(fixed ? 'widgets.music.fixedGroupHint' : 'widgets.music.groupVolumeHint')}
          </p>
        )}
        <div className='mt-8 flex flex-col gap-3 phone:mt-4 phone:flex-row-reverse phone:gap-2'>
          <button
            type='button'
            onClick={onDone}
            className='flex h-16 items-center justify-center rounded-[32px] bg-[var(--ds-tile-on)] text-[1.25rem] font-semibold text-[var(--ds-tile-on-ink)] phone:h-[52px] phone:flex-1 phone:text-base'
          >
            {t('widgets.music.done')}
          </button>
          <button
            type='button'
            onClick={ungroupAll}
            disabled={group.length < 2 || fixed}
            className='flex h-16 items-center justify-center rounded-[32px] bg-[var(--ds-surface-3)] text-[1.25rem] font-semibold disabled:opacity-40 phone:h-[52px] phone:flex-1 phone:text-base'
          >
            {t('widgets.music.ungroupAll')}
          </button>
        </div>
      </aside>
    </div>
  );
}
