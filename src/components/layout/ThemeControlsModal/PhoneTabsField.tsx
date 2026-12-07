import { useTheme } from '@/context/ThemeContext';
import { usePages } from '@/context/PageContext';
import { sortPages } from '@/components/shell/page-icon';
import { useI18n } from '@/i18n';
import { SECTION_HEADING, SETTINGS_CARD } from './typography';
import { EntityPickList } from './EntityPickList';
import { cn } from '@/lib/utils';

/**
 * Des pages ajoutées à la barre du bas du téléphone, après ses onglets : une page
 * des volets, d'un appui. Réglage commun à tous les téléphones. Le plan n'y
 * figure pas : il a son onglet.
 */
export function PhoneTabsField() {
  const { t } = useI18n();
  const { behaviourSettings, setBehaviourSettings } = useTheme();
  const { pages } = usePages();
  const choices = sortPages(pages).filter(p => p.type !== 'floorplan');
  if (choices.length === 0) return null;

  const all = choices.map(p => p.id);
  const nameOf = (id: string) => choices.find(p => p.id === id)?.label ?? id;
  const shown = behaviourSettings.phoneTabs.filter(id => all.includes(id));
  const save = (phoneTabs: string[]) => setBehaviourSettings({ ...behaviourSettings, phoneTabs });

  return (
    <section className='flex flex-col gap-3'>
      <h3 className={cn(SECTION_HEADING, 'mt-3 px-1')}>{t('layout.phone.pageTabs.settingsTitle')}</h3>
      <div className={cn(SETTINGS_CARD, 'flex flex-col gap-1')}>
        <p className='mb-2 text-[15px] leading-relaxed text-[var(--ds-ink-muted)]'>{t('layout.phone.pageTabs.settingsHint')}</p>
        <EntityPickList
          all={all}
          nameOf={nameOf}
          shown={shown}
          onChange={save}
          moveUpLabel={name => t('layout.phone.cameras.moveUp', { name })}
          showIds={false}
        />
      </div>
    </section>
  );
}
