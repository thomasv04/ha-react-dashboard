import { useState, useMemo } from 'react';
import { Zap, Sun, Home, PlugZap, BatteryCharging } from 'lucide-react';
import { useSafeEntity } from '@/hooks/useSafeEntity';
import { useWidgetConfig } from '@/context/WidgetConfigContext';
import { useEntityHistory } from '@/hooks/useEntityHistory';
import { useLowPowerMotion } from '@/hooks/useLowPowerMotion';
import { MoreInfoHeader } from './MoreInfoHeader';
import { InfoSidebar, type SidebarModule } from './sidebar';
import { HistoryGraph } from '@/components/charts/HistoryGraph';
import type { EnergyCardConfig } from '@/types/widget-types';
import { useI18n } from '@/i18n';
import { isMissingState, readableState } from '@/i18n/translate-or';
import { normalizePackState, type PackState } from '@/lib/battery-state';
import { reading } from '@/components/cards/EnergyFlowCard/readings';
import { friendlyName } from '@/lib/ha-service';
import { iconTint } from '@/lib/accent';

type HistoryTab = 'battery' | 'solar' | 'grid' | 'home';

function HorizontalBattery({ level, state, label }: { level: number; state: PackState; label: string }) {
  const motionAllowed = useLowPowerMotion();
  const color = level > 60 ? '#22c55e' : level > 25 ? '#eab308' : '#ef4444';
  const isCharging = state === 'charging';
  const isDischarging = state === 'discharging';

  // Horizontal battery: body 200×80, terminal on right
  const bodyW = 200;
  const bodyH = 80;
  const termW = 12;
  const termH = 32;
  const pad = 6;
  const innerW = bodyW - pad * 2;
  const innerH = bodyH - pad * 2;
  const fillW = (level / 100) * innerW;

  return (
    <div className='flex flex-wrap items-center justify-center gap-6'>
      <svg width={bodyW + termW + 4} height={bodyH} viewBox={`0 0 ${bodyW + termW + 4} ${bodyH}`}>
        {/* Body outline */}
        <rect x='0' y='0' width={bodyW} height={bodyH} rx='10' fill='none' stroke='rgba(255,255,255,0.15)' strokeWidth='2.5' />
        {/* Ghost track */}
        <rect x={pad} y={pad} width={innerW} height={innerH} rx='6' fill='rgba(255,255,255,0.04)' />
        {/* Fill */}
        <rect x={pad} y={pad} width={fillW} height={innerH} rx='6' fill={color} style={{ transition: 'width .3s ease-out' }} />
        {/* Terminal nub */}
        <rect x={bodyW + 2} y={(bodyH - termH) / 2} width={termW} height={termH} rx='4' fill='rgba(255,255,255,0.2)' />
        {/* Charging bolt */}
        {isCharging && (
          <polygon points='108,18 88,42 102,42 94,62 118,36 104,36 112,18' fill='white' fillOpacity='0.75'>
            {motionAllowed && <animate attributeName='fill-opacity' values='0.5;0.85;0.5' dur='2s' repeatCount='indefinite' />}
          </polygon>
        )}
        {/* Discharging arrow (pointing left = energy leaving) */}
        {isDischarging && (
          <polygon points='85,40 105,28 105,36 130,36 130,44 105,44 105,52' fill='white' fillOpacity='0.5'>
            {motionAllowed && <animate attributeName='fill-opacity' values='0.3;0.65;0.3' dur='1.8s' repeatCount='indefinite' />}
          </polygon>
        )}
      </svg>

      {/* Text beside battery */}
      <div className='flex flex-col'>
        <span className='text-4xl font-bold text-[var(--ds-ink)]'>{level}%</span>
        <span
          className={`text-sm font-medium mt-1 ${isCharging ? 'text-[var(--ds-good-text)]' : isDischarging ? 'text-[var(--ds-heat-ink)]' : 'text-[var(--ds-ink-muted)]'}`}
        >
          {isCharging && <BatteryCharging size={14} className='inline mr-1' />}
          {label}
        </span>
      </div>
    </div>
  );
}

function FlowCard({
  icon: Icon,
  label,
  value,
  unit,
  color,
  active,
}: {
  icon: typeof Sun;
  label: string;
  value: string;
  unit: string;
  color: string;
  active?: boolean;
}) {
  return (
    <div className='flex items-center gap-3 rounded-[var(--ds-radius-lg)] bg-[var(--ds-sheet-section)] px-4 py-3'>
      <Icon size={22} aria-hidden='true' className='shrink-0' style={{ color: active ? iconTint(color) : 'var(--ds-ink-muted)' }} />
      <div className='flex-1 min-w-0'>
        <p className='text-[0.9375rem] font-bold text-[var(--ds-ink-muted)]'>{label}</p>
        <p className='text-lg font-semibold text-[var(--ds-ink)]'>
          {isMissingState(value) ? (
            '—'
          ) : (
            <>
              {value} <span className='text-xs text-[var(--ds-ink-muted)]'>{unit}</span>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

export default function EnergyMoreInfo({ entityId, widgetId }: { entityId: string; widgetId: string }) {
  const { t } = useI18n();
  const { getWidgetConfig } = useWidgetConfig();
  const config = getWidgetConfig<EnergyCardConfig>(widgetId);
  const showInfoPanel = config?.showInfoPanel !== false;
  const [historyHours, setHistoryHours] = useState(24);
  const [historyTab, setHistoryTab] = useState<HistoryTab>('battery');

  const batteryLevelId = entityId || config?.batteryLevelEntity || '';
  const solarId = config?.solarProductionEntity ?? '';
  const gridId = config?.gridInputPowerEntity ?? '';
  const homeId = config?.homeOutputPowerEntity ?? '';

  const entity = useSafeEntity(batteryLevelId);
  const solarEntity = useSafeEntity(solarId);
  const gridEntity = useSafeEntity(gridId);
  const homeEntity = useSafeEntity(homeId);
  const batteryStateEntity = useSafeEntity(config?.batteryStateEntity ?? '');

  const historyEntityId = useMemo(() => {
    switch (historyTab) {
      case 'solar':
        return solarId;
      case 'grid':
        return gridId;
      case 'home':
        return homeId;
      default:
        return batteryLevelId;
    }
  }, [historyTab, batteryLevelId, solarId, gridId, homeId]);

  const { data } = useEntityHistory(historyEntityId, historyHours);

  if (!entity) return <div className='p-12 text-[var(--ds-ink-muted)] text-center'>{t('common.entityNotFound')}</div>;

  const name = friendlyName(entity) ?? t('widgets.energy.defaultName');
  // Hors ligne ou inconnue, la batterie n'est pas « à 0 % ».
  const known = Number.isFinite(parseFloat(entity.state));
  const level = known ? Number(entity.state) || 0 : 0;
  const packState = normalizePackState(batteryStateEntity?.state ?? 'idle');
  // Même mot que sur la tuile : hors ligne ou supprimé, le capteur d'état ne dit pas « Veille ».
  const packLabel = !batteryStateEntity
    ? '—'
    : isMissingState(batteryStateEntity.state)
      ? readableState(batteryStateEntity.state, t)
      : packState === 'charging'
        ? t('widgets.energy.charging')
        : packState === 'discharging'
          ? t('widgets.energy.discharging')
          : t('widgets.energy.standby');

  const solarVal = solarEntity?.state ?? '—';
  const solarUnit = (solarEntity?.attributes.unit_of_measurement as string) ?? 'W';
  const gridVal = gridEntity?.state ?? '—';
  const gridUnit = (gridEntity?.attributes.unit_of_measurement as string) ?? 'W';
  const homeVal = homeEntity?.state ?? '—';
  const homeUnit = (homeEntity?.attributes.unit_of_measurement as string) ?? 'W';

  const production = reading(solarEntity?.state);
  const consumption = reading(homeEntity?.state);

  const historyColors: Record<HistoryTab, string> = {
    battery: '#facc15',
    solar: '#22c55e',
    grid: '#60a5fa',
    home: '#f97316',
  };

  const historyTabs: { id: HistoryTab; label: string; show: boolean }[] = [
    { id: 'battery', label: 'Batterie', show: true },
    { id: 'solar', label: 'Solaire', show: !!solarId },
    { id: 'grid', label: 'Réseau', show: !!gridId },
    { id: 'home', label: 'Maison', show: !!homeId },
  ];

  return (
    <div className='flex flex-col gap-4 p-6'>
      {/* Left panel */}
      <div className='flex flex-col'>
        <MoreInfoHeader icon={Zap} name={name} state={known ? `${level}%` : entity.state} stateColor='#facc15' />

        {/* Horizontal battery */}
        {known && (
          <div className='flex justify-center mt-6'>
            <HorizontalBattery level={level} state={packState} label={packLabel} />
          </div>
        )}

        {/* Flow cards */}
        <div className='grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4'>
          {solarEntity && (
            <FlowCard
              icon={Sun}
              label={t('widgets.energy.solar')}
              value={solarVal}
              unit={solarUnit}
              color='#22c55e'
              active={Number(solarVal) > 0}
            />
          )}
          {gridEntity && (
            <FlowCard
              icon={PlugZap}
              label={t('widgets.energy.grid')}
              value={gridVal}
              unit={gridUnit}
              color='#60a5fa'
              active={Number(gridVal) > 0}
            />
          )}
          {homeEntity && (
            <FlowCard
              icon={Home}
              label={t('widgets.energy.home')}
              value={homeVal}
              unit={homeUnit}
              color='#f97316'
              active={Number(homeVal) > 0}
            />
          )}
        </div>

        {/* History tabs + graph */}
        <div className='mt-6'>
          <div className='flex gap-2 bg-[var(--ds-sheet-section)] rounded-[var(--ds-radius-md)] p-1 w-fit max-w-full mb-4 max-[15rem]:flex-wrap'>
            {historyTabs
              .filter(t => t.show)
              .map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setHistoryTab(tab.id)}
                  className={`h-11 min-w-0 rounded-[var(--ds-radius-sm)] px-2 sm:px-4 text-sm font-semibold transition-colors ${
                    historyTab === tab.id ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]' : 'text-[var(--ds-ink-muted)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
          </div>
          <HistoryGraph data={data} color={historyColors[historyTab]} />
        </div>
      </div>

      {/* Right panel — Energy sidebar */}
      {showInfoPanel && (
        <div>
          <InfoSidebar
            modules={
              [
                // Une mesure absente ne vaut pas zéro : ni bilan, ni barre.
                ...(production === null || consumption === null ? [] : [{ type: 'powerBalance', production, consumption }]),
                {
                  type: 'powerBars',
                  entries: [
                    { label: 'Solaire', value: production, unit: solarUnit, color: '#22c55e' },
                    { label: 'Réseau', value: reading(gridEntity?.state), unit: gridUnit, color: '#60a5fa' },
                    { label: 'Maison', value: consumption, unit: homeUnit, color: '#f97316' },
                  ].filter(e => e.value !== null),
                },
                {
                  type: 'details',
                  title: 'Batterie',
                  entries: [
                    { label: 'Niveau', value: known ? `${level}%` : '—' },
                    {
                      label: 'État',
                      value: packLabel,
                      color:
                        packState === 'charging'
                          ? 'text-[var(--ds-good-text)]'
                          : packState === 'discharging'
                            ? 'text-[var(--ds-heat-ink)]'
                            : 'text-[var(--ds-ink-muted)]',
                    },
                    ...(gridEntity ? [{ label: 'Puissance réseau', value: isMissingState(gridVal) ? '—' : `${gridVal} ${gridUnit}` }] : []),
                  ],
                },
                { type: 'history', historyHours, onHistoryHoursChange: setHistoryHours },
                { type: 'entityId', entityIds: [batteryLevelId, solarId, gridId, homeId] },
              ] as SidebarModule[]
            }
          />
        </div>
      )}
    </div>
  );
}
