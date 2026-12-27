import { useHass } from '@hakit/core';
import { useTheme } from '@/context/ThemeContext';
import { availableCameras, shownCameras } from '@/lib/phone-cameras';
import { friendlyName } from '@/lib/ha-service';
import { useI18n } from '@/i18n';
import { SECTION_HEADING, SETTINGS_CARD } from './typography';
import { EntityPickList } from './EntityPickList';
import { cn } from '@/lib/utils';

/**
 * Les caméras de l'onglet Caméras du téléphone : lesquelles, et dans quel
 * ordre — la première passe en direct, en grand. Sans choix, les caméras
 * Frigate (`shownCameras`). Réglage propre à l'appareil, comme les autres de
 * la Disposition.
 */
export function PhoneCamerasField() {
  const { t } = useI18n();
  const { behaviourSettings, setBehaviourSettings } = useTheme();
  const chosen = behaviourSettings.phoneCameras;
  // En texte : une liste neuve à chaque mise à jour de HA re-rendrait les réglages pour rien.
  const allJoined = useHass(s => availableCameras(s.entities).join(','));
  const autoJoined = useHass(s => shownCameras(s.entities, []).join(','));
  const names = useHass(s => (allJoined ? allJoined.split(',') : []).map(id => friendlyName(s.entities[id]) ?? id).join('\n'));
  const all = allJoined ? allJoined.split(',') : [];
  if (all.length === 0) return null;

  const nameOf = (id: string) => names.split('\n')[all.indexOf(id)] ?? id;
  // Ce qui s'affiche aujourd'hui : le choix, ou le défaut automatique.
  const shown = chosen.length > 0 ? chosen.filter(id => all.includes(id)) : autoJoined ? autoJoined.split(',') : [];
  const save = (next: string[]) => setBehaviourSettings({ ...behaviourSettings, phoneCameras: next });

  return (
    <section className='flex flex-col gap-3'>
      <h3 className={cn(SECTION_HEADING, 'mt-3 px-1')}>{t('layout.phone.cameras.settingsTitle')}</h3>
      <div className={cn(SETTINGS_CARD, 'flex flex-col gap-1')}>
        <p className='mb-2 text-[0.9375rem] leading-relaxed text-[var(--ds-ink-muted)]'>
          {t(chosen.length > 0 ? 'layout.phone.cameras.settingsChosen' : 'layout.phone.cameras.settingsAuto')}
        </p>
        <EntityPickList
          all={all}
          nameOf={nameOf}
          shown={shown}
          onChange={save}
          moveUpLabel={name => t('layout.phone.cameras.moveUp', { name })}
        />
        {chosen.length > 0 && (
          <button
            onClick={() => save([])}
            className='mt-2 h-11 self-start rounded-full bg-[var(--ds-surface-3)] px-4 text-[0.9375rem] font-semibold'
          >
            {t('layout.phone.cameras.settingsReset')}
          </button>
        )}
      </div>
    </section>
  );
}
