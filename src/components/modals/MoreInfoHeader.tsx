import type { LucideIcon } from 'lucide-react';
import { iconTint } from '@/lib/accent';
import { useI18n } from '@/i18n';
import { isMissingState, readableState } from '@/i18n/translate-or';

interface MoreInfoHeaderProps {
  icon: LucideIcon;
  name: string;
  state: string;
  unit?: string;
  /** Teinte de l'icône. */
  stateColor?: string;
  /** Optional image URL (e.g. person avatar) */
  image?: string;
}

/**
 * En-tête du panneau d'appareil : le nom centré en gras, l'état dessous. Le
 * bouton de fermeture de la coque occupe le coin droit — la marge gauche le
 * compense pour que le titre reste au milieu.
 */
export function MoreInfoHeader({ icon: Icon, name, state, unit, stateColor, image }: MoreInfoHeaderProps) {
  const { t } = useI18n();
  return (
    <div className='mb-6 flex flex-col items-center gap-2 px-12 text-center max-[15rem]:px-0 max-[15rem]:pt-12'>
      {image ? (
        <img src={image} alt={name} className='size-16 rounded-full object-cover' />
      ) : (
        <Icon size={28} aria-hidden='true' style={{ color: stateColor && iconTint(stateColor) }} className='text-[var(--ds-ink-muted)]' />
      )}
      <div className='min-w-0 max-w-full'>
        <h2 className='text-[1.375rem] font-bold leading-tight wrap-anywhere'>{name}</h2>
        <p className='text-[0.9375rem] font-semibold text-[var(--ds-ink-muted)]'>
          {readableState(state, t)}
          {unit && !isMissingState(state) && ` ${unit}`}
        </p>
      </div>
    </div>
  );
}
