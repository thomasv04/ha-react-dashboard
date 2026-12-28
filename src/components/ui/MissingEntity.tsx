import { useRef, type ComponentProps } from 'react';
import { LoaderCircle, type LucideIcon } from 'lucide-react';
import { CardPlaceholder } from './CardPlaceholder';
import { useWidgetSize } from '@/hooks/useWidgetSize';
import { useI18n } from '@/i18n';

/** Tuile entière réduite à un message, à la mesure de sa place. */
function MessageTile(props: Omit<ComponentProps<typeof CardPlaceholder>, 'compact'>) {
  const ref = useRef<HTMLDivElement>(null);
  const size = useWidgetSize(ref);
  return (
    <div
      ref={ref}
      className='h-full overflow-hidden rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-2)] p-[var(--ds-space-3)] text-[var(--ds-ink)]'
    >
      <CardPlaceholder {...props} compact={size.squat || size.w === 'xs' || size.h === 'short'} />
    </div>
  );
}

/** Tuile entière dont l'appareil manque (jamais choisi, renommé ou supprimé) : elle dit quoi faire. */
export function MissingEntity({ icon, text }: { icon: LucideIcon; text?: string }) {
  const { t } = useI18n();
  return <MessageTile icon={icon} text={text ?? t('common.entityNotFound')} hint={t('common.missingEntityHint')} />;
}

/** Tuile dont le code arrive encore : sans elle, une connexion lente laisse un trou. */
export function LoadingTile() {
  const { t } = useI18n();
  return <MessageTile icon={LoaderCircle} text={t('common.loading')} tone='loading' />;
}
