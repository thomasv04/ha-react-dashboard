import { useMemo, useState } from 'react';
import {
  Blinds,
  Bot,
  ChevronLeft,
  Clock,
  Fan,
  Lightbulb,
  Lock,
  Play,
  Search,
  Sparkles,
  Speaker,
  Thermometer,
  ToggleRight,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAreas, useHass } from '@hakit/core';
import { SwitchTrack } from '@/components/ds/Switch';
import { useMoreInfo } from '@/context/MoreInfoContext';
import { modalTypeFor } from '@/components/modals/more-info-registry';
import { callHAService, friendlyName } from '@/lib/ha-service';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { PHONE_ROUND, PHONE_TOP } from './PhoneShell';
import { SEARCH_DOMAINS, TOGGLE_DOMAINS, pushRecent, searchDevices, type SearchDomain, type SearchItem } from './device-search';

const RECENT_KEY = 'ha-dashboard-phone-search-recent';
/** Au-delà, la liste devient un défilement sans fin : mieux vaut préciser. */
const MAX_RESULTS = 40;

const ICONS: Record<SearchDomain, LucideIcon> = {
  light: Lightbulb,
  switch: ToggleRight,
  cover: Blinds,
  fan: Fan,
  climate: Thermometer,
  lock: Lock,
  media_player: Speaker,
  vacuum: Bot,
  input_boolean: ToggleRight,
  scene: Sparkles,
  script: Play,
};

const readRecent = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
};

/**
 * La recherche d'appareils (maquette « Recherche d'appareils ») : un champ qui
 * filtre par nom, pièce et domaine ; les résultats par rubrique, un
 * interrupteur pour ce qui s'allume, un appui ouvre la fiche. Les recherches
 * récentes sous le champ.
 */
export function PhoneSearch({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  const { openMoreInfo } = useMoreInfo();
  const areas = useAreas();
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState(readRecent);
  // En texte : une liste neuve à chaque mise à jour de HA re-rendrait l'écran pour rien.
  const names = useHass(s =>
    Object.keys(s.entities)
      .filter(id => (SEARCH_DOMAINS as readonly string[]).includes(id.split('.')[0]))
      .map(id => `${id}\t${friendlyName(s.entities[id]) ?? id}`)
      .join('\n')
  );

  const items = useMemo<SearchItem[]>(() => {
    const areaOf = new Map(areas.flatMap(a => a.entities.map(e => [e.entity_id, a.name] as const)));
    return names
      ? names.split('\n').map(line => {
          const [id, name] = line.split('\t');
          return { id, name, area: areaOf.get(id) ?? '', domain: id.split('.')[0] as SearchDomain };
        })
      : [];
  }, [names, areas]);

  const keywords = useMemo(() => Object.fromEntries(SEARCH_DOMAINS.map(d => [d, t(`layout.phone.search.keywords.${d}`)])), [t]);
  const results = searchDevices(items, query, keywords).slice(0, MAX_RESULTS);

  const open = (id: string) => {
    const next = pushRecent(recent, query);
    setRecent(next);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    openMoreInfo(id, modalTypeFor(id), id, null);
  };

  return (
    <div className={cn('flex flex-col gap-3 px-4 pb-(--reserve-phone-music)', PHONE_TOP)}>
      <div className='flex items-center gap-2'>
        <button onClick={onBack} aria-label={t('layout.phone.back')} title={t('layout.phone.back')} className={PHONE_ROUND}>
          <ChevronLeft size={22} aria-hidden='true' />
        </button>
        <label className='flex h-12 min-w-0 flex-1 items-center gap-2 rounded-full bg-[var(--ds-surface-2)] pl-4 pr-2 focus-within:ring-2 focus-within:ring-[var(--ds-cool)]'>
          <Search size={18} aria-hidden='true' className='shrink-0 text-[var(--ds-ink-muted)]' />
          <input
            type='search'
            autoFocus
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={t('layout.phone.search.placeholder')}
            aria-label={t('layout.phone.search.title')}
            className='min-w-0 flex-1 bg-transparent text-base outline-none focus-visible:outline-none! placeholder:text-[var(--ds-ink-muted)] [&::-webkit-search-cancel-button]:hidden'
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              aria-label={t('layout.phone.search.clear')}
              title={t('layout.phone.search.clear')}
              className='touch-target flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--ds-surface-3)]'
            >
              <X size={14} aria-hidden='true' />
            </button>
          )}
        </label>
      </div>

      {recent.length > 0 && (
        <div className='-mr-4 flex items-center gap-2 overflow-x-auto pr-4 scrollbar-none'>
          <Clock size={16} aria-label={t('layout.phone.search.recent')} className='shrink-0 text-[var(--ds-ink-muted)]' />
          {recent.map(r => (
            <button
              key={r}
              onClick={() => setQuery(r)}
              className='h-11 shrink-0 rounded-full bg-[var(--ds-surface-2)] px-4 text-sm font-semibold'
            >
              {r}
            </button>
          ))}
        </div>
      )}

      {query.trim() && results.length === 0 && (
        <p className='py-12 text-center text-[0.9375rem] text-[var(--ds-ink-muted)]'>
          {t('layout.phone.search.empty', { query: query.trim() })}
        </p>
      )}

      {SEARCH_DOMAINS.map(domain => {
        const rows = results.filter(r => r.domain === domain);
        if (!rows.length) return null;
        return (
          <section key={domain} className='flex flex-col gap-2'>
            <h2 className='mt-1 text-[0.8125rem] font-semibold uppercase tracking-wide text-[var(--ds-ink-muted)]'>
              {t(`layout.phone.search.domains.${domain}`)}
            </h2>
            {rows.map(item => (
              <ResultRow key={item.id} item={item} onOpen={() => open(item.id)} />
            ))}
          </section>
        );
      })}

      {results.length > 0 && <p className='text-center text-[0.8125rem] text-[var(--ds-ink-muted)]'>{t('layout.phone.search.hint')}</p>}
    </div>
  );
}

function ResultRow({ item, onOpen }: { item: SearchItem; onOpen: () => void }) {
  const { t } = useI18n();
  const helpers = useHass(s => s.helpers);
  const state = useHass(s => s.entities[item.id]?.state ?? 'unavailable');
  const position = useHass(s => s.entities[item.id]?.attributes.current_position as number | undefined);
  const toggles = TOGGLE_DOMAINS.includes(item.domain) && state !== 'unavailable';
  const on = state === 'on';
  const Icon = ICONS[item.domain];
  const stateText =
    item.domain === 'cover' && typeof position === 'number'
      ? `${position} %`
      : ['on', 'off', 'unavailable', 'unknown'].includes(state)
        ? t(`common.${state}`)
        : state;

  return (
    <div className='flex h-16 items-center gap-3 rounded-[18px] bg-[var(--ds-surface-2)] px-3'>
      <button onClick={onOpen} className='flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left'>
        <span
          aria-hidden='true'
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-full',
            on ? 'bg-[var(--ds-warm-light)] text-[var(--ds-warm-light-ink)]' : 'bg-[var(--ds-surface-3)] text-[var(--ds-ink-muted)]'
          )}
        >
          <Icon size={20} />
        </span>
        <span className='min-w-0'>
          <span className='block truncate text-[0.9375rem] font-semibold'>{item.name}</span>
          <span className='block truncate text-[0.8125rem] text-[var(--ds-ink-muted)]'>
            {item.area ? `${item.area} · ${stateText}` : stateText}
          </span>
        </span>
      </button>
      {toggles && (
        <button
          role='switch'
          aria-checked={on}
          aria-label={item.name}
          onClick={() => callHAService(helpers, item.domain, 'toggle', { entity_id: item.id })}
          className='flex h-11 shrink-0 items-center'
        >
          <SwitchTrack on={on} />
        </button>
      )}
    </div>
  );
}
