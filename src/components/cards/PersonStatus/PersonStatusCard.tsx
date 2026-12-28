import { User } from 'lucide-react';
import { useHaUrl } from '@/hooks/useHaUrl';
import { useSafeEntity } from '@/hooks/useSafeEntity';
import { useWidgetConfig } from '@/context/WidgetConfigContext';
import { useWidgetId } from '@/components/layout/DashboardGrid';
import type { PersonStatusConfig, PersonEntry } from '@/types/widget-configs';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { MissingEntity } from '@/components/ui/MissingEntity';
import { friendlyName } from '@/lib/ha-service';
import { getZoneLabel, normalizeZone } from './zone';

// ── Single person pill ────────────────────────────────────────────────────────
function PersonPill({ entry }: { entry: PersonEntry }) {
  const { t } = useI18n();
  const resolve = useHaUrl();
  const entity = useSafeEntity(entry.entityId);

  if (!entity) {
    return (
      <p className='shrink-0 text-sm text-[var(--ds-ink-muted)]'>
        {entry.name ?? entry.entityId} : {t('common.entityNotFound').toLowerCase()}
      </p>
    );
  }

  const name = entry.name ?? friendlyName(entity) ?? entry.entityId;
  const zone = entity.state;
  const isHome = normalizeZone(zone) === 'home';
  const rawPicture = entity.attributes.entity_picture as string | undefined;
  const zoneLabel = getZoneLabel(zone, t);

  // Chemin relatif de HA (`/api/image/person.xxx/…`) : résolu sur l'instance connectée.
  const picture = resolve(rawPicture);

  return (
    <div
      className={cn(
        'flex shrink-0 items-center gap-3 rounded-[var(--ds-radius-pill)] py-2 pl-2 pr-4',
        isHome ? 'bg-[var(--ds-surface-2)]' : 'bg-[var(--ds-surface-2)] opacity-60'
      )}
    >
      {/* Avatar, cerclé de vert quand la personne est à la maison */}
      {picture ? (
        <img
          src={picture}
          alt=''
          className={cn('size-12 shrink-0 rounded-full object-cover', isHome ? 'ring-[3px] ring-[var(--ds-good)]' : 'grayscale')}
        />
      ) : (
        <span
          aria-hidden='true'
          className={cn(
            'flex size-12 shrink-0 items-center justify-center rounded-full bg-[var(--ds-surface-3)]',
            isHome && 'ring-[3px] ring-[var(--ds-good)]'
          )}
        >
          <User size={20} className='text-[var(--ds-ink-muted)]' />
        </span>
      )}

      <div className='flex min-w-0 flex-col'>
        <span className='truncate text-[1.0625rem] font-semibold leading-tight text-[var(--ds-ink)]'>{name}</span>
        <span className={cn('truncate text-sm', isHome ? 'text-[var(--ds-good-text)]' : 'text-[var(--ds-ink-muted)]')}>{zoneLabel}</span>
      </div>
    </div>
  );
}

// ── Main widget ────────────────────────────────────────────────────────────────
export function PersonStatusCard() {
  const { t } = useI18n();
  const { getWidgetConfig } = useWidgetConfig();
  const widgetId = useWidgetId();
  const config = getWidgetConfig<PersonStatusConfig>(widgetId || 'person');
  const persons = config?.persons ?? [];

  if (persons.length === 0) {
    return <MissingEntity icon={User} text={t('widgets.person.noPeople')} />;
  }

  return (
    <div className='flex h-full items-center gap-3 overflow-x-auto px-1 scrollbar-none'>
      {persons.map(entry => (
        <PersonPill key={entry.entityId} entry={entry} />
      ))}
    </div>
  );
}
