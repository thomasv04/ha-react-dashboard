import { useState, useCallback } from 'react';
import { Camera, RefreshCw } from 'lucide-react';
import { useHass } from '@hakit/core';
import { useSafeEntity } from '@/hooks/useSafeEntity';
import { useWidgetConfig } from '@/context/WidgetConfigContext';
import { MoreInfoHeader } from './MoreInfoHeader';
import { CameraFeed } from '@/components/ui/CameraFeed/components/CameraFeed';
import type { CameraCardConfig, ChipCardConfig } from '@/types/widget-types';
import { friendlyName } from '@/lib/ha-service';
import { frigateOf } from '@/lib/phone-cameras';
import { useFrigateCameraIds } from '@/hooks/useFrigateCameras';
import { useFrigateEvents } from '@/hooks/useFrigateEvents';
import { useIsPhone } from '@/hooks/useIsMobile';
import { useNow } from '@/hooks/useNow';
import { CameraName, EventDays, LabelCounts, NoEvents } from '@/components/camera/CameraEvents';
import { CameraStage } from '@/components/camera/CameraStage';
import { CAMERA_HOURS } from '@/components/camera/camera-window';
import { useCameraPlayback } from '@/components/camera/useCameraPlayback';
import { useI18n } from '@/i18n';
import { useStateLabel } from '@/hooks/useStateLabel';

type CameraMode = 'stream' | 'snapshot';

/** La fiche d'une caméra : au grand écran, la même vue que la page Caméras ; au téléphone, l'image seule. */
export default function CameraMoreInfo(props: { entityId: string; widgetId: string }) {
  return useIsPhone() ? <PhoneSheet {...props} /> : <WideSheet {...props} />;
}

/** La caméra que la fiche montre, et les réglages de sa card. */
function useSheetCamera(entityId: string, widgetId: string) {
  const { getWidgetConfig } = useWidgetConfig();
  const config = getWidgetConfig<CameraCardConfig>(widgetId);
  // La card caméra n'a pas d'`entityId` : sa liste vit dans `cameras`. Et si un
  // `entityId` arrive quand même, il doit être une caméra — pas l'input_select
  // de sélection.
  const cameraEntityId = (entityId.startsWith('camera.') ? entityId : config?.cameras?.[0]?.entityId) || '';
  return {
    // Le nom choisi sur la pastille qui a ouvert la fiche.
    customName: getWidgetConfig<ChipCardConfig>(widgetId)?.name,
    cameraEntityId,
    streamMode: config?.streamMode,
    posterEntity: config?.cameras?.find(c => c.entityId === cameraEntityId)?.posterEntity,
  };
}

function WideSheet({ entityId, widgetId }: { entityId: string; widgetId: string }) {
  const { t } = useI18n();
  const { cameraEntityId, streamMode, posterEntity } = useSheetCamera(entityId, widgetId);
  const now = useNow().getTime();
  const registry = useFrigateCameraIds();
  // En texte : une référence stable d'un rendu à l'autre.
  const key = useHass(s => {
    const f = frigateOf(s.entities[cameraEntityId]);
    return f ? `${f.instance}/${f.camera}` : '';
  });
  const [instance, camera] = key.split('/');
  const frigate = key ? { instance, camera } : undefined;
  const { events: polled, status } = useFrigateEvents({
    instanceId: instance,
    cameras: camera ?? '',
    hours: CAMERA_HOURS,
    limit: 300,
    enabled: !!frigate,
  });
  const events = frigate ? polled : [];
  const playback = useCameraPlayback(events, now);
  const [label, setLabel] = useState<string | null>(null);
  const shownLabel = events.some(e => e.label === label) ? label : null;
  // Indisponible, une caméra Frigate perd ses attributs : seul le registre la reconnaît encore.
  const frigateState = frigate ? (status === 'error' ? 'down' : 'ok') : registry.has(cameraEntityId) ? 'down' : 'none';
  const showList = !!frigate && (events.length > 0 || status === 'ready');

  return (
    <div className='flex flex-col gap-6 px-6 pb-6 pt-2 lg:h-full lg:flex-row'>
      <CameraStage
        entityId={cameraEntityId}
        title={
          <h2 className='min-w-0 flex-1 break-words text-[1.375rem] font-bold'>
            <CameraName entityId={cameraEntityId} />
          </h2>
        }
        events={events}
        now={now}
        playback={playback}
        frigate={frigate}
        frigateState={frigateState}
        streamMode={streamMode}
        posterEntity={posterEntity}
        // Seule, sans liste à sa droite, elle passe sous la croix de la feuille.
        headerClassName={showList ? 'max-lg:pr-16' : 'pr-16'}
        className='lg:flex-1'
        frameClassName='lg:max-h-[60vh]'
      />
      {showList && (
        <aside aria-label={t('layout.phone.cameras.cameraEvents')} className='flex flex-col gap-3 lg:w-[340px] lg:shrink-0'>
          <div className='flex min-h-11 shrink-0 items-center gap-3 lg:pr-16'>
            <h3 className='text-lg font-bold'>{t('layout.phone.cameras.events')}</h3>
            <span className='text-[0.8125rem] text-[var(--ds-ink-muted)]'>
              {t('layout.phone.cameras.lastHours', { count: CAMERA_HOURS })}
            </span>
          </div>
          {events.length === 0 ? (
            <NoEvents />
          ) : (
            <>
              <div className='shrink-0'>
                <LabelCounts events={events} label={shownLabel} onLabel={setLabel} wrap />
              </div>
              <div className='-mx-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto'>
                <EventDays
                  events={events.filter(e => !shownLabel || e.label === shownLabel)}
                  now={now}
                  selectedId={playback.selectedId}
                  onOpen={e => playback.select(e.id)}
                />
              </div>
            </>
          )}
        </aside>
      )}
    </div>
  );
}

function PhoneSheet({ entityId, widgetId }: { entityId: string; widgetId: string }) {
  const { t } = useI18n();
  const { customName, cameraEntityId, streamMode, posterEntity } = useSheetCamera(entityId, widgetId);
  const connection = useHass(s => s.connection);
  const [mode, setMode] = useState<CameraMode>('stream');
  const [refreshKey, setRefreshKey] = useState(0);

  const cameraEntity = useSafeEntity(cameraEntityId);

  const stateLabel = useStateLabel(cameraEntityId, cameraEntity?.state, undefined);

  const accessToken = cameraEntity?.attributes.access_token as string | undefined;
  const name = (customName || friendlyName(cameraEntity)) ?? cameraEntityId;

  // Build URL based on HA connection
  const baseUrl = connection
    ? (connection as unknown as { options?: { auth?: { data?: { hassUrl?: string } } } })?.options?.auth?.data?.hassUrl || ''
    : '';

  const snapshotUrl = accessToken
    ? `${baseUrl}/api/camera_proxy/${cameraEntityId}?token=${encodeURIComponent(accessToken)}&_=${refreshKey}`
    : '';

  const handleRefresh = useCallback(() => {
    setRefreshKey(k => k + 1);
  }, []);

  return (
    <div className='p-6'>
      <MoreInfoHeader
        icon={Camera}
        name={name}
        state={stateLabel ?? cameraEntity?.state ?? 'unknown'}
        stateColor={cameraEntity?.state === 'idle' ? 'var(--ds-good)' : 'var(--ds-accent)'}
      />

      {/* Mode toggle + refresh */}
      <div className='flex flex-wrap items-center gap-3 mt-4 mb-6'>
        <div className='flex max-w-full flex-wrap gap-2 bg-[var(--ds-sheet-section)] rounded-[var(--ds-radius-md)] p-1'>
          {(['stream', 'snapshot'] as const).map(m => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`h-11 rounded-[var(--ds-radius-sm)] px-4 text-sm font-semibold transition-colors ${
                mode === m ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]' : 'text-[var(--ds-ink-muted)]'
              }`}
            >
              {m === 'stream' ? t('common.moreInfo.stream') : t('common.moreInfo.snapshot')}
            </button>
          ))}
        </div>
        {mode === 'snapshot' && (
          <button
            onClick={handleRefresh}
            aria-label={t('common.moreInfo.refresh')}
            title={t('common.moreInfo.refresh')}
            className='flex size-11 items-center justify-center rounded-full bg-[var(--ds-sheet-section)]'
          >
            <RefreshCw size={16} />
          </button>
        )}
      </div>

      {/* Video / Image */}
      <div className='relative w-full rounded-[var(--ds-radius-lg)] overflow-hidden bg-black aspect-video'>
        {mode === 'stream' ? (
          // Même moteur que la card : une caméra RTSP passe en HLS, sinon MJPEG.
          <CameraFeed entityId={cameraEntityId} className='w-full h-full' streamMode={streamMode} posterEntity={posterEntity} />
        ) : accessToken ? (
          <img key={`snap-${refreshKey}`} src={snapshotUrl} alt={name} className='w-full h-full object-contain' />
        ) : (
          <div className='flex items-center justify-center h-full text-[var(--ds-ink-muted)] text-sm'>
            {t('common.moreInfo.cameraUnavailable')}
          </div>
        )}
      </div>
    </div>
  );
}
