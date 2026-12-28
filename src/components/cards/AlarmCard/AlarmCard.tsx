import { useState, useRef, useEffect, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { DURATION_FAST, DURATION_NORMAL, EASE_OUT } from '@/lib/motion-tokens';
import { ShieldCheck, ShieldAlert, ShieldOff, ShieldQuestion, Delete, X, Home, Plane, Moon, LogOut, Check } from 'lucide-react';
import { useHass } from '@hakit/core';
import { callHAService, friendlyName } from '@/lib/ha-service';
import { useSafeEntity, type SafeEntityState } from '@/hooks/useSafeEntity';
import { useWidgetConfig } from '@/context/WidgetConfigContext';
import { useHideTitle } from '@/hooks/useHideTitle';
import { useWidgetId } from '@/components/layout/DashboardGrid';
import type { AlarmCardConfig, ArmMode } from '@/types/widget-types';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { readableState } from '@/i18n/translate-or';
import { useSoundFeedback } from '@/hooks/useSoundFeedback';
import { TEXT_SCALE } from '@/lib/panel-grid';
import { useElementBox } from '@/hooks/useWidgetSize';
import { JUST_NOW, useRelativeTime } from '@/hooks/useRelativeTime';
import { MissingEntity } from '@/components/ui/MissingEntity';

type AlarmState =
  | 'disarmed'
  | 'armed_home'
  | 'armed_away'
  | 'armed_night'
  | 'armed_vacation'
  | 'armed_custom_bypass'
  | 'pending'
  | 'arming'
  | 'triggered'
  | string;

/**
 * Quatre tons, pas une couleur par mode : désarmée (neutre), armée (la tuile
 * passe en `tile-on`), en cours d'armement, déclenchée (`alert`). Le mode
 * précis se lit dans le libellé.
 */
type AlarmTone = 'idle' | 'armed' | 'pending' | 'alert';

export interface AlarmVisual {
  label: string;
  Icon: typeof ShieldCheck;
  tone: AlarmTone;
}

export function getVisual(state: AlarmState, t: (k: string) => string): AlarmVisual {
  switch (state) {
    case 'disarmed':
      return { label: t('widgets.alarm.disarmed'), Icon: ShieldOff, tone: 'idle' };
    case 'armed_home':
    case 'armed_away':
    case 'armed_night':
    case 'armed_vacation':
      return { label: t(`widgets.alarm.${state}`), Icon: ShieldCheck, tone: 'armed' };
    case 'triggered':
      return { label: t('widgets.alarm.triggered'), Icon: ShieldAlert, tone: 'alert' };
    case 'arming':
    case 'pending':
      return { label: t('widgets.alarm.arming'), Icon: ShieldQuestion, tone: 'pending' };
    default:
      return { label: readableState(state, t), Icon: ShieldCheck, tone: 'idle' };
  }
}

// ── Per-mode metadata ─────────────────────────────────────────────────────────
interface ModeConfig {
  mode: ArmMode;
  /** État de l'entité une fois ce mode pris. */
  state: AlarmState;
  service: string;
  labelKey: string;
  Icon: typeof Home;
}

export const MODE_CONFIGS: ModeConfig[] = [
  { mode: 'disarm', state: 'disarmed', service: 'alarm_disarm', labelKey: 'widgets.alarm.disarm', Icon: ShieldOff },
  { mode: 'home', state: 'armed_home', service: 'alarm_arm_home', labelKey: 'widgets.alarm.modeHome', Icon: Home },
  { mode: 'away', state: 'armed_away', service: 'alarm_arm_away', labelKey: 'widgets.alarm.modeAway', Icon: LogOut },
  { mode: 'night', state: 'armed_night', service: 'alarm_arm_night', labelKey: 'widgets.alarm.modeNight', Icon: Moon },
  { mode: 'vacation', state: 'armed_vacation', service: 'alarm_arm_vacation', labelKey: 'widgets.alarm.modeVacation', Icon: Plane },
];

const DEFAULT_MODES: ArmMode[] = ['disarm', 'home', 'away', 'night'];

/** Bits des `supported_features` d'une alarme (`AlarmControlPanelEntityFeature` de HA). */
const ARM_FEATURES: [ArmMode, number][] = [
  ['home', 1],
  ['away', 2],
  ['night', 4],
  ['vacation', 32],
];

/** Les modes que sait prendre une alarme, d'après ses `supported_features` — ceux par défaut, sans elles. */
export const alarmModes = (features: unknown): ArmMode[] =>
  typeof features === 'number' ? ['disarm', ...ARM_FEATURES.flatMap(([mode, bit]) => (features & bit ? [mode] : []))] : DEFAULT_MODES;

/** Pastille du bouclier, selon le ton : sur une tuile armée elle passe en blanc. */
export const PEBBLE: Record<AlarmTone, string> = {
  idle: 'bg-[var(--ds-surface-3)] text-[var(--ds-ink-muted)]',
  armed: 'bg-white text-[var(--ds-tile-on)]',
  pending: 'bg-[var(--ds-surface-3)] text-[var(--ds-heat-ink)]',
  alert: 'bg-[var(--ds-alert-fill)] text-white',
};

// ── Keypad Modal ──────────────────────────────────────────────────────────────
interface AlarmKeypadModalProps {
  open: boolean;
  pendingMode: ArmMode | null;
  onClose: () => void;
  entityId: string;
  name: string;
  requireCode: boolean;
  visual: AlarmVisual;
  activeModes: ArmMode[];
  t: (key: string) => string;
  /** Au-dessus des modes : ce qu'il faut savoir avant d'armer — une fenêtre restée ouverte. */
  notice?: ReactNode;
}

function AlarmKeypadModal({
  open,
  pendingMode,
  onClose,
  entityId,
  name,
  requireCode,
  visual,
  activeModes,
  t,
  notice,
}: AlarmKeypadModalProps) {
  const helpers = useHass(s => s.helpers);
  const playFeedback = useSoundFeedback();
  const [code, setCode] = useAlarmCode();
  const [selected, setSelected] = useState<ArmMode>(pendingMode ?? 'disarm');

  // Sync selected when pendingMode changes
  useEffect(() => {
    if (pendingMode) setSelected(pendingMode);
  }, [pendingMode]);

  // La fenêtre reste montée une fois fermée : sans ça, le code saisi attendait la personne suivante.
  useEffect(() => {
    if (!open) setCode('');
  }, [open, setCode]);

  const visibleModes = MODE_CONFIGS.filter(m => activeModes.includes(m.mode));
  const selectedCfg = MODE_CONFIGS.find(m => m.mode === selected) ?? MODE_CONFIGS[0];

  function callAlarm() {
    callHAService(helpers, 'alarm_control_panel', selectedCfg.service, { entity_id: entityId }, requireCode && code ? { code } : undefined);
    playFeedback(selected === 'disarm' ? 'disarm' : 'arm');
    onClose();
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            data-overlay
            className='fixed inset-0 z-[100] bg-black/50'
          />
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.96, transition: { duration: DURATION_FAST } }}
            transition={{ duration: DURATION_NORMAL, ease: EASE_OUT }}
            className='fixed inset-0 z-[101] flex items-end sm:items-center justify-center p-3 pointer-events-none'
          >
            <div
              role='dialog'
              aria-modal='true'
              aria-label={name}
              className='pointer-events-auto flex max-h-full w-full max-w-sm flex-col gap-4 overflow-y-auto *:shrink-0 overscroll-contain couche:grid couche:max-w-2xl couche:grid-cols-2 couche:content-start couche:gap-3 couche:p-4 rounded-[var(--ds-radius-2xl)] bg-[var(--ds-sheet)] p-6 text-[var(--ds-ink)] shadow-[var(--ds-shadow-sheet)]'
            >
              <header className='flex items-center gap-3'>
                <span
                  className={cn('flex size-12 shrink-0 items-center justify-center rounded-full max-[15rem]:hidden', PEBBLE[visual.tone])}
                >
                  <visual.Icon size={22} />
                </span>
                <div className='min-w-0 flex-1'>
                  <div className='truncate text-lg font-semibold'>{name}</div>
                  <div className='text-sm text-[var(--ds-ink-muted)]'>{visual.label}</div>
                </div>
                <button
                  onClick={onClose}
                  aria-label={t('common.close')}
                  className='flex size-11 items-center justify-center rounded-full bg-[var(--ds-surface-3)]'
                >
                  <X size={18} />
                </button>
              </header>

              {notice}

              {/* ── Mode selector ── */}
              <div>
                <div className='mb-2 text-sm text-[var(--ds-ink-muted)]'>{t('widgets.alarm.selectMode')}</div>
                <div
                  className='grid gap-2'
                  style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(max(4.5rem, (100% - 1rem) / 3), 1fr))' }}
                >
                  {visibleModes.map(m => (
                    <button
                      key={m.mode}
                      onClick={() => setSelected(m.mode)}
                      aria-pressed={selected === m.mode}
                      className={cn(
                        'flex min-h-16 flex-col items-center justify-center gap-1 couche:min-h-12 couche:gap-0 rounded-[var(--ds-radius-lg)] text-sm font-semibold transition-colors',
                        selected === m.mode
                          ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]'
                          : 'bg-[var(--ds-surface-2)] text-[var(--ds-ink)]'
                      )}
                    >
                      <m.Icon size={18} />
                      {t(m.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              {/* ── Code display ── */}
              {requireCode && (
                <div className='flex h-14 items-center justify-between rounded-[var(--ds-radius-pill)] bg-[var(--ds-surface-2)] px-4 couche:h-12'>
                  <span className='flex min-h-[28px] items-center font-mono text-xl tracking-[0.45em]'>
                    {code ? (
                      '•'.repeat(code.length)
                    ) : (
                      <span className='font-sans text-sm tracking-normal text-[var(--ds-ink-muted)]'>
                        {t('widgets.alarm.pinPlaceholder')}
                      </span>
                    )}
                  </span>
                  {code && (
                    <button
                      onClick={() => setCode(c => c.slice(0, -1))}
                      aria-label={t('widgets.alarm.backspace')}
                      className='touch-target flex size-10 items-center justify-center rounded-full'
                    >
                      <Delete size={18} />
                    </button>
                  )}
                </div>
              )}

              {/* ── Numpad ── */}
              {requireCode && (
                // Téléphone couché : le clavier à côté des modes, tout tient sans défiler.
                <div className='grid grid-cols-3 gap-2 couche:col-start-2 couche:row-span-4 couche:row-start-1'>
                  <Numpad
                    t={t}
                    onCode={setCode}
                    keyClass='flex h-14 items-center justify-center rounded-[var(--ds-radius-md)] bg-[var(--ds-surface-2)] text-xl font-semibold active:scale-95 transition-transform'
                  />
                </div>
              )}

              {/* ── Confirm button ── */}
              <button
                onClick={callAlarm}
                className='flex h-14 items-center justify-center gap-2 couche:h-12 rounded-[var(--ds-radius-pill)] bg-[var(--ds-tile-on)] text-base font-bold text-[var(--ds-tile-on-ink)]'
              >
                <selectedCfg.Icon size={18} />
                {t(selectedCfg.labelKey)}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body
  );
}

/** Longueur maximale d'un code d'alarme. */
const MAX_CODE = 8;

/** Sans touche pendant ce délai, un code commencé s'efface. */
const CODE_IDLE_MS = 30_000;

/** Le code en cours de saisie. Abandonné sur un pavé toujours affiché, il attendrait la personne suivante. */
export function useAlarmCode() {
  const [code, setCode] = useState('');
  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(() => setCode(''), CODE_IDLE_MS);
    return () => clearTimeout(timer);
  }, [code]);
  return [code, setCode] as const;
}

/**
 * Les touches du code : 1 à 9, puis effacer, 0 et `submit` ; sans `submit`,
 * une case vide, 0 et effacer. Partagé par la fenêtre et la card déclenchée,
 * qui posent la grille autour.
 */
export function Numpad({
  t,
  onCode,
  keyClass,
  submit,
}: {
  t: (key: string) => string;
  onCode: (update: (code: string) => string) => void;
  keyClass: string;
  submit?: ReactNode;
}) {
  const press = (digit: string) => onCode(c => (c.length < MAX_CODE ? c + digit : c));
  const erase = (
    <button onClick={() => onCode(c => c.slice(0, -1))} aria-label={t('widgets.alarm.backspace')} className={keyClass}>
      <Delete size={20} />
    </button>
  );
  return (
    <>
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => (
        <button key={n} onClick={() => press(String(n))} aria-label={String(n)} className={keyClass}>
          {n}
        </button>
      ))}
      {submit ? erase : <div />}
      <button onClick={() => press('0')} aria-label='0' className={keyClass}>
        0
      </button>
      {submit ?? erase}
    </>
  );
}

/**
 * La card d'une alarme déclenchée, comme sur la maquette : « Intrusion », ce
 * qui l'a déclenchée et depuis quand, et le pavé du code posé dans la card —
 * pas de fenêtre à ouvrir quand la sirène hurle. Montée seulement pendant
 * l'alarme : son minuteur et son abonnement au capteur n'existent qu'alors.
 */
function TriggeredAlarm({
  boxRef,
  entityId,
  alarm,
  name,
  Icon,
}: {
  boxRef: RefObject<HTMLDivElement | null>;
  entityId: string;
  alarm: SafeEntityState;
  name: string;
  Icon: typeof ShieldCheck;
}) {
  const { t } = useI18n();
  const helpers = useHass(s => s.helpers);
  const playFeedback = useSoundFeedback();
  const [code, setCode] = useAlarmCode();
  // Alarmo expose les capteurs ouverts (`open_sensors`) ; HA n'a pas d'attribut standard pour ça.
  const openSensors = alarm.attributes.open_sensors;
  const cause = openSensors && typeof openSensors === 'object' ? Object.keys(openSensors)[0] : '';
  const causeEntity = useSafeEntity(cause);
  const since = useRelativeTime(alarm.last_changed);

  const causeName = cause ? (friendlyName(causeEntity) ?? cause) : '';
  const when = since === JUST_NOW ? t('widgets.sensor.justNow') : since ? t('widgets.sensor.updatedAgo', { value: since }) : '';
  const key =
    'flex min-h-0 items-center justify-center rounded-[var(--ds-radius-md)] bg-[var(--ds-surface-3)] text-xl font-semibold active:scale-95 transition-transform';
  return (
    <div
      ref={boxRef}
      className='flex h-full select-none flex-col gap-3 overflow-hidden rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-2)] p-[var(--ds-space-4)] text-[var(--ds-ink)] shadow-[inset_0_0_0_3px_var(--ds-alert)]'
    >
      <div className='flex items-center gap-3'>
        <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-full', PEBBLE.alert)}>
          <Icon size={20} />
        </span>
        <div className='min-w-0'>
          <div className='truncate text-[1.0625rem] font-semibold leading-tight'>{t('widgets.alarm.intrusion')}</div>
          <div className='truncate text-sm text-[var(--ds-alert-text)]'>{[causeName, when].filter(Boolean).join(' · ') || name}</div>
        </div>
      </div>
      <div aria-hidden='true' className='flex justify-center gap-4 py-1'>
        {Array.from({ length: Math.max(4, code.length) }, (_, i) => (
          <span key={i} className={cn('size-3.5 rounded-full', i < code.length ? 'bg-[var(--ds-ink)]' : 'bg-[var(--ds-surface-3)]')} />
        ))}
      </div>
      <div className='grid min-h-0 flex-1 grid-cols-3 grid-rows-4 gap-2'>
        <Numpad
          t={t}
          onCode={setCode}
          keyClass={key}
          submit={
            <button
              onClick={() => {
                callHAService(helpers, 'alarm_control_panel', 'alarm_disarm', { entity_id: entityId }, code ? { code } : undefined);
                playFeedback('disarm');
                setCode('');
              }}
              aria-label={t('widgets.alarm.disarm')}
              className={cn(key, 'bg-[var(--ds-alert-fill)] text-white')}
            >
              <Check size={22} />
            </button>
          }
        />
      </div>
    </div>
  );
}

/**
 * Le choix du mode d'une alarme, hors de sa card — le bouclier du plan : ses
 * modes, son code et son état viennent de l'entité elle-même.
 */
export function AlarmModeModal({
  entityId,
  open,
  onClose,
  notice,
}: {
  entityId: string;
  open: boolean;
  onClose: () => void;
  notice?: ReactNode;
}) {
  const { t } = useI18n();
  const alarm = useSafeEntity(entityId);
  if (!alarm) return null;
  const modes = alarmModes(alarm.attributes.supported_features);
  return (
    <AlarmKeypadModal
      open={open}
      // Désarmée, on vient l'armer ; armée, la désarmer.
      pendingMode={alarm.state === 'disarmed' ? (modes.find(m => m !== 'disarm') ?? 'disarm') : 'disarm'}
      onClose={onClose}
      entityId={entityId}
      name={friendlyName(alarm) ?? entityId}
      requireCode={!!alarm.attributes.code_format}
      visual={getVisual(alarm.state, t)}
      activeModes={modes}
      t={t}
      notice={notice}
    />
  );
}

// ── AlarmCard widget ──────────────────────────────────────────────────────────
export function AlarmCard() {
  const { t } = useI18n();
  const { getWidgetConfig } = useWidgetConfig();
  const hideTitle = useHideTitle();
  const widgetId = useWidgetId();
  const config = getWidgetConfig<AlarmCardConfig>(widgetId || 'alarm');
  const entityId = config?.entityId ?? '';

  const alarm = useSafeEntity(entityId);
  const [modalOpen, setModalOpen] = useState(false);
  const [pendingMode, setPendingMode] = useState<ArmMode | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const [cardW, setCardW] = useState(300);
  const [cardH, setCardH] = useState(300);
  useElementBox(containerRef, (width, height) => {
    setCardW(width / TEXT_SCALE);
    setCardH(height / TEXT_SCALE);
  });

  if (!alarm) return <MissingEntity icon={ShieldQuestion} />;

  const visual = getVisual(alarm.state, t);
  const name = config?.name ?? friendlyName(alarm) ?? t('widgets.alarm.label');
  const requireCode = config?.requireCode !== false;
  const activeModes = config?.armModes ?? DEFAULT_MODES;
  const armed = visual.tone === 'armed';

  // Une rangée de grille (80 px) ne peut pas contenir en-tête + bouclier + modes
  // empilés : sous ~120 px on bascule sur une disposition en ligne.
  const isRow = cardH < 120;
  // Deux rangées (176 px, 170 sur téléphone) : le bouclier rejoint l'en-tête et
  // laisse sa place aux modes. Sans eux, la card ne pouvait plus rien armer.
  const isShort = !isRow && cardH < 200;
  // Une demi-largeur de téléphone (174 px) : les marges cèdent aux boutons.
  const isTight = isShort && cardW < 200;
  const isSmall = cardW < 240 || cardH < 240;
  const showModes = isShort || (cardH >= 200 && cardW >= 180);
  const pebble = Math.round(Math.max(56, Math.min(150, Math.min(cardW, cardH) * 0.38)));

  const visibleModes = MODE_CONFIGS.filter(m => activeModes.includes(m.mode));
  // Libellés des modes seulement si chaque segment garde ~92 px (icône +
  // « Désarmer ») : en deçà ils se tronquaient ; les icônes restent.
  const showModeLabels = (cardW - 50) / Math.max(visibleModes.length, 1) >= 92;
  // Sur une demi-largeur, une seule ligne donnait des segments de 32 px : deux lignes de 44 px, au plus juste.
  const twoLines = isShort && cardH >= 164 && (cardW - 40) / Math.max(visibleModes.length, 1) < 48;

  function openModal(mode: ArmMode) {
    setPendingMode(mode);
    setModalOpen(true);
  }

  // Déclenchée, sur une card assez grande : le pavé dans la card. Plus petite,
  // la fenêtre prend le relais.
  if (visual.tone === 'alert' && requireCode && cardW >= 240 && cardH >= 300) {
    return <TriggeredAlarm boxRef={containerRef} entityId={entityId} alarm={alarm} name={name} Icon={visual.Icon} />;
  }

  return (
    <>
      <div
        ref={containerRef}
        onClick={() => openModal(activeModes[0] ?? 'disarm')}
        className={cn(
          'flex h-full cursor-pointer select-none overflow-hidden rounded-[var(--ds-radius-lg)] transition-colors',
          armed ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]' : 'bg-[var(--ds-surface-2)] text-[var(--ds-ink)]',
          visual.tone === 'alert' && 'shadow-[inset_0_0_0_3px_var(--ds-alert)]',
          isRow
            ? 'items-center gap-3 px-4'
            : isShort
              ? cn(
                  'flex-wrap content-between items-center',
                  twoLines ? 'gap-x-3 gap-y-2 p-2' : isTight ? 'gap-3 p-3' : 'gap-3 p-[var(--ds-space-4)]'
                )
              : 'flex-col gap-3 p-[var(--ds-space-4)]'
        )}
      >
        {/* Bouclier : un toucher ouvre le pavé, comme la card. Premier bouton
            de la card : c'est l'action principale. */}
        <motion.button
          animate={visual.tone === 'alert' || visual.tone === 'pending' ? { scale: [1, 1.06, 1] } : {}}
          transition={
            visual.tone === 'alert' || visual.tone === 'pending' ? { duration: 1.2, repeat: Infinity, ease: 'easeInOut' } : undefined
          }
          onClick={e => {
            e.stopPropagation();
            openModal(activeModes[0] ?? 'disarm');
          }}
          aria-label={visual.label}
          className={cn(
            'flex shrink-0 items-center justify-center rounded-full',
            PEBBLE[visual.tone],
            isRow || isShort ? 'order-first size-11' : 'order-2 mx-auto my-auto'
          )}
          style={isRow || isShort ? undefined : { width: pebble, height: pebble }}
        >
          <visual.Icon size={isRow || isShort ? 20 : Math.round(pebble * 0.42)} />
        </motion.button>

        <div className={cn('min-w-0', isRow || isShort ? 'flex-1' : 'order-1')}>
          {!hideTitle && <div className='truncate text-[1.0625rem] font-semibold leading-tight'>{name}</div>}
          <div
            className={cn(
              'truncate text-sm',
              armed
                ? 'text-[var(--ds-tile-on-muted)]'
                : visual.tone === 'alert'
                  ? 'text-[var(--ds-alert-text)]'
                  : 'text-[var(--ds-ink-muted)]'
            )}
          >
            {visual.label}
          </div>
        </div>

        {/* Modes : une pilule segmentée, le mode en vigueur ressort. Sur une
            rangée, icônes seules, ce qui tient dans la largeur. */}
        {(isRow || showModes) && visibleModes.length > 0 && (
          <div
            className={cn(
              'shrink-0',
              twoLines ? 'grid gap-2' : cn('flex rounded-[var(--ds-radius-pill)] p-1', isTight ? 'gap-1' : 'gap-2'),
              isRow ? 'order-last' : 'order-3',
              isShort && 'w-full',
              !twoLines && (armed ? 'bg-black/20' : 'bg-[var(--ds-surface-1)]')
            )}
            style={twoLines ? { gridTemplateColumns: `repeat(${Math.ceil(visibleModes.length / 2)}, minmax(0, 1fr))` } : undefined}
          >
            {visibleModes.slice(0, isRow ? (cardW < 300 ? 2 : 4) : undefined).map(m => {
              const current = m.state === alarm.state;
              return (
                <button
                  key={m.mode}
                  onClick={e => {
                    e.stopPropagation();
                    openModal(m.mode);
                  }}
                  title={t(m.labelKey)}
                  aria-label={isRow || !showModeLabels ? t(m.labelKey) : undefined}
                  aria-pressed={current}
                  className={cn(
                    'flex min-w-0 items-center justify-center gap-2 rounded-[var(--ds-radius-pill)] font-semibold transition-colors',
                    isRow ? 'size-11' : cn('h-11 flex-1', isSmall ? 'text-xs' : 'text-sm'),
                    current
                      ? armed
                        ? 'bg-white text-[var(--ds-tile-on)]'
                        : 'bg-[var(--ds-surface-3)] text-[var(--ds-ink)]'
                      : armed
                        ? cn('text-[var(--ds-tile-on-muted)]', twoLines && 'bg-black/20')
                        : cn('text-[var(--ds-ink-muted)]', twoLines && 'bg-[var(--ds-surface-1)]')
                  )}
                >
                  <m.Icon size={16} className='shrink-0' />
                  {!isRow && showModeLabels && <span className='truncate'>{t(m.labelKey)}</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <AlarmKeypadModal
        open={modalOpen}
        pendingMode={pendingMode}
        onClose={() => {
          setModalOpen(false);
          setPendingMode(null);
        }}
        entityId={entityId}
        name={name}
        requireCode={requireCode}
        visual={visual}
        activeModes={activeModes}
        t={t}
      />
    </>
  );
}
