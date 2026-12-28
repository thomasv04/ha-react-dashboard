import { useHass } from '@hakit/core';
import { useTheme } from '@/context/ThemeContext';
import { friendlyName } from '@/lib/ha-service';
import { quickActionIds } from '@/components/phone/home-top';
import { useI18n } from '@/i18n';
import { SECTION_HEADING, SETTINGS_CARD } from './typography';
import { EntityPickList } from './EntityPickList';
import { cn } from '@/lib/utils';

/**
 * Les actions rapides de l'onglet Maison du téléphone : des scènes et des
 * scripts de Home Assistant, dans l'ordre. Réglage commun à tous les téléphones.
 */
export function PhoneActionsField() {
  const { t } = useI18n();
  const { behaviourSettings, setBehaviourSettings } = useTheme();
  // En texte : une liste neuve à chaque mise à jour de HA re-rendrait les réglages pour rien.
  const allJoined = useHass(s => quickActionIds(s.entities).join(','));
  const names = useHass(s => (allJoined ? allJoined.split(',') : []).map(id => friendlyName(s.entities[id]) ?? id).join('\n'));
  const all = allJoined ? allJoined.split(',') : [];
  if (all.length === 0) return null;

  const nameOf = (id: string) => names.split('\n')[all.indexOf(id)] ?? id;
  const shown = behaviourSettings.phoneActions.filter(id => all.includes(id));
  const save = (phoneActions: string[]) => setBehaviourSettings({ ...behaviourSettings, phoneActions });

  return (
    <section className='flex flex-col gap-3'>
      <h3 className={cn(SECTION_HEADING, 'mt-3 px-1')}>{t('layout.phone.actions.settingsTitle')}</h3>
      <div className={cn(SETTINGS_CARD, 'flex flex-col gap-1')}>
        <p className='mb-2 text-[0.9375rem] leading-relaxed text-[var(--ds-ink-muted)]'>{t('layout.phone.actions.settingsHint')}</p>
        <EntityPickList
          all={all}
          nameOf={nameOf}
          shown={shown}
          onChange={save}
          moveUpLabel={name => t('layout.phone.cameras.moveUp', { name })}
        />
      </div>
    </section>
  );
}
