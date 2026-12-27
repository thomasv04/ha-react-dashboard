import { useState } from 'react';
import { Copy, Gauge, Trash2 } from 'lucide-react';
import { SETTINGS_CARD } from '@/components/layout/ThemeControlsModal/typography';
import { BUTTON_SECONDARY } from '@/components/layout/ThemeControlsModal/controls';
import { copyText } from '@/lib/clipboard';
import { clearStartupRuns, readStartupRuns, type StartupRun } from '@/lib/startup-timing';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

/** Les étapes d'un démarrage, bout à bout : de quel jalon à quel jalon, et sa couleur. */
const STEPS = [
  { key: 'ha', to: 'card', color: 'var(--ds-ink-muted)' },
  { key: 'bundle', from: 'card', to: 'bundle', color: 'var(--ds-cool)' },
  { key: 'paint', from: 'bundle', to: 'widget', color: 'var(--ds-good)' },
] as const;

const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;

/** Durée de chaque étape ; une étape dont un jalon manque (serveur de dev, sans carte HA) est sautée. */
function steps(run: StartupRun) {
  return STEPS.flatMap(step => {
    const end = run.marks[step.to];
    const start = 'from' in step ? run.marks[step.from] : 0;
    return end === undefined || start === undefined ? [] : [{ ...step, ms: Math.max(0, end - start) }];
  });
}

/**
 * Où part le temps au démarrage de cet écran : Home Assistant jusqu'à la carte,
 * le code du dashboard, puis la première card. Les dix derniers démarrages, pour
 * comparer l'app compagnon et un navigateur avant d'optimiser quoi que ce soit.
 */
export function StartupTimings() {
  const { t } = useI18n();
  const [runs, setRuns] = useState(readStartupRuns);
  const [copied, setCopied] = useState(false);
  const latest = runs[0];

  const summary = () =>
    runs
      .map(run => {
        const parts = steps(run).map(s => `${t(`help.devtools.startup.steps.${s.key}`)} ${seconds(s.ms)}`);
        const config = run.marks.config === undefined ? '' : ` · ${t('help.devtools.startup.config')} ${seconds(run.marks.config)}`;
        const where = t(run.companion ? 'help.devtools.startup.companion' : 'help.devtools.startup.browser');
        const warm = run.cold ? '' : ` (${t('help.devtools.startup.warm')})`;
        const cache = run.cached ? ` · ${t('help.devtools.startup.cache')}` : '';
        return `${new Date(run.at).toLocaleString()} · ${where} ${run.viewport}${warm} · ${parts.join(' + ')} = ${seconds(run.marks.widget ?? 0)}${config}${cache}`;
      })
      .join('\n');

  return (
    <section
      aria-label={t('help.devtools.startup.title')}
      data-testid='devtools-startup'
      className={cn(SETTINGS_CARD, 'flex flex-col gap-4')}
    >
      <h3 className='flex items-center gap-2 text-lg font-semibold'>
        <Gauge size={20} /> {t('help.devtools.startup.title')}
      </h3>
      <p className='text-[0.9375rem] leading-relaxed text-[var(--ds-ink-muted)]'>{t('help.devtools.startup.hint')}</p>

      {latest ? (
        <>
          <div className='flex items-baseline gap-2'>
            <span className='text-3xl font-bold tabular-nums'>{seconds(latest.marks.widget ?? 0)}</span>
            <span className='text-[0.9375rem] text-[var(--ds-ink-muted)]'>{t('help.devtools.startup.toFirstCard')}</span>
          </div>
          <StepBar run={latest} />
          <ul className='flex flex-col gap-2 text-[0.9375rem]'>
            {steps(latest).map(step => (
              <li key={step.key} className='flex items-center gap-2'>
                <span aria-hidden='true' className='size-2.5 shrink-0 rounded-full' style={{ background: step.color }} />
                <span className='flex-1'>{t(`help.devtools.startup.steps.${step.key}`)}</span>
                <span className='tabular-nums text-[var(--ds-ink-muted)]'>{seconds(step.ms)}</span>
              </li>
            ))}
            {latest.marks.config !== undefined && (
              <li className='flex items-center gap-2'>
                <span aria-hidden='true' className='size-2.5 shrink-0 rounded-full border-2 border-[var(--ds-ink-muted)]' />
                <span className='flex-1'>{t(latest.cached ? 'help.devtools.startup.configCached' : 'help.devtools.startup.config')}</span>
                <span className='tabular-nums text-[var(--ds-ink-muted)]'>{seconds(latest.marks.config)}</span>
              </li>
            )}
          </ul>

          {runs.length > 1 && (
            <ol aria-label={t('help.devtools.startup.previous')} className='flex flex-col gap-2 border-t border-[var(--ds-surface-3)] pt-3'>
              {runs.slice(1).map(run => (
                <li key={run.at} className='flex items-center gap-3 text-sm'>
                  <span className='w-28 shrink-0 tabular-nums text-[var(--ds-ink-muted)]'>
                    {new Date(run.at).toLocaleString(undefined, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <StepBar run={run} scale={runs} thin />
                  <span className='w-12 shrink-0 text-right tabular-nums'>{seconds(run.marks.widget ?? 0)}</span>
                </li>
              ))}
            </ol>
          )}

          <div className='flex flex-wrap gap-2'>
            <button className={BUTTON_SECONDARY} onClick={async () => setCopied(await copyText(summary()))}>
              <Copy size={18} /> {copied ? t('help.devtools.startup.copied') : t('help.devtools.startup.copy')}
            </button>
            <button
              className={BUTTON_SECONDARY}
              onClick={() => {
                clearStartupRuns();
                setRuns([]);
              }}
            >
              <Trash2 size={18} /> {t('help.devtools.startup.clear')}
            </button>
          </div>
        </>
      ) : (
        <p className='text-[0.9375rem] text-[var(--ds-ink-muted)]'>{t('help.devtools.startup.empty')}</p>
      )}
    </section>
  );
}

/** Les étapes en barre ; `scale` aligne plusieurs barres sur le plus long démarrage. */
function StepBar({ run, scale, thin }: { run: StartupRun; scale?: StartupRun[]; thin?: boolean }) {
  const parts = steps(run);
  const total = Math.max(1, ...(scale ?? [run]).map(r => r.marks.widget ?? 0));
  return (
    <div
      aria-hidden='true'
      className={cn('flex min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--ds-surface-3)]', thin ? 'h-2' : 'h-3')}
    >
      {parts.map(step => (
        <span key={step.key} style={{ width: `${(step.ms / total) * 100}%`, background: step.color }} />
      ))}
    </div>
  );
}
