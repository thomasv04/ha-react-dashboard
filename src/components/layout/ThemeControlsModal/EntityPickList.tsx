import { ArrowUp } from 'lucide-react';
import { SwitchTrack } from '@/components/ds/Switch';

/**
 * Des entités à cocher, dans l'ordre choisi : les cochées d'abord, chacune
 * montée d'un cran à la flèche ; les autres ensuite. Sert aux réglages du
 * téléphone (caméras, actions rapides, onglets).
 */
export function EntityPickList({
  all,
  nameOf,
  shown,
  onChange,
  moveUpLabel,
  showIds = true,
}: {
  all: string[];
  nameOf: (id: string) => string;
  /** Les cochées, dans leur ordre. */
  shown: string[];
  onChange: (next: string[]) => void;
  moveUpLabel: (name: string) => string;
  /** L'identifiant sous le nom : utile pour une entité, pas pour une page. */
  showIds?: boolean;
}) {
  const toggle = (id: string) => onChange(shown.includes(id) ? shown.filter(c => c !== id) : [...shown, id]);
  const moveUp = (id: string) => {
    const i = shown.indexOf(id);
    const next = [...shown];
    [next[i - 1], next[i]] = [next[i], next[i - 1]];
    onChange(next);
  };
  const rows = [...shown, ...all.filter(id => !shown.includes(id))];

  return (
    <ul className='flex flex-col'>
      {rows.map(id => {
        const on = shown.includes(id);
        const index = shown.indexOf(id);
        return (
          <li key={id} className='flex min-h-14 items-center gap-2'>
            <button
              role='switch'
              aria-checked={on}
              onClick={() => toggle(id)}
              className='flex min-w-0 flex-1 items-center gap-3 py-2 text-left'
            >
              <SwitchTrack on={on} />
              <span className='min-w-0'>
                <span className='block truncate text-[1.0625rem] font-semibold'>{nameOf(id)}</span>
                {showIds && <span className='block truncate text-[0.8125rem] text-[var(--ds-ink-muted)]'>{id}</span>}
              </span>
            </button>
            {on && index > 0 && (
              <button
                onClick={() => moveUp(id)}
                aria-label={moveUpLabel(nameOf(id))}
                title={moveUpLabel(nameOf(id))}
                className='flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--ds-surface-3)]'
              >
                <ArrowUp size={18} aria-hidden='true' />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
