import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useHass } from '@hakit/core';
import { Sheet } from '@/components/ds/Sheet';
import { useI18n } from '@/i18n';
import { friendlyName } from '@/lib/ha-service';
import type { WidgetMeta } from './widget-meta';

/** L'appareil que montrera le widget : une liste, un appui l'ajoute. */
export function EntityPickerSheet({
  meta,
  samples,
  onClose,
  onPick,
}: {
  /** `null` : fermée. */
  meta: WidgetMeta | null;
  /** Entités d'exemple des vignettes : pas à proposer. */
  samples: ReadonlySet<string>;
  onClose: () => void;
  onPick: (entityId: string) => void;
}) {
  const { t } = useI18n();
  return (
    <Sheet
      open={!!meta}
      onClose={onClose}
      title={t('layout.chooseEntity')}
      subtitle={meta ? t(meta.label) : undefined}
      closeLabel={t('common.close')}
    >
      {meta && <EntityList key={meta.type} domain={meta.entityDomain!} samples={samples} onPick={onPick} />}
    </Sheet>
  );
}

function EntityList({ domain, samples, onPick }: { domain: string; samples: ReadonlySet<string>; onPick: (entityId: string) => void }) {
  const { t } = useI18n();
  const all = useHass(s => s.entities);
  const [search, setSearch] = useState('');
  const entities = useMemo(() => {
    const q = search.toLowerCase();
    return Object.entries(all ?? {})
      .filter(([id]) => id.startsWith(`${domain}.`) && !samples.has(id))
      .map(([id, e]) => ({ id, name: friendlyName(e) ?? id }))
      .filter(e => !q || e.id.toLowerCase().includes(q) || e.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [all, domain, samples, search]);

  return (
    <>
      <label className='flex h-12 shrink-0 items-center gap-2 rounded-full bg-[var(--ds-surface-3)] px-4 focus-within:outline-2 focus-within:outline-[var(--ds-ink)]'>
        <Search size={18} aria-hidden='true' className='shrink-0 text-[var(--ds-ink-muted)]' />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={t('layout.searchInDomain', { domain })}
          aria-label={t('layout.searchInDomain', { domain })}
          className='min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[var(--ds-ink-muted)]'
        />
      </label>
      {entities.length === 0 ? (
        <p className='py-6 text-center text-base text-[var(--ds-ink-muted)]'>{t('layout.noEntityFound', { domain })}</p>
      ) : (
        <ul className='flex flex-col gap-2'>
          {entities.map(e => (
            <li key={e.id}>
              <button
                type='button'
                onClick={() => onPick(e.id)}
                className='flex min-h-14 w-full flex-col justify-center rounded-[var(--ds-radius-lg)] bg-[var(--ds-sheet-section)] px-4 py-2 text-left active:brightness-125'
              >
                <span className='max-w-full truncate text-base font-semibold'>{e.name}</span>
                <span className='max-w-full truncate text-sm text-[var(--ds-ink-muted)]'>{e.id}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
