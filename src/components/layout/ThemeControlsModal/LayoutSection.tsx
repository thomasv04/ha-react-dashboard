import { useState } from 'react';
import { useI18n } from '@/i18n';
import { isPanelMode } from '@/lib/api-base';
import { isKioskEnabled, setKiosk } from '@/lib/kiosk';
import { PerfToggle } from './PerfToggle';
import { SECTION_HEADING, SETTINGS_CARD } from './typography';
import { cn } from '@/lib/utils';
import { useTheme, type BehaviourSettings } from '@/context/ThemeContext';
import { PhoneCamerasField } from './PhoneCamerasField';
import { PhoneActionsField } from './PhoneActionsField';
import { PhoneDoorbellField, Radios } from './PhoneDoorbellField';
import { PhoneHomeField } from './PhoneHomeField';
import { PhoneTabsField } from './PhoneTabsField';
import { HomeRulesField } from '@/components/home-rules/HomeRulesField';

/**
 * Plein écran — réglage **par appareil**, donc hors du thème partagé : la
 * tablette murale le veut, le portable préfère souvent garder la navigation HA.
 * N'a de sens qu'en carte Lovelace ; servi par l'add-on, il n'y a pas d'en-tête
 * HA à masquer.
 */
function KioskToggle() {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState(() => isKioskEnabled());

  if (!isPanelMode()) return null;

  return (
    <PerfToggle
      checked={enabled}
      onChange={value => {
        setKiosk(value);
        setEnabled(value);
      }}
      label={t('settings.layout_section.kiosk')}
      description={t('settings.layout_section.kioskDesc')}
    />
  );
}

export function LayoutSection() {
  const { t } = useI18n();
  const { behaviourSettings, setBehaviourSettings } = useTheme();
  return (
    <div className='flex flex-col gap-3'>
      <h3 className={cn(SECTION_HEADING, 'px-1')}>{t('settings.layout_section.display')}</h3>
      <KioskToggle />
      <PerfToggle
        checked={behaviourSettings.showUser}
        onChange={showUser => setBehaviourSettings({ ...behaviourSettings, showUser })}
        label={t('settings.layout_section.showUser')}
        description={t('settings.layout_section.showUserDesc')}
      />
      <h3 className={cn(SECTION_HEADING, 'mt-3 px-1')}>{t('settings.layout_section.pageScroll')}</h3>
      <div className={cn(SETTINGS_CARD, 'flex flex-col gap-1')}>
        <p className='mb-2 text-[0.9375rem] leading-relaxed text-[var(--ds-ink-muted)]'>{t('settings.layout_section.pageScrollDesc')}</p>
        <Radios
          label={t('settings.layout_section.pageScroll')}
          rows={(['continuous', 'pages'] as const).map(id => [id, t(`settings.layout_section.pageScrolls.${id}`)])}
          value={behaviourSettings.pageScroll}
          onChange={id => setBehaviourSettings({ ...behaviourSettings, pageScroll: id as BehaviourSettings['pageScroll'] })}
        />
      </div>
      <PhoneHomeField />
      <PhoneTabsField />
      <PhoneActionsField />
      <HomeRulesField />
      <PhoneCamerasField />
      <PhoneDoorbellField />
    </div>
  );
}
