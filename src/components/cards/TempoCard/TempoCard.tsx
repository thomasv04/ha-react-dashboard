import { useRef } from 'react';
import { Zap } from 'lucide-react';
import { useI18n } from '@/i18n';
import { isMissingState, readableState } from '@/i18n/translate-or';
import { useWidgetSize } from '@/hooks/useWidgetSize';
import { useSafeEntity } from '@/hooks/useSafeEntity';
import { cn } from '@/lib/utils';
import { useWidgetConfig } from '@/context/WidgetConfigContext';
import { useHideTitle } from '@/hooks/useHideTitle';
import { useNow } from '@/hooks/useNow';
import { useWidgetId } from '@/components/layout/DashboardGrid';
import type { TempoCardConfig } from '@/types/widget-configs';
import { MissingEntity } from '@/components/ui/MissingEntity';

type TempoColor = 'Bleu' | 'Blanc' | 'Rouge' | string;

/** Couleur du jour Tempo : le fond et le texte qui se lit dessus. */
function dayStyle(color: TempoColor): { background: string; color: string } {
  if (color === 'Rouge') return { background: 'var(--ds-alert)', color: '#ffffff' };
  if (color === 'Blanc') return { background: '#eef1f5', color: '#1b2230' };
  // Le bleu d'EDF, pas l'accent : une couleur primaire rouge ferait passer un jour Bleu pour un jour Rouge.
  if (color === 'Bleu') return { background: '#336bdc', color: '#ffffff' };
  return { background: 'var(--ds-surface-3)', color: 'var(--ds-ink)' };
}

/**
 * État d'un capteur EJP → jour de pointe, jour normal, ou `null` si illisible.
 * Les intégrations écrivent « EJP », « Non EJP », « Jour normal », `on`/`off`… :
 * la négation passe en premier, « Non EJP » contient « EJP ».
 */
function ejpDay(state: string | undefined): 'ejp' | 'normal' | null {
  const s = state?.trim().toLowerCase() ?? '';
  if (/^(off|false|0|no)$/.test(s) || /(^|\s)(non|pas|normal)(\s|$|')/.test(s)) return 'normal';
  if (/^(on|true|1|oui|yes|rouge|red)$/.test(s) || s.includes('ejp')) return 'ejp';
  return null;
}

/** Saison EJP par défaut : du 1er novembre au 31 mars. */
const EJP_SEASON = ['11', '12', '1', '2', '3'];

/**
 * Demain n'est pas encore annoncé : avant l'heure d'annonce, si demain tombe
 * dans la saison et qu'il reste des jours EJP à placer. Un compteur absent ne
 * bloque pas.
 */
export function ejpPending(now: Date, months: string[], announceHour: number, remaining: string | undefined): boolean {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return now.getHours() < announceHour && months.includes(String(tomorrow.getMonth() + 1)) && !(Number(remaining) <= 0);
}

/**
 * Tempo EDF : aujourd'hui et demain en grandes tuiles pleines, à la couleur du
 * jour, puis les jours restants de chaque couleur en pastilles.
 */
export function TempoCard() {
  const { t } = useI18n();
  const { getWidgetConfig } = useWidgetConfig();
  const hideTitle = useHideTitle();
  const widgetId = useWidgetId();
  const config = getWidgetConfig<TempoCardConfig>(widgetId || 'tempo');
  const cardRef = useRef<HTMLDivElement>(null);
  // Avant tout retour anticipé : les hooks doivent partir à chaque rendu.
  const size = useWidgetSize(cardRef);
  const now = useNow();

  const current = useSafeEntity(config?.currentColorEntity ?? 'sensor.tempo_current_color');
  const next = useSafeEntity(config?.nextColorEntity ?? 'sensor.tempo_next_color');
  const hc = useSafeEntity(config?.offPeakEntity ?? 'binary_sensor.tempo_off_peak');
  const blue = useSafeEntity(config?.remainingBlueEntity ?? 'sensor.tempo_remaining_blue');
  const white = useSafeEntity(config?.remainingWhiteEntity ?? 'sensor.tempo_remaining_white');
  const red = useSafeEntity(config?.remainingRedEntity ?? 'sensor.tempo_remaining_red');

  if (!current) return <MissingEntity icon={Zap} />;

  const ejp = config?.mode === 'ejp';
  // EJP : pas d'heures creuses ni de jours blancs ; le sous-titre donne les jours de pointe restants.
  const title = ejp ? t('widgets.tempo.ejp.label') : t('widgets.tempo.label');
  const period = ejp
    ? red?.state != null && !isMissingState(red.state)
      ? t('widgets.tempo.ejp.remaining', { value: red.state })
      : ''
    : hc?.state === 'on'
      ? t('widgets.tempo.offPeak')
      : isMissingState(hc?.state)
        ? ''
        : t('widgets.tempo.peak');
  // `key` reste la couleur canonique renvoyée par HA : le style compare une
  // valeur stable, pas le libellé traduit.
  const remaining = ejp
    ? []
    : [
        { key: 'Bleu', label: t('widgets.tempo.blue'), state: blue?.state },
        { key: 'Blanc', label: t('widgets.tempo.white'), state: white?.state },
        { key: 'Rouge', label: t('widgets.tempo.red'), state: red?.state },
      ].filter(r => r.state != null && !isMissingState(r.state));

  /** Ce qu'affiche la tuile d'un jour : le texte et ses couleurs. */
  const show = (state: string | undefined, isTomorrow = false) => {
    if (!ejp) return { text: readableState(state ?? '—', t), style: dayStyle(state ?? '') };
    const kind = ejpDay(state);
    const announceHour = Number(config?.ejpAnnounceHour ?? 14);
    if (isTomorrow && kind !== 'ejp' && ejpPending(now, config?.ejpMonths ?? EJP_SEASON, announceHour, red?.state)) {
      return { text: t('widgets.tempo.ejp.pending'), style: dayStyle('') };
    }
    return {
      text: kind ? t(`widgets.tempo.ejp.${kind}`) : readableState(state ?? '—', t),
      style: dayStyle(kind === 'ejp' ? 'Rouge' : ''),
    };
  };
  const days = [
    { label: t('widgets.tempo.today'), ...show(current.state) },
    { label: t('widgets.tempo.tomorrow'), ...show(next?.state, true) },
  ];

  // Une rangée : les deux jours en pastilles, sans les jours restants.
  if (size.squat) {
    return (
      <div
        ref={cardRef}
        className='flex h-full items-center gap-3 overflow-hidden rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-2)] px-4 text-[var(--ds-ink)]'
      >
        <div className='min-w-0 shrink'>
          {!hideTitle && <div className='truncate text-[1.0625rem] font-semibold leading-tight'>{title}</div>}
          {period && <div className='truncate text-sm text-[var(--ds-ink-muted)]'>{period}</div>}
        </div>
        <div className='ml-auto flex gap-2'>
          {days.map(d => (
            <span
              key={d.label}
              className='flex h-11 items-center rounded-[var(--ds-radius-pill)] px-4 text-sm font-semibold'
              style={d.style}
            >
              {d.text}
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={cardRef}
      className='flex h-full flex-col gap-3 overflow-hidden rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-2)] p-[var(--ds-space-4)] text-[var(--ds-ink)]'
    >
      <div className='min-w-0'>
        {!hideTitle && <div className='truncate text-[1.0625rem] font-semibold leading-tight'>{title}</div>}
        {period && <div className='truncate text-sm text-[var(--ds-ink-muted)]'>{period}</div>}
      </div>

      <div className='grid min-h-0 flex-1 grid-cols-2 gap-2'>
        {days.map(d => (
          <div key={d.label} className='flex min-h-[64px] flex-col justify-between rounded-[var(--ds-radius-lg)] p-3' style={d.style}>
            <span className='text-sm'>{d.label}</span>
            <span className={cn('font-semibold leading-tight', size.h === 'short' ? 'text-xl' : 'text-[1.75rem]')}>{d.text}</span>
          </div>
        ))}
      </div>

      {/* Les jours restants à partir de trois rangées : sur deux, ils écrasaient les jours. */}
      {!size.compact && size.h !== 'short' && remaining.length > 0 && (
        <div className='flex shrink-0 flex-wrap gap-2'>
          {remaining.map(r => (
            <span
              key={r.key}
              className='inline-flex h-10 items-center gap-2 rounded-[var(--ds-radius-pill)] bg-[var(--ds-surface-3)] px-4 text-sm font-semibold'
            >
              <span aria-hidden='true' className='size-2.5 rounded-full' style={{ background: dayStyle(r.key).background }} />
              {r.label} {t('widgets.tempo.days', { value: r.state ?? '?' })}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
