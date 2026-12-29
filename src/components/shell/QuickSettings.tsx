import { useEffect, useRef, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { MoonStar, Settings, Sun, Volume2, type LucideIcon } from 'lucide-react';
import { PillSlider } from '@/components/ds/PillSlider';
import { useTheme } from '@/context/ThemeContext';
import { useBackClose } from '@/hooks/useBackClose';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { DURATION_FAST } from '@/lib/motion-tokens';
import { OPEN_SETTINGS_EVENT } from '@/lib/open-settings';
import { playSound } from '@/lib/sounds';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';

/** Remonté d'autant, en px, le panneau se referme. */
const PUSH = 40;
/** Luminosité la plus basse : en dessous, on ne retrouverait plus le curseur. */
const MIN_BRIGHTNESS = 20;

/** Réglages rapides, sous le coin en haut à droite, comme sur l'Echo Show. Ils valent pour cet appareil. */
export function QuickSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { behaviourSettings, setBehaviourSettings, soundSettings, setSoundSettings } = useTheme();
  const dialogRef = useDialogFocus();
  const startY = useRef<number | null>(null);
  useBackClose(open, onClose);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const volume = soundSettings.enabled ? Math.round(soundSettings.volume * 100) : 0;
  const { brightness, doNotDisturb } = behaviourSettings;

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key='quick-backdrop'
            data-overlay
            className='fixed inset-0 z-[60] bg-black/50'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.1 }}
            onClick={onClose}
          />
          <motion.div
            key='quick'
            ref={dialogRef}
            tabIndex={-1}
            role='dialog'
            aria-modal='true'
            aria-label={t('layout.shell.quickSettings')}
            className='fixed right-6 top-[104px] z-[61] flex gap-4 rounded-[36px] bg-[var(--ds-sheet)] p-6 text-[var(--ds-ink)] shadow-[var(--ds-shadow-sheet)] outline-none sm:right-8'
            initial={{ opacity: 0, y: -24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -24 }}
            transition={{ duration: DURATION_FAST }}
            onPointerDown={e => {
              // Un curseur a son propre glisser vertical.
              startY.current = (e.target as Element).closest('input') ? null : e.clientY;
            }}
            onPointerUp={e => {
              if (startY.current !== null && startY.current - e.clientY > PUSH) onClose();
            }}
          >
            <div className='flex w-28 flex-col justify-between gap-4'>
              <QuickButton
                Icon={MoonStar}
                on={doNotDisturb}
                onClick={() => setBehaviourSettings({ ...behaviourSettings, doNotDisturb: !doNotDisturb })}
              >
                {t('settings.regional_section.dnd')}
              </QuickButton>
              <QuickButton
                Icon={Settings}
                onClick={() => {
                  onClose();
                  window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT));
                }}
              >
                {t('layout.shell.settings')}
              </QuickButton>
            </div>
            <PillSlider
              orientation='vertical'
              className='h-60 w-20'
              icon={Sun}
              label={t('layout.shell.brightness')}
              min={MIN_BRIGHTNESS}
              value={brightness}
              valueText={`${brightness} %`}
              onChange={v => setBehaviourSettings({ ...behaviourSettings, brightness: v })}
            />
            <PillSlider
              orientation='vertical'
              className='h-60 w-20'
              icon={Volume2}
              label={t('layout.shell.volume')}
              value={volume}
              valueText={`${volume} %`}
              onChange={v => setSoundSettings({ enabled: v > 0, volume: v > 0 ? v / 100 : soundSettings.volume })}
              onCommit={v => v > 0 && playSound('notification')}
            />
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function QuickButton({ Icon, on, onClick, children }: { Icon: LucideIcon; on?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type='button' aria-pressed={on} onClick={onClick} className='flex flex-col items-center gap-2 text-sm font-semibold'>
      <span
        className={cn(
          'flex size-16 items-center justify-center rounded-full transition-transform active:scale-95',
          on ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]' : 'bg-[var(--ds-sheet-section)]'
        )}
      >
        <Icon size={26} aria-hidden='true' />
      </span>
      {children}
    </button>
  );
}

/** Le voile qui baisse l'écran : une page web ne commande pas le rétroéclairage. */
export function BrightnessVeil() {
  const { brightness } = useTheme().behaviourSettings;
  if (brightness >= 100) return null;
  return (
    <div
      aria-hidden='true'
      className='pointer-events-none fixed inset-0 z-[9999] bg-black'
      style={{ opacity: ((100 - brightness) / 100) * 0.9 }}
    />
  );
}
