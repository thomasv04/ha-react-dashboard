import { useState } from 'react';
import { Check } from 'lucide-react';
import { useHass } from '@hakit/core';
import { callHAService, friendlyName } from '@/lib/ha-service';
import { useSafeEntity } from '@/hooks/useSafeEntity';
import { useWidgetConfig } from '@/context/WidgetConfigContext';
import { useWidgetId } from '@/components/layout/DashboardGrid';
import { useHideTitle } from '@/hooks/useHideTitle';
import { useSoundFeedback } from '@/hooks/useSoundFeedback';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import type { AlarmKeypadCardConfig } from '@/types/widget-configs';
import { MODE_CONFIGS, Numpad, PEBBLE, alarmModes, getVisual } from '../AlarmCard/AlarmCard';

const KEY =
  'flex min-h-0 items-center justify-center rounded-[var(--ds-radius-md)] bg-[var(--ds-surface-3)] text-xl font-semibold active:scale-95 transition-transform';

/** Le statut de l'alarme, puis le pavé du code en grand : pas de fenêtre à ouvrir. */
export function AlarmKeypadCard() {
  const { t } = useI18n();
  const { getWidgetConfig } = useWidgetConfig();
  const widgetId = useWidgetId();
  const hideTitle = useHideTitle();
  const helpers = useHass(s => s.helpers);
  const playFeedback = useSoundFeedback();
  const config = getWidgetConfig<AlarmKeypadCardConfig>(widgetId || 'alarm_keypad');
  const alarm = useSafeEntity(config?.entityId ?? '');
  const [code, setCode] = useState('');

  if (!alarm) {
    return (
      <div className='flex h-full items-center justify-center rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-2)] p-4'>
        <span className='text-sm text-[var(--ds-ink-muted)]'>{t('widgets.alarm_keypad.notFound')}</span>
      </div>
    );
  }

  const visual = getVisual(alarm.state, t);
  const name = config?.name ?? friendlyName(alarm) ?? t('widgets.alarm.label');
  // Désarmée, on vient l'armer ; sinon, la désarmer (comme `AlarmModeModal`).
  const mode =
    alarm.state === 'disarmed' ? (alarmModes(alarm.attributes.supported_features).find(m => m !== 'disarm') ?? 'disarm') : 'disarm';
  const action = MODE_CONFIGS.find(m => m.mode === mode) ?? MODE_CONFIGS[0];
  const alert = visual.tone === 'alert';

  function submit() {
    callHAService(helpers, 'alarm_control_panel', action.service, { entity_id: config?.entityId }, code ? { code } : undefined);
    playFeedback(mode === 'disarm' ? 'disarm' : 'arm');
    setCode('');
  }

  return (
    <div
      className={cn(
        'flex h-full select-none flex-col gap-3 overflow-hidden rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-2)] p-[var(--ds-space-4)] text-[var(--ds-ink)]',
        alert && 'shadow-[inset_0_0_0_3px_var(--ds-alert)]'
      )}
    >
      <div className='flex items-center gap-3'>
        <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-full', PEBBLE[visual.tone])}>
          <visual.Icon size={20} />
        </span>
        <div className='min-w-0'>
          {!hideTitle && <div className='truncate text-[17px] font-semibold leading-tight'>{name}</div>}
          <div className={cn('truncate text-sm', alert ? 'text-[var(--ds-alert)]' : 'text-[var(--ds-ink-muted)]')}>{visual.label}</div>
        </div>
      </div>
      <div aria-hidden='true' className='flex justify-center gap-3.5 py-1'>
        {Array.from({ length: Math.max(4, code.length) }, (_, i) => (
          <span key={i} className={cn('size-3.5 rounded-full', i < code.length ? 'bg-[var(--ds-ink)]' : 'bg-[var(--ds-surface-3)]')} />
        ))}
      </div>
      <div className='grid min-h-0 flex-1 grid-cols-3 grid-rows-4 gap-2'>
        <Numpad
          t={t}
          onCode={setCode}
          keyClass={KEY}
          submit={
            <button
              onClick={submit}
              aria-label={t(action.labelKey)}
              className={cn(KEY, alert ? 'bg-[var(--ds-alert)] text-white' : 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]')}
            >
              <Check size={22} />
            </button>
          }
        />
      </div>
    </div>
  );
}
