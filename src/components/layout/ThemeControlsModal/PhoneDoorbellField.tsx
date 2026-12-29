import { Check } from 'lucide-react';
import { useHass } from '@hakit/core';
import { useTheme, type BehaviourSettings } from '@/context/ThemeContext';
import { friendlyName } from '@/lib/ha-service';
import { useI18n } from '@/i18n';
import { SECTION_HEADING, SETTINGS_CARD } from './typography';
import { cn } from '@/lib/utils';

const ALERTS: BehaviourSettings['doorbellAlert'][] = ['ring', 'vibrate', 'silent'];

/**
 * La sonnette sur cet appareil : ce qu'il fait quand on sonne (événement
 * `ha_dashboard_doorbell`), et la serrure que l'écran d'appel propose d'ouvrir.
 * Sans serrure choisie, pas de bouton « Ouvrir » : une serrure ne se devine pas.
 */
export function PhoneDoorbellField() {
  const { t } = useI18n();
  const { behaviourSettings, setBehaviourSettings } = useTheme();
  // En texte : une liste neuve à chaque mise à jour de HA re-rendrait les réglages pour rien.
  const locks = useHass(s =>
    Object.keys(s.entities)
      .filter(id => id.startsWith('lock.'))
      .sort()
      .map(id => `${id}\t${friendlyName(s.entities[id]) ?? id}`)
      .join('\n')
  );
  const save = (patch: Partial<BehaviourSettings>) => setBehaviourSettings({ ...behaviourSettings, ...patch });
  const lockRows = [['', t('layout.phone.doorbell.noLock')], ...(locks ? locks.split('\n').map(line => line.split('\t')) : [])];

  return (
    <section className='flex flex-col gap-3'>
      <h3 className={cn(SECTION_HEADING, 'mt-3 px-1')}>{t('layout.phone.doorbell.settingsTitle')}</h3>
      <div className={cn(SETTINGS_CARD, 'flex flex-col gap-1')}>
        <p className='mb-2 text-[0.9375rem] leading-relaxed text-[var(--ds-ink-muted)]'>{t('layout.phone.doorbell.alertHint')}</p>
        <Radios
          label={t('layout.phone.doorbell.alertTitle')}
          rows={ALERTS.map(id => [id, t(`layout.phone.doorbell.alerts.${id}`)])}
          value={behaviourSettings.doorbellAlert}
          onChange={doorbellAlert => save({ doorbellAlert: doorbellAlert as BehaviourSettings['doorbellAlert'] })}
        />
        <p className='mb-2 mt-4 text-[0.9375rem] leading-relaxed text-[var(--ds-ink-muted)]'>{t('layout.phone.doorbell.lockHint')}</p>
        <Radios
          label={t('layout.phone.doorbell.lockTitle')}
          rows={lockRows}
          value={behaviourSettings.phoneDoorLock}
          onChange={phoneDoorLock => save({ phoneDoorLock })}
        />
      </div>
    </section>
  );
}

export function Radios({
  label,
  rows,
  value,
  onChange,
}: {
  label: string;
  rows: string[][];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <ul role='radiogroup' aria-label={label} className='flex flex-col'>
      {rows.map(([id, text]) => (
        <li key={id || 'none'} role='none'>
          <button
            role='radio'
            aria-checked={value === id}
            onClick={() => onChange(id)}
            className='flex min-h-12 w-full items-center gap-3 py-2 text-left text-[1.0625rem] font-semibold'
          >
            <span className='min-w-0 flex-1 truncate'>{text}</span>
            {value === id && <Check size={18} aria-hidden='true' className='shrink-0 text-[var(--ds-cool)]' />}
          </button>
        </li>
      ))}
    </ul>
  );
}
