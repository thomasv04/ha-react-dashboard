import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

type PlaceholderTone = 'empty' | 'error' | 'loading';

/** Couleur par ton, lisible dans les deux thèmes : le texte et l'icône pleins, la tuile diluée. */
const TONE_COLOR: Record<PlaceholderTone, string> = {
  empty: 'var(--ds-ink-muted)',
  error: 'var(--ds-alert-text)',
  loading: 'var(--ds-ink-muted)',
};
const dilute = (color: string, percent: number) => `color-mix(in srgb, ${color} ${percent}%, transparent)`;

interface CardPlaceholderProps {
  icon: LucideIcon;
  text: string;
  tone?: PlaceholderTone;
  /** Sous-titre optionnel : ce que l'utilisateur peut faire pour remplir la card. */
  hint?: string;
  /** Card écrasée : l'icône et le texte, puis le sous-titre s'il a la place ; sinon il passe dans l'infobulle. */
  compact?: boolean;
}

/**
 * État vide partagé par toutes les cards liste/agenda/entité manquante.
 * L'icône du widget dans une tuile, comme sur les cards remplies : un vide
 * ressemble à une card en attente et non à une card cassée.
 */
export function CardPlaceholder({ icon: Icon, text, tone = 'empty', hint, compact = false }: CardPlaceholderProps) {
  const color = TONE_COLOR[tone];

  if (compact) {
    return (
      <div
        className='h-full w-full flex items-center justify-center gap-2 px-1 [container-type:size]'
        title={hint ? `${text}. ${hint}` : text}
      >
        <Icon size={13} style={{ color }} className={cn('shrink-0', tone === 'loading' && 'animate-pulse')} />
        <span className='flex min-w-0 flex-col gap-1 text-xs' style={{ color }}>
          <span className='line-clamp-3'>{text}</span>
          {hint && (
            <span className='sr-only [@container((min-height:6.5rem)_or_(min-width:15rem))]:not-sr-only [@container((min-height:6.5rem)_or_(min-width:15rem))]:text-[var(--ds-ink-muted)]'>
              {hint}
            </span>
          )}
        </span>
      </div>
    );
  }

  return (
    <div className='h-full flex flex-col items-center justify-center gap-2 px-3 text-center'>
      <div
        className='w-11 h-11 rounded-[var(--ds-radius-lg)] border flex items-center justify-center shrink-0'
        style={{
          background: dilute(color, 8),
          borderColor: dilute(color, 16),
        }}
      >
        <Icon size={19} strokeWidth={1.6} className={cn(tone === 'loading' && 'animate-pulse')} style={{ color }} />
      </div>

      <div className='flex flex-col gap-1 min-w-0'>
        <span className='text-sm font-medium leading-tight' style={{ color }}>
          {text}
        </span>
        {hint && <span className='text-xs leading-tight text-[var(--ds-ink-muted)]'>{hint}</span>}
      </div>
    </div>
  );
}
