import type { CSSProperties, ReactNode } from 'react';
import { Plus, Trash2, X, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';

/**
 * Ce qu'on pose ou dessine sur la maquette — pastilles, pièces, portes et
 * volets, câbles — partage sa fenêtre, sa grille de sortes et sa liste.
 */

/** Fenêtre de ce qu'on pose ou vient de dessiner : son titre, de quoi l'abandonner, ses réglages. */
export function DraftPopover({
  title,
  style,
  around,
  onCancel,
  children,
}: {
  title: string;
  /** Où l'ouvrir, sur le plan… */
  style?: CSSProperties;
  /** …ou à côté de l'élément qu'elle règle. */
  around?: Around;
  onCancel: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div
      role='dialog'
      aria-label={title}
      onClick={e => e.stopPropagation()}
      className='absolute z-40 w-64 p-2 rounded-[var(--ds-radius-md)] bg-[var(--ds-surface-1)] shadow-[var(--ds-shadow-sheet)] cursor-default flex flex-col gap-2'
      style={around ? besideStyle(around) : style}
    >
      <div className='flex items-center justify-between px-1'>
        <span className='text-xs text-[var(--ds-ink-muted)]'>{title}</span>
        <button
          onClick={onCancel}
          aria-label={t('common.cancel')}
          className='-mr-1 flex size-11 items-center justify-center rounded-full text-[var(--ds-ink-muted)]'
        >
          <X size={16} />
        </button>
      </div>
      {children}
    </div>
  );
}

/** Emprise d'un élément à l'écran, en % du plan : de sa gauche à sa droite, à sa hauteur. */
export type Around = { left: number; right: number; y: number };

/**
 * Où ouvrir la fenêtre d'un élément : à côté de lui, pas dessus — on doit voir
 * l'aperçu —, du côté où il reste le plus de place.
 */
function besideStyle(around: Around): CSSProperties {
  const toRight = 100 - around.right > around.left;
  return {
    ...(toRight ? { left: `calc(${around.right}% + 2rem)` } : { right: `calc(${100 - around.left}% + 2rem)` }),
    top: `clamp(0.5rem, calc(${around.y}% - 6rem), calc(100% - 15rem))`,
  };
}

/** Les sortes d'un élément, en boutons : celle qu'on a devinée, qu'on peut changer. */
export function KindGrid<K extends string>({
  kinds,
  value,
  onChange,
  icons,
  colors,
  label,
}: {
  kinds: readonly K[];
  /** `null` : aucune n'est encore choisie. */
  value: K | null;
  onChange: (kind: K) => void;
  icons: Record<K, LucideIcon>;
  colors?: Record<K, string>;
  label: (kind: K) => string;
}) {
  return (
    <div className='grid grid-cols-4 gap-2'>
      {kinds.map(kind => {
        const Icon: LucideIcon = icons[kind];
        return (
          <button
            key={kind}
            onClick={() => onChange(kind)}
            aria-pressed={value === kind}
            className={cn(
              'flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 py-1.5 rounded-[var(--ds-radius-sm)] text-xs border transition-colors',
              value === kind
                ? 'bg-[var(--ds-surface-3)] border-[var(--ds-surface-3)] text-[var(--ds-ink)]'
                : 'bg-[var(--ds-surface-2)] border-[var(--ds-surface-3)] text-[var(--ds-ink-muted)]'
            )}
          >
            <Icon size={14} style={colors ? { color: colors[kind] } : undefined} />
            {label(kind)}
          </button>
        );
      })}
    </div>
  );
}

/** Ce qu'on a dessiné sur la maquette, pour le retirer. */
export function DrawnList({
  title,
  removeLabel,
  items,
  onRemove,
  add,
}: {
  title: string;
  removeLabel: string;
  items: { id: string; label: string; icon: LucideIcon; color?: string }[];
  onRemove: (id: string) => void;
  /** Sous la liste, de quoi y ajouter — enfoncé, le prochain clic sur la maquette pose : elle s'affiche alors même vide. */
  add?: { label: string; armed: boolean; onArm: () => void };
}) {
  if (!items.length && !add) return null;
  return (
    <div className='flex flex-col gap-2'>
      <span className='text-xs text-[var(--ds-ink-muted)] px-0.5'>{title}</span>
      {items.map(({ id, label, icon: Icon, color }) => (
        <div
          key={id}
          className='flex min-h-11 items-center gap-2 pl-2 rounded-[var(--ds-radius-sm)] bg-[var(--ds-surface-2)] text-xs text-[var(--ds-ink)]'
        >
          <Icon size={13} className='shrink-0 text-[var(--ds-ink-muted)]' fill={color ?? 'none'} />
          <span className='flex-1 truncate'>{label}</span>
          <button
            onClick={() => onRemove(id)}
            title={removeLabel}
            aria-label={`${removeLabel} : ${label}`}
            className='flex size-11 shrink-0 items-center justify-center text-[var(--ds-alert-text)]'
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      {add && (
        <button
          onClick={add.onArm}
          aria-pressed={add.armed}
          className={cn(
            'flex items-center justify-center gap-1.5 min-h-11 px-2.5 py-1.5 rounded-[var(--ds-radius-sm)] text-xs font-medium border transition-colors',
            add.armed
              ? 'bg-[var(--ds-surface-3)] border-[var(--ds-warm-light)] text-[var(--ds-warm-text)]'
              : 'bg-[var(--ds-surface-2)] border-[var(--ds-surface-3)] text-[var(--ds-ink)]'
          )}
        >
          <Plus size={13} /> {add.label}
        </button>
      )}
    </div>
  );
}
