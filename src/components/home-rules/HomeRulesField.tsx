import { useState } from 'react';
import { useHass } from '@hakit/core';
import { Plus } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { SwitchTrack } from '@/components/ds/Switch';
import { BUTTON_PRIMARY } from '@/components/layout/ThemeControlsModal/controls';
import { SECTION_HEADING } from '@/components/layout/ThemeControlsModal/typography';
import { useNow } from '@/hooks/useNow';
import { ruleMatches, type HomeRule } from '@/lib/home-rules';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { TEMPLATE_ICONS, useRuleSummary } from './rule-text';
import { HomeRuleSheet } from './HomeRuleSheet';

/**
 * « Maison selon le moment », dans Paramètres → Disposition : ce qui
 * s'applique en ce moment, puis les moments par priorité, chacun résumé en
 * une phrase avec son interrupteur. Un appui ouvre l'éditeur ; « Nouveau
 * moment » part d'un exemple. Réglage commun à tous les téléphones.
 */
export function HomeRulesField() {
  const { t } = useI18n();
  const { behaviourSettings, setBehaviourSettings } = useTheme();
  const rules = behaviourSettings.phoneHomeRules;
  const entities = useHass(s => s.entities);
  const now = useNow();
  // `null` : feuille fermée ; `new` : choix d'un exemple ; sinon le moment ouvert.
  const [open, setOpen] = useState<string | null>(null);

  const save = (next: HomeRule[]) => setBehaviourSettings({ ...behaviourSettings, phoneHomeRules: next });
  const active = rules.filter(r => ruleMatches(r, now, entities));

  return (
    <section className='flex flex-col gap-3' data-testid='home-rules'>
      <div className='mt-3 px-1'>
        <h3 className={SECTION_HEADING}>{t('layout.homeRules.title')}</h3>
        <p className='mt-1 text-[0.9375rem] leading-snug text-[var(--ds-ink-muted)]'>{t('layout.homeRules.hint')}</p>
      </div>

      {active.length > 0 && (
        <p
          role='status'
          className='rounded-[var(--ds-radius-lg)] bg-[var(--ds-home)] px-4 py-4 text-base font-semibold text-[var(--ds-home-ink)]'
        >
          {t('layout.homeRules.nowSummary', { names: active.map(r => r.name).join(', ') })}
        </p>
      )}

      {rules.length > 0 && (
        <ul className='flex flex-col gap-2'>
          {rules.map(rule => (
            <RuleRow
              key={rule.id}
              rule={rule}
              active={active.includes(rule)}
              onOpen={() => setOpen(rule.id)}
              onToggle={() => save(rules.map(r => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r)))}
            />
          ))}
        </ul>
      )}

      <button onClick={() => setOpen('new')} className={BUTTON_PRIMARY}>
        <Plus size={20} aria-hidden='true' /> {t('layout.homeRules.add')}
      </button>

      <HomeRuleSheet ruleId={open} rules={rules} onSave={save} onOpen={setOpen} onClose={() => setOpen(null)} />
    </section>
  );
}

function RuleRow({ rule, active, onOpen, onToggle }: { rule: HomeRule; active: boolean; onOpen: () => void; onToggle: () => void }) {
  const { t } = useI18n();
  const summary = useRuleSummary(rule);
  const Icon = TEMPLATE_ICONS[rule.template ?? 'blank'] ?? TEMPLATE_ICONS.blank;
  return (
    <li className='flex items-center gap-3 rounded-[var(--ds-radius-lg)] bg-[var(--ds-sheet-section)] py-3 pl-4 pr-3'>
      <button
        onClick={onOpen}
        aria-label={t('layout.homeRules.edit', { name: rule.name })}
        className='flex min-w-0 flex-1 items-center gap-3 text-left'
      >
        <span
          aria-hidden='true'
          className='flex size-10 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--ds-ink)_10%,transparent)]'
        >
          <Icon size={20} className={rule.enabled ? undefined : 'text-[var(--ds-ink-muted)]'} />
        </span>
        <span className='min-w-0 flex-1'>
          <span className={cn('flex items-baseline gap-2 text-base font-semibold', !rule.enabled && 'text-[var(--ds-ink-muted)]')}>
            <span className='truncate'>{rule.name || t('layout.homeRules.untitled')}</span>
            {active && <span className='shrink-0 text-xs font-semibold text-[var(--ds-good-text)]'>{t('layout.homeRules.activeNow')}</span>}
          </span>
          <span className='line-clamp-2 text-[0.8125rem] leading-[1.125rem] text-[var(--ds-ink-muted)]'>{summary}</span>
        </span>
      </button>
      <button
        role='switch'
        aria-checked={rule.enabled}
        aria-label={t('layout.homeRules.enable', { name: rule.name })}
        onClick={onToggle}
        className='shrink-0'
      >
        <SwitchTrack on={rule.enabled} />
      </button>
    </li>
  );
}
