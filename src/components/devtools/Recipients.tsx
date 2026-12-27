import { useEffect, useState } from 'react';
import { useHass } from '@hakit/core';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '@/components/layout/ThemeControlsModal/controls';
import { SETTINGS_CARD } from '@/components/layout/ThemeControlsModal/typography';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

interface HAUser {
  name: string | null;
  is_active: boolean;
  system_generated: boolean;
}

/** Les comptes à qui adresser l'événement (`users`). Aucun choisi : tous les écrans. */
export function Recipients({ value, onChange }: { value: string[]; onChange: (users: string[]) => void }) {
  const { t } = useI18n();
  const connection = useHass(s => s.connection);
  const [names, setNames] = useState<string[]>([]);

  useEffect(() => {
    // Réservée aux administrateurs, comme les Outils de développement.
    connection?.sendMessagePromise<HAUser[]>({ type: 'config/auth/list' }).then(
      list => {
        if (Array.isArray(list)) setNames(list.flatMap(u => (u.name && u.is_active && !u.system_generated ? [u.name] : [])));
      },
      () => {}
    );
  }, [connection]);

  if (names.length === 0) return null;

  return (
    <section className={cn(SETTINGS_CARD, 'flex flex-col gap-3')}>
      <div role='group' aria-label={t('help.devtools.users')} className='flex flex-col gap-2'>
        <span className='text-[0.9375rem] font-semibold text-[var(--ds-ink-muted)]'>{t('help.devtools.users')}</span>
        <div className='flex flex-wrap gap-2'>
          {names.map(name => {
            const on = value.includes(name);
            return (
              <button
                key={name}
                type='button'
                aria-pressed={on}
                onClick={() => onChange(on ? value.filter(n => n !== name) : [...value, name])}
                className={on ? BUTTON_PRIMARY : BUTTON_SECONDARY}
              >
                {name}
              </button>
            );
          })}
        </div>
      </div>
      <p className='text-[0.9375rem] leading-relaxed text-[var(--ds-ink-muted)]'>{t('help.devtools.usersDesc')}</p>
    </section>
  );
}
