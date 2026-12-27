import type { ReactNode } from 'react';
import { Cable, DoorOpen, MapPin, SquareDashed, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';

/**
 * Le panneau d'édition d'une maquette : quatre onglets — Maquette, Ambiance,
 * Ouvertures, Éléments —, un seul ouvert à la fois, ou aucun ; en bas, toujours
 * visibles, les outils et ce qu'un clic fera. Sa hauteur est bornée : au-delà,
 * l'onglet défile, et la maquette reste à l'écran.
 */

export type SettingsTab = 'model' | 'ambiance' | 'openings' | 'elements';

/** Ce que pose un clic sur la maquette. */
export type Tool = 'chip' | 'part' | 'room' | 'cable';

export interface SettingsTabSpec {
  id: SettingsTab;
  icon: LucideIcon;
  label: string;
  /** Nombre d'éléments de l'onglet, en pastille ; rien à zéro. */
  badge?: number;
  content: ReactNode;
}

const TOOLS: { id: Tool; icon: LucideIcon; label: string }[] = [
  { id: 'chip', icon: MapPin, label: 'layout.floorplan.toolChip' },
  { id: 'part', icon: DoorOpen, label: 'layout.floorplan.toolPart' },
  { id: 'room', icon: SquareDashed, label: 'layout.floorplan.toolRoom' },
  { id: 'cable', icon: Cable, label: 'layout.floorplan.toolCable' },
];

export function SettingsPanel({
  tabs,
  tab,
  onTab,
  tool,
  onTool,
  hint,
  left,
}: {
  tabs: SettingsTabSpec[];
  /** Onglet ouvert — `null` : le panneau replié sur ses onglets et ses outils. */
  tab: SettingsTab | null;
  onTab: (tab: SettingsTab | null) => void;
  tool: Tool;
  onTool: (tool: Tool) => void;
  /** Ce qu'un clic fera, selon l'outil. */
  hint: string;
  /** Décalage depuis le bord gauche (px) : à droite de la colonne de widgets. */
  left?: number;
}) {
  const { t } = useI18n();
  const open = tabs.find(spec => spec.id === tab);
  return (
    <div
      className='absolute left-2 top-2 z-30 w-76 max-w-[calc(100%-1rem)] max-h-[calc(100%-1rem)] flex flex-col gap-2 p-2.5 rounded-2xl bg-[var(--ds-surface-1)] shadow-[var(--ds-shadow-sheet)]'
      style={left ? { left } : undefined}
    >
      <div
        role='tablist'
        data-tour='floorplan-settings'
        aria-label={t('layout.floorplan.settings')}
        className='shrink-0 flex gap-2 p-0.5 rounded-[var(--ds-radius-md)] bg-[var(--ds-surface-2)] border border-[var(--ds-surface-3)]'
      >
        {tabs.map(({ id, icon: Icon, label, badge }) => (
          <button
            key={id}
            role='tab'
            id={`floorplan-tab-${id}`}
            aria-selected={tab === id}
            aria-controls={tab === id ? `floorplan-tabpanel-${id}` : undefined}
            // Un onglet ouvert se referme d'un second clic : la maquette retrouve sa place.
            onClick={() => onTab(tab === id ? null : id)}
            className={cn(
              'relative flex min-h-11 flex-auto flex-col items-center justify-center gap-0.5 rounded-[var(--ds-radius-sm)] text-xs font-medium transition-colors',
              tab === id ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]' : 'text-[var(--ds-ink-muted)]'
            )}
          >
            <Icon size={14} />
            {label}
            {!!badge && (
              <span
                aria-hidden
                className={cn(
                  'absolute top-0.5 right-1 min-w-4 px-1 rounded-full text-xs leading-[14px] font-semibold tabular-nums',
                  tab === id ? 'bg-[var(--ds-tile-on-ink)] text-[var(--ds-tile-on)]' : 'bg-[var(--ds-surface-3)] text-[var(--ds-ink)]'
                )}
              >
                {badge}
              </span>
            )}
          </button>
        ))}
      </div>
      {open && (
        <div
          role='tabpanel'
          id={`floorplan-tabpanel-${open.id}`}
          aria-labelledby={`floorplan-tab-${open.id}`}
          className='min-h-0 overflow-y-auto flex flex-col gap-2 -mr-1.5 pr-1.5'
        >
          {open.content}
        </div>
      )}
      <div
        role='group'
        data-tour='floorplan-tools'
        aria-label={t('layout.floorplan.tool')}
        className='shrink-0 flex gap-2 p-0.5 rounded-[var(--ds-radius-sm)] bg-[var(--ds-surface-2)] border border-[var(--ds-surface-3)]'
      >
        {TOOLS.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            onClick={() => onTool(id)}
            aria-pressed={tool === id}
            className={cn(
              'flex min-h-11 min-w-11 flex-auto flex-col items-center justify-center gap-0.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors',
              tool === id ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]' : 'text-[var(--ds-ink-muted)]'
            )}
          >
            <Icon size={14} className='shrink-0' /> {t(label)}
          </button>
        ))}
      </div>
      <p className='shrink-0 text-xs text-[var(--ds-ink-muted)] px-0.5'>{hint}</p>
    </div>
  );
}

/** Un réglage qu'on coche, sur sa ligne. */
export function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className='flex items-center justify-between gap-3 min-h-11 px-2 py-1.5 rounded-[var(--ds-radius-sm)] bg-[var(--ds-surface-2)] text-xs text-[var(--ds-ink)] cursor-pointer select-none'>
      {label}
      <input type='checkbox' checked={checked} onChange={e => onChange(e.target.checked)} className='accent-[var(--ds-accent)] shrink-0' />
    </label>
  );
}

/** Onglet sans rien encore : ce qu'on peut y faire. */
export function EmptyTab({ children }: { children: ReactNode }) {
  return <p className='px-1 py-2 text-xs leading-snug text-[var(--ds-ink-muted)]'>{children}</p>;
}

/** Deux ou trois choix exclusifs, en boutons accolés. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; icon?: LucideIcon; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div
      role='group'
      aria-label={label}
      className='flex flex-wrap gap-2 p-0.5 rounded-[var(--ds-radius-sm)] bg-[var(--ds-surface-2)] border border-[var(--ds-surface-3)] w-fit'
    >
      {options.map(({ id, icon: Icon, label: text }) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          aria-pressed={value === id}
          className={cn(
            'flex min-h-11 min-w-11 items-center justify-center gap-1.5 px-2.5 rounded-md text-xs font-medium transition-colors',
            value === id ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]' : 'text-[var(--ds-ink-muted)]'
          )}
        >
          {Icon && <Icon size={12} />} {text}
        </button>
      ))}
    </div>
  );
}
