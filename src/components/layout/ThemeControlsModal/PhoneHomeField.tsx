import { createElement } from 'react';
import { Check } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { usePages } from '@/context/PageContext';
import { isTilePage, pageIcon, sortPages } from '@/components/shell/page-icon';
import { useI18n } from '@/i18n';
import { SECTION_HEADING, SETTINGS_CARD } from './typography';
import { cn } from '@/lib/utils';

/**
 * La page de l'onglet Maison du téléphone : une page pensée pour lui, plus
 * compacte que celle de la tablette. Sans choix, la page d'accueil de la
 * tablette. Le plan n'y figure pas : il a son onglet.
 */
export function PhoneHomeField() {
  const { t } = useI18n();
  const { behaviourSettings, setBehaviourSettings } = useTheme();
  const { pages } = usePages();
  const choices = sortPages(pages).filter(isTilePage);
  if (choices.length < 2) return null;

  const chosen = choices.some(p => p.id === behaviourSettings.phoneHomePage) ? behaviourSettings.phoneHomePage : '';
  const save = (phoneHomePage: string) => setBehaviourSettings({ ...behaviourSettings, phoneHomePage });
  const rows = [
    { id: '', label: t('layout.phone.home.same'), page: undefined },
    ...choices.map(p => ({ id: p.id, label: p.label, page: p })),
  ];

  return (
    <section className='flex flex-col gap-3'>
      <h3 className={cn(SECTION_HEADING, 'mt-3 px-1')}>{t('layout.phone.home.settingsTitle')}</h3>
      <div className={cn(SETTINGS_CARD, 'flex flex-col gap-1')}>
        <p className='mb-2 text-[0.9375rem] leading-relaxed text-[var(--ds-ink-muted)]'>{t('layout.phone.home.settingsHint')}</p>
        <ul role='radiogroup' aria-label={t('layout.phone.home.settingsTitle')} className='flex flex-col'>
          {rows.map(({ id, label, page }) => (
            <li key={id || 'same'} role='none'>
              <button
                role='radio'
                aria-checked={chosen === id}
                onClick={() => save(id)}
                className='flex min-h-12 w-full items-center gap-3 py-2 text-left text-[1.0625rem] font-semibold'
              >
                {page && createElement(pageIcon(page), { size: 18, 'aria-hidden': true, className: 'shrink-0 text-[var(--ds-ink-muted)]' })}
                <span className='min-w-0 flex-1 truncate'>{label}</span>
                {chosen === id && <Check size={18} aria-hidden='true' className='shrink-0 text-[var(--ds-cool)]' />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
