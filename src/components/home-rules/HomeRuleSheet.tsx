import { Fragment, useState, type ReactNode } from 'react';
import { useHass } from '@hakit/core';
import { ArrowDown, ArrowUp, Check, ChevronLeft, Plus } from 'lucide-react';
import { Sheet } from '@/components/ds/Sheet';
import { SwitchTrack } from '@/components/ds/Switch';
import { BUTTON_PRIMARY, INPUT, Segmented } from '@/components/layout/ThemeControlsModal/controls';
import { EntityPicker } from '@/components/layout/WidgetEditModal/EntityPicker';
import { quickActionIds } from '@/components/phone/home-top';
import { isTilePage, sortPages } from '@/components/shell/page-icon';
import { useDashboardLayout } from '@/context/DashboardLayoutContext';
import { usePages } from '@/context/PageContext';
import { useBackClose } from '@/hooks/useBackClose';
import { useNow } from '@/hooks/useNow';
import { friendlyName } from '@/lib/ha-service';
import {
  applyHomeView,
  newRule,
  RULE_TEMPLATES,
  ruleMatches,
  type HomeRule,
  type RuleCondition,
  type RuleConditionKind,
  type RuleTemplate,
} from '@/lib/home-rules';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import {
  ACTION_ICONS,
  ACTION_SLOTS,
  capitalize,
  CONDITION_KINDS,
  conditionText,
  hasAction,
  TEMPLATE_ICONS,
  useActionValues,
  useRulePage,
  useWidgetNames,
  type ActionSlot,
} from './rule-text';

/** Un sous-écran de l'éditeur. `index` égal au nombre de conditions : une condition à ajouter. */
type Sub = { kind: 'condition'; index: number } | { kind: 'addAction' } | { kind: 'action'; slot: ActionSlot };

const NEW_CONDITION: Record<RuleConditionKind, RuleCondition> = {
  time: { kind: 'time', from: '18:00', to: '22:00', days: [] },
  sun: { kind: 'sun', period: 'night', offset: 0 },
  presence: { kind: 'presence', person: 'anyone', home: true },
  state: { kind: 'state', entityId: '', state: '', negate: false },
};
/** Du lundi au dimanche, comme on lit une semaine. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const OFFSETS = [-60, -30, -15, 0, 15, 30, 60];

const CARD = 'rounded-[var(--ds-radius-lg)] bg-[var(--ds-sheet-section)]';
const ROUND =
  'flex size-11 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--ds-ink)_10%,transparent)] disabled:opacity-30';
const PILL = 'touch-target h-9 rounded-full bg-[color-mix(in_srgb,var(--ds-ink)_10%,transparent)] px-3 text-[0.8125rem] font-semibold';
const PILL_ON = 'shadow-[inset_0_0_0_2px_var(--ds-accent)]';
const DANGER = 'h-12 rounded-full text-base font-semibold text-[var(--ds-alert-text)]';

/**
 * L'éditeur d'un moment « Maison selon le moment », en phrase à trous :
 * « Quand [condition] et [condition] (+), Maison met en haut [cards] (+). »
 * Un trou s'ouvre dans la même feuille (retour en haut, ou le geste retour) et
 * ne s'applique qu'à « OK » ; le nom, l'interrupteur et la priorité
 * s'enregistrent tout de suite. L'aperçu de Maison suit en direct.
 */
export function HomeRuleSheet({
  ruleId,
  rules,
  onSave,
  onOpen,
  onClose,
}: {
  /** `new` : choisir un exemple ; un id : le moment ; `null` : fermée. */
  ruleId: string | null;
  rules: HomeRule[];
  onSave: (rules: HomeRule[]) => void;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const rule = rules.find(r => r.id === ruleId);
  // Le sous-écran ouvert, rattaché à son moment : en ouvrir un autre repart de l'éditeur.
  const [opened, setOpened] = useState<{ ruleId: string | null; sub: Sub } | null>(null);
  const sub = opened?.ruleId === ruleId ? opened.sub : null;
  const setSub = (next: Sub | null) => setOpened(next && { ruleId, sub: next });
  const close = () => {
    setOpened(null);
    onClose();
  };
  useBackClose(sub !== null, () => setSub(null));

  const update = (patch: Partial<HomeRule>) => rule && onSave(rules.map(r => (r.id === rule.id ? { ...r, ...patch } : r)));
  const create = (template: RuleTemplate) => {
    const created = newRule(template, t(`layout.homeRules.templates.${template}`));
    onSave([...rules, created]);
    onOpen(created.id);
  };

  const title = !rule
    ? t('layout.homeRules.chooseTemplate')
    : sub?.kind === 'condition'
      ? t('layout.homeRules.whenTitle')
      : sub?.kind === 'addAction'
        ? t('layout.homeRules.addAction')
        : sub?.kind === 'action'
          ? t(`layout.homeRules.actions.${sub.slot}.label`)
          : t('layout.homeRules.sheetTitle');
  const back = () => setSub(null);

  return (
    <Sheet open={ruleId !== null} onClose={close} title={title} closeLabel={t('common.close')}>
      <div data-testid='home-rule-sheet' className='flex flex-col gap-4'>
        {ruleId === 'new' && <Templates onPick={create} />}
        {rule && sub && (
          <button onClick={back} className='-mt-1 flex w-fit items-center gap-1 text-[0.9375rem] font-semibold text-[var(--ds-ink-muted)]'>
            <ChevronLeft size={18} aria-hidden='true' /> {rule.name || t('layout.homeRules.untitled')}
          </button>
        )}
        {rule && !sub && (
          <RuleView
            rule={rule}
            update={update}
            position={rules.indexOf(rule)}
            count={rules.length}
            before={rules[rules.indexOf(rule) - 1]?.name}
            onMove={delta => {
              const i = rules.indexOf(rule);
              const next = [...rules];
              [next[i], next[i + delta]] = [next[i + delta], next[i]];
              onSave(next);
            }}
            open={setSub}
            onDelete={() => {
              onSave(rules.filter(r => r.id !== rule.id));
              close();
            }}
          />
        )}
        {rule && sub?.kind === 'condition' && (
          <ConditionEditor
            key={sub.index}
            initial={rule.when[sub.index]}
            onDone={c => {
              const when = [...rule.when];
              when[sub.index] = c;
              update({ when });
              back();
            }}
            onRemove={
              rule.when[sub.index]
                ? () => {
                    update({ when: rule.when.filter((_, i) => i !== sub.index) });
                    back();
                  }
                : undefined
            }
          />
        )}
        {rule && sub?.kind === 'addAction' && (
          <div className='flex flex-col gap-2'>
            {ACTION_SLOTS.filter(slot => !hasAction(rule, slot)).map(slot => {
              const Icon = ACTION_ICONS[slot];
              return (
                <Choice
                  key={slot}
                  icon={<Icon size={20} />}
                  title={t(`layout.homeRules.actions.${slot}.label`)}
                  detail={t(`layout.homeRules.actions.${slot}.desc`)}
                  onClick={() => setSub({ kind: 'action', slot })}
                />
              );
            })}
          </div>
        )}
        {rule && sub?.kind === 'action' && (
          <ActionEditor
            key={sub.slot}
            rule={rule}
            slot={sub.slot}
            onDone={patch => {
              update(patch);
              back();
            }}
          />
        )}
      </div>
    </Sheet>
  );
}

/** Une rangée qu'on touche : icône dans un rond gris, intitulé, détail. */
function Choice({ icon, title, detail, onClick }: { icon: ReactNode; title: string; detail: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className={cn(CARD, 'flex min-h-[68px] items-center gap-3 px-4 py-3 text-left')}>
      <span
        aria-hidden='true'
        className='flex size-10 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--ds-ink)_10%,transparent)]'
      >
        {icon}
      </span>
      <span className='min-w-0 flex-1'>
        <span className='block text-base font-semibold'>{title}</span>
        <span className='block text-[0.8125rem] leading-snug text-[var(--ds-ink-muted)]'>{detail}</span>
      </span>
    </button>
  );
}

function Templates({ onPick }: { onPick: (template: RuleTemplate) => void }) {
  const { t } = useI18n();
  return (
    <div className='flex flex-col gap-2'>
      <p className='px-1 text-[0.9375rem] leading-snug text-[var(--ds-ink-muted)]'>{t('layout.homeRules.templatesHint')}</p>
      {(Object.keys(RULE_TEMPLATES) as RuleTemplate[]).map(template => {
        const Icon = template === 'blank' ? Plus : TEMPLATE_ICONS[template];
        return (
          <Choice
            key={template}
            icon={<Icon size={20} />}
            title={t(`layout.homeRules.templates.${template}`)}
            detail={t(`layout.homeRules.templateDesc.${template}`)}
            onClick={() => onPick(template)}
          />
        );
      })}
    </div>
  );
}

/** Un trou de la phrase, rempli : on le touche pour le changer. */
const Blank = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button
    onClick={onClick}
    className='mx-1 inline-flex h-[38px] max-w-full items-center rounded-full bg-[color-mix(in_srgb,var(--ds-ink)_10%,transparent)] px-4 align-middle text-lg font-semibold'
  >
    <span className='truncate'>{children}</span>
  </button>
);

/** Un trou à ajouter : un rond cerclé, un « + ». */
const AddBlank = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button
    onClick={onClick}
    aria-label={label}
    title={label}
    className='mx-1 inline-flex size-[38px] items-center justify-center rounded-full align-middle shadow-[inset_0_0_0_2px_color-mix(in_srgb,var(--ds-ink)_16%,transparent)]'
  >
    <Plus size={18} aria-hidden='true' />
  </button>
);

function RuleView({
  rule,
  update,
  position,
  count,
  before,
  onMove,
  open,
  onDelete,
}: {
  rule: HomeRule;
  update: (patch: Partial<HomeRule>) => void;
  /** Rang du moment (0 = le plus prioritaire), sur `count`. */
  position: number;
  count: number;
  /** Le nom du moment qui passe juste avant. */
  before?: string;
  onMove: (delta: -1 | 1) => void;
  open: (sub: Sub) => void;
  onDelete: () => void;
}) {
  const { t, tArray } = useI18n();
  const entities = useHass(s => s.entities);
  const now = useNow();
  const values = useActionValues(rule);
  const [confirming, setConfirming] = useState(false);
  const applies = ruleMatches(rule, now, entities);
  const actions = ACTION_SLOTS.filter(slot => hasAction(rule, slot));

  return (
    <>
      <div className='flex items-start gap-3'>
        <div className='min-w-0 flex-1'>
          <input
            aria-label={t('layout.homeRules.name')}
            placeholder={t('layout.homeRules.untitled')}
            value={rule.name}
            onChange={e => update({ name: e.target.value })}
            className='w-full border-b border-[var(--ds-field-border)] bg-transparent text-[1.75rem] font-bold leading-tight outline-none placeholder:text-[var(--ds-ink-muted)] focus-visible:outline-2 focus-visible:outline-[var(--ds-accent)]'
          />
          <p
            role='status'
            className={cn('mt-1 text-[0.9375rem] font-semibold', applies ? 'text-[var(--ds-good-text)]' : 'text-[var(--ds-ink-muted)]')}
          >
            {!rule.enabled ? t('layout.homeRules.off') : applies ? t('layout.homeRules.appliesNow') : t('layout.homeRules.notNow')}
          </p>
        </div>
        <button
          role='switch'
          aria-checked={rule.enabled}
          aria-label={t('layout.homeRules.enabled')}
          onClick={() => update({ enabled: !rule.enabled })}
          className='mt-1 shrink-0'
        >
          <SwitchTrack on={rule.enabled} />
        </button>
      </div>

      <p data-testid='home-rule-sentence' className={cn(CARD, 'px-4 py-3 text-[1.3125rem] font-medium leading-[3rem]')}>
        {rule.when.length
          ? rule.when.map((c, i) => (
              <Fragment key={i}>
                {i === 0 ? t('layout.homeRules.sentence.when') : t('layout.homeRules.sentence.and')}{' '}
                <Blank onClick={() => open({ kind: 'condition', index: i })}>{conditionText(c, t, tArray, entities)}</Blank>{' '}
              </Fragment>
            ))
          : `${capitalize(t('layout.homeRules.sentence.always'))} `}
        <span className='whitespace-nowrap'>
          <AddBlank label={t('layout.homeRules.addCondition')} onClick={() => open({ kind: 'condition', index: rule.when.length })} />,
        </span>{' '}
        {t('layout.homeRules.sentence.home')}{' '}
        {actions.length ? (
          actions.map((slot, i) => (
            <Fragment key={slot}>
              {i > 0 && `${t('layout.homeRules.sentence.and')} `}
              {t(`layout.homeRules.sentence.${slot}`)} <Blank onClick={() => open({ kind: 'action', slot })}>{values[slot]}</Blank>{' '}
            </Fragment>
          ))
        ) : (
          <span className='text-[var(--ds-ink-muted)]'>{t('layout.homeRules.sentence.nothing')} </span>
        )}
        {/* Le point reste collé au dernier trou : seul sur sa ligne, il se perd. */}
        <span className='whitespace-nowrap'>
          {actions.length < ACTION_SLOTS.length && (
            <AddBlank label={t('layout.homeRules.addAction')} onClick={() => open({ kind: 'addAction' })} />
          )}
          .
        </span>
      </p>

      <Preview rule={rule} />

      {count > 1 && (
        <div className={cn(CARD, 'flex items-center gap-2 py-2 pl-4 pr-2')}>
          <span className='min-w-0 flex-1 text-[0.9375rem]'>
            <span className='font-semibold'>{t('layout.homeRules.priority', { position: position + 1, count })}</span>
            <span className='text-[var(--ds-ink-muted)]'>
              {' · '}
              {before ? t('layout.homeRules.priorityBefore', { name: before }) : t('layout.homeRules.priorityFirst')}
            </span>
          </span>
          <button
            onClick={() => onMove(-1)}
            disabled={position === 0}
            aria-label={t('layout.homeRules.moveUp', { name: rule.name })}
            title={t('layout.homeRules.moveUp', { name: rule.name })}
            className={ROUND}
          >
            <ArrowUp size={18} aria-hidden='true' />
          </button>
          <button
            onClick={() => onMove(1)}
            disabled={position === count - 1}
            aria-label={t('layout.homeRules.moveDown', { name: rule.name })}
            title={t('layout.homeRules.moveDown', { name: rule.name })}
            className={ROUND}
          >
            <ArrowDown size={18} aria-hidden='true' />
          </button>
        </div>
      )}

      <button
        onClick={() => (confirming ? onDelete() : setConfirming(true))}
        className={cn(DANGER, confirming && 'bg-[var(--ds-alert-fill)] text-white')}
      >
        {confirming ? t('layout.homeRules.deleteConfirm', { name: rule.name }) : t('layout.homeRules.delete')}
      </button>
    </>
  );
}

/** Maison avec ce moment seul : ses quatre premières cards, celles mises en haut en bleu. */
function Preview({ rule }: { rule: HomeRule }) {
  const { t } = useI18n();
  const page = useRulePage(rule);
  const { allLayouts } = useDashboardLayout();
  const { nameOf, kindOf } = useWidgetNames(page?.id);
  const layout = page ? allLayouts[page.id] : undefined;
  if (!page || !layout) return null;
  const ids = applyHomeView(layout, { pin: rule.pin, hide: rule.hide }).panels.flatMap(p => p.widgets.map(w => w.id));
  return (
    <section aria-label={t('layout.homeRules.preview')} className='flex flex-col gap-2'>
      <div className='flex items-baseline justify-between gap-3 px-1'>
        <h3 className='shrink-0 text-lg font-bold'>{t('layout.homeRules.preview')}</h3>
        {rule.hide.length > 0 && (
          <span className='truncate text-[0.8125rem] text-[var(--ds-ink-muted)]'>
            {t('layout.homeRules.previewHidden', { names: rule.hide.map(nameOf).join(', ') })}
          </span>
        )}
      </div>
      {ids.length ? (
        <ol className='grid grid-cols-2 gap-2'>
          {ids.slice(0, 4).map(id => {
            const pinned = rule.pin.includes(id);
            return (
              <li
                key={id}
                className={cn(
                  'h-[60px] rounded-[18px] px-3 py-3',
                  pinned ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]' : 'bg-[var(--ds-sheet-section)]'
                )}
              >
                <span className='block truncate text-sm font-semibold'>{nameOf(id)}</span>
                <span className={cn('block truncate text-xs', pinned ? 'text-[var(--ds-tile-on-muted)]' : 'text-[var(--ds-ink-muted)]')}>
                  {pinned ? t('layout.homeRules.pinned') : kindOf(id)}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className='px-1 text-[0.9375rem] text-[var(--ds-ink-muted)]'>{t('layout.homeRules.noCards')}</p>
      )}
    </section>
  );
}

/** Une liste où l'on coche : numérotée dans l'ordre des appuis, ou d'une coche. */
function PickList({
  items,
  picked,
  onChange,
  numbered,
  label,
}: {
  items: { id: string; name: string; detail: string; disabled?: boolean }[];
  picked: string[];
  onChange: (picked: string[]) => void;
  numbered: boolean;
  label: string;
}) {
  return (
    <div role='group' aria-label={label} className={cn(CARD, 'overflow-hidden')}>
      {items.map((item, i) => {
        const n = picked.indexOf(item.id);
        return (
          <button
            key={item.id}
            aria-pressed={n >= 0}
            disabled={item.disabled}
            onClick={() => onChange(n >= 0 ? picked.filter(id => id !== item.id) : [...picked, item.id])}
            className={cn(
              'flex min-h-[58px] w-full items-center gap-3 px-4 py-2 text-left disabled:opacity-50',
              i > 0 && 'border-t border-[color-mix(in_srgb,var(--ds-ink)_6%,transparent)]'
            )}
          >
            <span
              aria-hidden='true'
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold',
                n >= 0
                  ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]'
                  : 'shadow-[inset_0_0_0_2px_color-mix(in_srgb,var(--ds-ink)_25%,transparent)]'
              )}
            >
              {n >= 0 && (numbered ? n + 1 : <Check size={16} />)}
            </span>
            <span className='min-w-0 flex-1'>
              <span className='block truncate text-base font-semibold'>{item.name}</span>
              <span className='block truncate text-[0.8125rem] text-[var(--ds-ink-muted)]'>{item.detail}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ConditionEditor({
  initial,
  onDone,
  onRemove,
}: {
  initial: RuleCondition | undefined;
  onDone: (c: RuleCondition) => void;
  /** Absent pour une condition qu'on ajoute. */
  onRemove?: () => void;
}) {
  const { t, tArray } = useI18n();
  const entities = useHass(s => s.entities);
  const [c, setC] = useState<RuleCondition>(initial ?? NEW_CONDITION.time);

  return (
    <>
      <Segmented
        label={t('layout.homeRules.kind')}
        value={c.kind}
        onChange={kind => setC(kind === c.kind ? c : NEW_CONDITION[kind])}
        className='[&>button]:px-1'
        options={CONDITION_KINDS.map(k => ({ value: k, label: t(`layout.homeRules.conditions.${k}.short`) }))}
      />
      <ConditionFields c={c} onChange={setC} />
      <p className='px-1 text-[0.9375rem] leading-snug text-[var(--ds-ink-muted)]'>
        {t('layout.homeRules.reads')} <span className='font-semibold text-[var(--ds-ink)]'>{conditionText(c, t, tArray, entities)}</span>
      </p>
      <button onClick={() => onDone(c)} disabled={c.kind === 'state' && !c.entityId} className={BUTTON_PRIMARY}>
        {onRemove ? t('layout.homeRules.ok') : t('layout.homeRules.addConfirm')}
      </button>
      {onRemove && (
        <button onClick={onRemove} className={DANGER}>
          {t('layout.homeRules.removeCondition')}
        </button>
      )}
    </>
  );
}

function ConditionFields({ c, onChange }: { c: RuleCondition; onChange: (c: RuleCondition) => void }) {
  const { t, tArray } = useI18n();
  const entities = useHass(s => s.entities);

  if (c.kind === 'time') {
    const short = tArray('layout.homeRules.daysShort');
    const long = tArray('layout.homeRules.daysLong');
    const presets: { key: string; days: number[] }[] = [
      { key: 'weekdays', days: [1, 2, 3, 4, 5] },
      { key: 'weekend', days: [0, 6] },
      { key: 'everyDay', days: [] },
    ];
    const toggle = (d: number) => {
      const days = c.days.length ? c.days : WEEK;
      const next = days.includes(d) ? days.filter(x => x !== d) : [...days, d];
      onChange({ ...c, days: next.length === 7 ? [] : next });
    };
    return (
      <>
        <div className='grid grid-cols-2 gap-2'>
          {(['from', 'to'] as const).map(k => (
            <label key={k} className={cn(CARD, 'flex flex-col gap-1 border border-[var(--ds-field-border)] px-4 py-3')}>
              <span className='text-[0.8125rem] font-semibold text-[var(--ds-ink-muted)]'>
                {t(`layout.homeRules.conditions.time.${k}`)}
              </span>
              <input
                type='time'
                value={c[k]}
                onChange={e => e.target.value && onChange({ ...c, [k]: e.target.value })}
                className='w-full bg-transparent text-[2rem] font-medium tabular-nums outline-none'
              />
            </label>
          ))}
        </div>
        <div className='flex flex-col gap-2'>
          <span className='px-1 text-[0.9375rem] font-semibold'>{t('layout.homeRules.conditions.time.days')}</span>
          <div role='group' aria-label={t('layout.homeRules.conditions.time.days')} className='flex justify-between gap-1'>
            {WEEK.map(d => {
              const on = !c.days.length || c.days.includes(d);
              return (
                <button
                  key={d}
                  aria-pressed={on}
                  aria-label={long[d]}
                  title={long[d]}
                  onClick={() => toggle(d)}
                  className={cn(
                    'flex size-[42px] items-center justify-center rounded-full text-[0.9375rem] font-semibold',
                    on ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]' : 'bg-[color-mix(in_srgb,var(--ds-ink)_10%,transparent)]'
                  )}
                >
                  {short[d]}
                </button>
              );
            })}
          </div>
          <div className='flex flex-wrap gap-2'>
            {presets.map(p => (
              <button
                key={p.key}
                onClick={() => onChange({ ...c, days: p.days })}
                className={cn(PILL, [...c.days].sort().join() === [...p.days].sort().join() && PILL_ON)}
              >
                {capitalize(t(`layout.homeRules.conditions.time.${p.key}`))}
              </button>
            ))}
          </div>
        </div>
        <p className='px-1 text-[0.8125rem] leading-snug text-[var(--ds-ink-muted)]'>{t('layout.homeRules.conditions.time.overnight')}</p>
      </>
    );
  }

  if (c.kind === 'sun') {
    return (
      <>
        <Segmented
          label={t('layout.homeRules.conditions.sun.label')}
          value={c.period}
          onChange={period => onChange({ ...c, period })}
          options={[
            { value: 'day', label: t('layout.homeRules.conditions.sun.day') },
            { value: 'night', label: t('layout.homeRules.conditions.sun.night') },
          ]}
        />
        <div className='flex flex-col gap-2'>
          <span className='px-1 text-[0.9375rem] font-semibold'>{t('layout.homeRules.conditions.sun.offset')}</span>
          <Segmented
            label={t('layout.homeRules.conditions.sun.offset')}
            value={c.offset}
            onChange={offset => onChange({ ...c, offset })}
            className='[&>button]:px-0'
            options={OFFSETS.map(o => ({ value: o, label: o === 0 ? '0' : `${o > 0 ? '+' : '−'}${Math.abs(o)}` }))}
          />
          <p className='px-1 text-[0.8125rem] leading-snug text-[var(--ds-ink-muted)]'>{t('layout.homeRules.conditions.sun.offsetHint')}</p>
        </div>
      </>
    );
  }

  if (c.kind === 'presence') {
    const people = Object.keys(entities)
      .filter(id => id.startsWith('person.'))
      .sort();
    return (
      <>
        <Segmented
          label={t('layout.homeRules.conditions.presence.label')}
          value={c.home ? 'home' : 'away'}
          onChange={v => onChange({ ...c, home: v === 'home' })}
          options={[
            { value: 'home', label: t('layout.homeRules.conditions.presence.home') },
            { value: 'away', label: t('layout.homeRules.conditions.presence.away') },
          ]}
        />
        <div role='radiogroup' aria-label={t('layout.homeRules.conditions.presence.who')} className={cn(CARD, 'flex flex-col p-1')}>
          {['anyone', ...people].map(id => {
            const on = c.person === id;
            return (
              <button
                key={id}
                role='radio'
                aria-checked={on}
                onClick={() => onChange({ ...c, person: id })}
                className={cn(
                  'flex min-h-12 items-center gap-3 rounded-[var(--ds-radius-md)] px-3 text-left',
                  on && 'bg-[color-mix(in_srgb,var(--ds-ink)_10%,transparent)]'
                )}
              >
                <span className='min-w-0 flex-1 truncate text-base font-semibold'>
                  {id === 'anyone' ? t('layout.homeRules.conditions.presence.anyone') : (friendlyName(entities[id]) ?? id)}
                </span>
                {on && <Check size={18} aria-hidden='true' />}
              </button>
            );
          })}
        </div>
      </>
    );
  }

  // État d'une entité : quelques valeurs proposées, l'état actuel d'abord.
  const entity = c.entityId ? entities[c.entityId] : undefined;
  const options = [entity?.state, ...((entity?.attributes?.options as string[] | undefined) ?? [])].filter(
    (v, i, all): v is string => !!v && all.indexOf(v) === i
  );
  return (
    <>
      <EntityPicker
        label={t('layout.homeRules.conditions.state.entity')}
        value={c.entityId}
        onChange={entityId => onChange({ ...c, entityId, state: entities[entityId]?.state ?? c.state })}
        autoOpen={!c.entityId}
      />
      <Segmented
        label={t('layout.homeRules.conditions.state.label')}
        value={c.negate ? 'not' : 'is'}
        onChange={v => onChange({ ...c, negate: v === 'not' })}
        options={[
          { value: 'is', label: t('layout.homeRules.conditions.state.is') },
          { value: 'not', label: t('layout.homeRules.conditions.state.isNot') },
        ]}
      />
      <label className='flex flex-col gap-2'>
        <span className='px-1 text-[0.9375rem] font-semibold'>{t('layout.homeRules.conditions.state.value')}</span>
        <input className={INPUT} value={c.state} onChange={e => onChange({ ...c, state: e.target.value })} />
      </label>
      {options.length > 0 && (
        <div className='flex flex-wrap gap-2'>
          {options.map(v => (
            <button key={v} onClick={() => onChange({ ...c, state: v })} className={cn(PILL, c.state === v && PILL_ON)}>
              {v}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function ActionEditor({ rule, slot, onDone }: { rule: HomeRule; slot: ActionSlot; onDone: (patch: Partial<HomeRule>) => void }) {
  const { t } = useI18n();
  const { pages } = usePages();
  const page = useRulePage(rule);
  const { ids, nameOf, kindOf } = useWidgetNames(page?.id);
  const actionsJoined = useHass(s => quickActionIds(s.entities).join(','));
  const actionNames = useHass(s =>
    (actionsJoined ? actionsJoined.split(',') : []).map(id => friendlyName(s.entities[id]) ?? id).join('\n')
  );
  const existing = hasAction(rule, slot);
  const [picked, setPicked] = useState<string[]>(
    slot === 'page' ? (rule.page ? [rule.page] : []) : slot === 'actions' ? (rule.actions ?? []) : rule[slot]
  );

  const commit = () => onDone(slot === 'page' ? { page: picked[0] } : slot === 'actions' ? { actions: picked } : { [slot]: picked });
  const clear = () => onDone(slot === 'page' ? { page: undefined } : slot === 'actions' ? { actions: undefined } : { [slot]: [] });

  let body: ReactNode;
  if (slot === 'page') {
    body = (
      <div role='radiogroup' aria-label={t('layout.homeRules.actions.page.label')} className={cn(CARD, 'flex flex-col p-1')}>
        {sortPages(pages)
          .filter(isTilePage)
          .map(p => {
            const on = picked[0] === p.id;
            return (
              <button
                key={p.id}
                role='radio'
                aria-checked={on}
                onClick={() => setPicked([p.id])}
                className={cn(
                  'flex min-h-12 items-center gap-3 rounded-[var(--ds-radius-md)] px-3 text-left',
                  on && 'bg-[color-mix(in_srgb,var(--ds-ink)_10%,transparent)]'
                )}
              >
                <span className='min-w-0 flex-1 truncate text-base font-semibold'>{p.label}</span>
                {on && <Check size={18} aria-hidden='true' />}
              </button>
            );
          })}
      </div>
    );
  } else if (slot === 'actions') {
    const all = actionsJoined ? actionsJoined.split(',') : [];
    const names = actionNames.split('\n');
    body = all.length ? (
      <PickList
        label={t('layout.homeRules.actions.actions.label')}
        numbered
        items={all.map((id, i) => ({ id, name: names[i] ?? id, detail: t(`layout.homeRules.domains.${id.split('.')[0]}`) }))}
        picked={picked.filter(id => all.includes(id))}
        onChange={setPicked}
      />
    ) : (
      <p className='px-1 text-[0.9375rem] text-[var(--ds-ink-muted)]'>{t('layout.homeRules.actions.actions.empty')}</p>
    );
  } else {
    // Une card déjà masquée ne se met pas en haut, et l'inverse : l'autre liste la garde.
    const other = slot === 'pin' ? rule.hide : rule.pin;
    body = ids.length ? (
      <>
        <p className='px-1 text-[0.875rem] text-[var(--ds-ink-muted)]'>
          {t(slot === 'pin' ? 'layout.homeRules.pickCardsOrdered' : 'layout.homeRules.pickCards', { page: page?.label ?? '' })}
        </p>
        <PickList
          label={t(`layout.homeRules.actions.${slot}.label`)}
          numbered={slot === 'pin'}
          items={ids.map(id => ({
            id,
            name: nameOf(id),
            detail: other.includes(id) ? t(slot === 'pin' ? 'layout.homeRules.hiddenHere' : 'layout.homeRules.pinnedHere') : kindOf(id),
            disabled: other.includes(id),
          }))}
          picked={picked.filter(id => ids.includes(id))}
          onChange={setPicked}
        />
      </>
    ) : (
      <p className='px-1 text-[0.9375rem] text-[var(--ds-ink-muted)]'>{t('layout.homeRules.noCards')}</p>
    );
  }

  return (
    <>
      {body}
      <button onClick={commit} disabled={!picked.length && slot !== 'actions'} className={BUTTON_PRIMARY}>
        {existing ? t('layout.homeRules.ok') : t('layout.homeRules.addConfirm')}
      </button>
      {existing && (
        <button onClick={clear} className={DANGER}>
          {t('layout.homeRules.removeAction')}
        </button>
      )}
    </>
  );
}
