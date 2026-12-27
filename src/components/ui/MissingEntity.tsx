import { useRef } from 'react';
import type { LucideIcon } from 'lucide-react';
import { CardPlaceholder } from './CardPlaceholder';
import { useWidgetSize } from '@/hooks/useWidgetSize';
import { useI18n } from '@/i18n';

/** Tuile entière dont l'appareil manque (jamais choisi, renommé ou supprimé) : elle dit quoi faire. */
export function MissingEntity({ icon, text }: { icon: LucideIcon; text?: string }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const size = useWidgetSize(ref);
  return (
    <div
      ref={ref}
      className='h-full overflow-hidden rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-2)] p-[var(--ds-space-3)] text-[var(--ds-ink)]'
    >
      <CardPlaceholder
        icon={icon}
        text={text ?? t('common.entityNotFound')}
        hint={t('common.missingEntityHint')}
        compact={size.squat || size.w === 'xs' || size.h === 'short'}
      />
    </div>
  );
}
