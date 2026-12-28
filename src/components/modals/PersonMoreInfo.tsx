import { User, MapPin } from 'lucide-react';
import { useSafeEntity } from '@/hooks/useSafeEntity';
import { useWidgetConfig } from '@/context/WidgetConfigContext';
import { MoreInfoHeader } from './MoreInfoHeader';
import { MoreInfoLayout } from './MoreInfoLayout';
import { InfoSidebar, type SidebarModule } from './sidebar';
import type { ChipCardConfig, PersonStatusConfig } from '@/types/widget-types';
import { useI18n } from '@/i18n';
import { friendlyName } from '@/lib/ha-service';
import { getZoneLabel } from '@/components/cards/PersonStatus/zone';

export default function PersonMoreInfo({ entityId, widgetId }: { entityId: string; widgetId: string }) {
  const { t } = useI18n();
  const { getWidgetConfig } = useWidgetConfig();
  const config = getWidgetConfig<PersonStatusConfig>(widgetId);
  // Ouverte par une pastille : le nom choisi dessus.
  const chipName = getWidgetConfig<ChipCardConfig>(widgetId)?.name;
  const showInfoPanel = config?.showInfoPanel !== false;

  // Use first person entity from config or fallback to entityId
  const personEntityId = entityId || config?.persons?.[0]?.entityId || '';
  const entity = useSafeEntity(personEntityId);

  if (!entity) return <div className='p-12 text-[var(--ds-ink-muted)] text-center'>{t('common.entityNotFound')}</div>;

  const name = config?.persons?.[0]?.name ?? chipName ?? friendlyName(entity) ?? personEntityId;
  const state = entity.state;
  const isHome = state === 'home';
  const zone = getZoneLabel(state, t);
  const lat = entity.attributes.latitude as number | undefined;
  const lon = entity.attributes.longitude as number | undefined;
  const entityPicture = entity.attributes.entity_picture as string | undefined;
  const batteryLevel = entity.attributes.battery_level as number | undefined;

  return (
    <MoreInfoLayout
      showPanel={showInfoPanel}
      sidebar={
        <InfoSidebar
          modules={
            [
              {
                type: 'details',
                title: t('common.moreInfo.location'),
                entries: [
                  {
                    label: t('common.moreInfo.zone'),
                    value: zone,
                    color: isHome ? 'text-[var(--ds-good-text)]' : 'text-[var(--ds-warm-text)]',
                  },
                  ...(lat != null && lon != null
                    ? [{ label: t('common.moreInfo.coordinates'), value: `${lat.toFixed(4)}, ${lon.toFixed(4)}` }]
                    : []),
                  ...(batteryLevel != null
                    ? [
                        {
                          label: t('common.moreInfo.battery'),
                          value: `${batteryLevel}%`,
                          color: batteryLevel > 20 ? 'text-[var(--ds-good-text)]' : 'text-[var(--ds-alert-text)]',
                        },
                      ]
                    : []),
                ],
              },
              { type: 'timeline', entityId: personEntityId },
              { type: 'attributes', entityId: personEntityId },
              { type: 'entityId', entityIds: [personEntityId] },
            ] as SidebarModule[]
          }
        />
      }
    >
      <MoreInfoHeader icon={User} name={name} state={zone} stateColor={isHome ? '#10b981' : '#f59e0b'} image={entityPicture} />

      {/* Map */}
      {lat != null && lon != null ? (
        <div className='mt-6 rounded-[var(--ds-radius-lg)] overflow-hidden' style={{ height: 'clamp(16rem, 35vw, 24rem)' }}>
          <iframe
            title={t('common.moreInfo.location')}
            width='100%'
            height='100%'
            style={{ border: 0 }}
            loading='lazy'
            src={`https://www.openstreetmap.org/export/embed.html?bbox=${lon - 0.01},${lat - 0.005},${lon + 0.01},${lat + 0.005}&layer=mapnik&marker=${lat},${lon}`}
          />
        </div>
      ) : (
        <div className='mt-6 flex items-center gap-2 text-[var(--ds-ink-muted)] text-sm bg-[var(--ds-sheet-section)] rounded-[var(--ds-radius-md)] px-4 py-3'>
          <MapPin size={16} />
          <span>{t('common.moreInfo.noGps')}</span>
        </div>
      )}

      {/* Location info */}
      <div className='mt-4 space-y-2'>
        <div className='flex items-center justify-between rounded-[var(--ds-radius-lg)] bg-[var(--ds-sheet-section)] px-4 py-4 text-[0.9375rem]'>
          <span className='text-[var(--ds-ink-muted)]'>{t('common.moreInfo.zone')}</span>
          <span className='text-[var(--ds-ink)] font-medium'>{zone}</span>
        </div>
        {lat != null && lon != null && (
          <div className='flex items-center justify-between rounded-[var(--ds-radius-lg)] bg-[var(--ds-sheet-section)] px-4 py-4 text-[0.9375rem]'>
            <span className='text-[var(--ds-ink-muted)]'>{t('common.moreInfo.coordinates')}</span>
            <span className='text-[var(--ds-ink)] font-mono text-xs'>
              {lat.toFixed(4)}, {lon.toFixed(4)}
            </span>
          </div>
        )}
      </div>
    </MoreInfoLayout>
  );
}
