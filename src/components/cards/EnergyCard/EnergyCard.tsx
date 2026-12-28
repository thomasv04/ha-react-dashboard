import { useRef } from 'react';
import { useWidgetSize } from '@/hooks/useWidgetSize';
import { formatPower } from '@/components/cards/EnergyFlowCard/format-power';
import { normalizePackState } from '@/lib/battery-state';
import { BatteryCharging, House, Sun, Zap } from 'lucide-react';
import { useSafeEntity } from '@/hooks/useSafeEntity';
import { useWidgetConfig } from '@/context/WidgetConfigContext';
import { useHideTitle } from '@/hooks/useHideTitle';
import { useWidgetId } from '@/components/layout/DashboardGrid';
import type { EnergyCardConfig } from '@/types/widget-configs';
import { isMissingState, readableState } from '@/i18n/translate-or';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { MissingEntity } from '@/components/ui/MissingEntity';

/** Puissance lisible : « 320 W », « 2,4 kW ». `null` si le capteur n'a pas de valeur. */
function sensorPower(raw: string | undefined, locale: string): { value: string; unit: string } | null {
  const watts = Number(raw);
  if (raw == null || raw === '' || !Number.isFinite(watts)) return null;
  return formatPower(watts, locale);
}

const asText = (p: { value: string; unit: string } | null) => (p ? `${p.value} ${p.unit}` : '—');

/**
 * Énergie solaire : la production en grand, puis trois pilules — la maison, la
 * batterie (remplie à son niveau) et le réseau.
 */
export function EnergyCard() {
  const { t, language } = useI18n();
  const { getWidgetConfig } = useWidgetConfig();
  const hideTitle = useHideTitle();
  const widgetId = useWidgetId();
  const config = getWidgetConfig<EnergyCardConfig>(widgetId || 'energy');

  const batteryLevel = useSafeEntity(config?.batteryLevelEntity ?? 'sensor.battery_level');
  const packState = useSafeEntity(config?.batteryStateEntity ?? 'sensor.battery_state');
  const gridInput = useSafeEntity(config?.gridInputPowerEntity ?? 'sensor.grid_power');
  const homeOutput = useSafeEntity(config?.homeOutputPowerEntity ?? 'sensor.home_power');
  const solarProd = useSafeEntity(config?.solarProductionEntity ?? 'sensor.solar_production');

  const cardRef = useRef<HTMLDivElement>(null);
  // Les seuils sont des rangées de grille : une, puis deux.
  const size = useWidgetSize(cardRef);

  if (!batteryLevel) return <MissingEntity icon={Zap} />;

  const state = normalizePackState(packState?.state ?? 'idle');
  const levelKnown = Number.isFinite(parseFloat(batteryLevel.state));
  const level = Math.min(100, Math.max(0, Number(batteryLevel.state) || 0));
  const solar = sensorPower(solarProd?.state, language);
  const home = sensorPower(homeOutput?.state, language);
  const grid = sensorPower(gridInput?.state, language);

  const stateLabel = !packState
    ? '—'
    : isMissingState(packState.state)
      ? readableState(packState.state, t)
      : state === 'charging'
        ? t('widgets.energy.charging')
        : state === 'discharging'
          ? t('widgets.energy.discharging')
          : t('widgets.energy.standby');
  const name = config?.name ?? t('widgets.energy.defaultName');

  const isRow = size.squat; // 1 rangée : tout sur une ligne
  const isTight = size.squat || size.h === 'short'; // 2 rangées : pas de grand chiffre

  // La batterie se lit à sa couleur : verte chargée, orange à mi-course, rouge presque vide.
  const batteryFill = level > 60 ? 'var(--ds-good)' : level > 25 ? 'var(--ds-heat)' : 'var(--ds-alert-fill)';
  // `good-ink` se lit sur le vert et l'orange, le blanc sur le rouge.
  const batteryInk = level > 25 ? 'var(--ds-good-ink)' : '#ffffff';

  const pills = (
    <div className={cn('grid shrink-0 gap-2', isRow ? 'flex-1 grid-cols-3' : 'grid-cols-3')}>
      <Pill
        icon={House}
        label={t('widgets.energy.home')}
        value={asText(home)}
        fill='var(--ds-tile-on)'
        ink='var(--ds-tile-on-ink)'
        ratio={1}
      />
      <Pill
        icon={BatteryCharging}
        label={t('widgets.energy.battery')}
        value={levelKnown ? `${Math.round(level)} %` : '—'}
        fill={batteryFill}
        ink={levelKnown ? batteryInk : 'var(--ds-ink)'}
        ratio={level / 100}
      />
      <Pill icon={Zap} label={t('widgets.energy.grid')} value={asText(grid)} fill='var(--ds-surface-3)' ink='var(--ds-ink)' ratio={1} />
    </div>
  );

  return (
    <div
      ref={cardRef}
      className={cn(
        'flex h-full select-none overflow-hidden rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-2)] text-[var(--ds-ink)]',
        isRow ? 'items-center gap-4 px-4' : 'flex-col gap-3 p-[var(--ds-space-4)]'
      )}
    >
      <div className={cn('flex min-w-0 items-start justify-between gap-3', isRow && 'shrink-0')}>
        <div className='min-w-0'>
          {!hideTitle && <div className='truncate text-[1.0625rem] font-semibold leading-tight'>{name}</div>}
          <div className='truncate text-sm text-[var(--ds-ink-muted)]'>
            {isRow ? `${t('widgets.energy.solar')} ${asText(solar)}` : stateLabel}
          </div>
        </div>
        {!isRow && (
          <span
            className={cn(
              'shrink-0 rounded-[var(--ds-radius-pill)] px-3 py-1 text-sm font-bold',
              state === 'charging' ? 'bg-[var(--ds-good)] text-[var(--ds-good-ink)]' : 'bg-[var(--ds-surface-3)] text-[var(--ds-ink)]'
            )}
          >
            {stateLabel}
          </span>
        )}
      </div>

      {!isRow && !isTight && (
        <div className='flex min-h-0 flex-1 items-center gap-3'>
          <Sun size={34} aria-hidden='true' className='shrink-0 text-[var(--ds-warm-text)]' />
          <div className='min-w-0'>
            <div className='flex items-baseline gap-2'>
              <span className='text-[4rem] font-light leading-none tracking-[-2px]'>{solar?.value ?? '—'}</span>
              {solar && <span className='text-2xl text-[var(--ds-ink-muted)]'>{solar.unit}</span>}
            </div>
            <div className='truncate text-sm text-[var(--ds-ink-muted)]'>{t('widgets.energy.producing')}</div>
          </div>
        </div>
      )}

      {pills}
    </div>
  );
}

/** Pilule d'énergie : icône et valeur, remplie à `ratio` (la batterie à son niveau). */
interface PillProps {
  icon: typeof Sun;
  label: string;
  value: string;
  fill: string;
  /** Encre lisible sur `fill`. */
  ink: string;
  ratio: number;
}

/** Trop étroite pour l'icône et la valeur côte à côte : l'icône passe au-dessus. */
const PILL_CONTENT =
  'flex w-full min-w-0 items-center gap-2 px-3 text-sm font-semibold @max-[6rem]:flex-col @max-[6rem]:justify-center @max-[6rem]:gap-0 @max-[6rem]:px-1 @max-[6rem]:text-xs @max-[6rem]:*:max-w-full';

function Pill({ icon: Icon, label, value, fill, ink, ratio }: PillProps) {
  const content = (
    <>
      <Icon size={16} aria-hidden='true' className='shrink-0' />
      <span className='truncate'>{value}</span>
    </>
  );
  return (
    <div
      role='img'
      aria-label={`${label} ${value}`}
      className='@container relative flex h-14 min-w-0 items-center overflow-hidden rounded-[var(--ds-radius-pill)] bg-[var(--ds-surface-3)]'
    >
      <span className={PILL_CONTENT}>{content}</span>
      {/* Le même texte dans l'encre du remplissage, coupé au niveau : lisible de part et d'autre du bord. */}
      <span
        aria-hidden='true'
        className={cn('absolute inset-0', PILL_CONTENT)}
        style={{ background: fill, color: ink, clipPath: `inset(0 ${100 - Math.round(ratio * 100)}% 0 0 round 9999px)` }}
      >
        {content}
      </span>
    </div>
  );
}
