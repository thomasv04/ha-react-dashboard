import { useEffect, useState } from 'react';
import { LockOpen, X } from 'lucide-react';
import { useHass } from '@hakit/core';
import { CameraFeed } from '@/components/ui/CameraFeed/components/CameraFeed';
import { useTheme } from '@/context/ThemeContext';
import { useHaUrl } from '@/hooks/useHaUrl';
import { useFormats } from '@/hooks/useFormats';
import { callHAService, friendlyName } from '@/lib/ha-service';
import { frigateLabel, frigateMedia, frigateWho, type FrigateEvent } from '@/lib/frigate';
import { playSound } from '@/lib/sounds';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';

/** Les derniers passages montrés sous les boutons. */
const PASSAGES = 3;
/** Un coup de sonnerie toutes les 2,5 s, pendant 45 s au plus : un appel manqué finit par se taire. */
const RING_EVERY_MS = 2500;
const RING_FOR_MS = 45_000;

/**
 * Sonne (ou vibre) en boucle tant que `on` : le réglage de l'appareil décide. La vibration n'existe
 * que sur Android ; un navigateur ne joue pas de son tant que personne n'a touché la page.
 */
function useRinging(on: boolean, mode: 'ring' | 'vibrate' | 'silent') {
  useEffect(() => {
    if (!on || mode === 'silent') return;
    const beat = () => {
      if (mode === 'ring') playSound('chime');
      navigator.vibrate?.([400, 200, 400]);
    };
    beat();
    const timer = setInterval(beat, RING_EVERY_MS);
    const stop = setTimeout(() => clearInterval(timer), RING_FOR_MS);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
      navigator.vibrate?.(0);
    };
  }, [on, mode]);
}

/**
 * L'écran d'appel de la sonnette (maquette « Sonnette — écran d'appel »),
 * ouvert par `#doorbell=<caméra>` — le lien de la notification de l'app
 * compagnon quand on sonne. Le direct en grand, « Ignorer », « Ouvrir » la
 * serrure choisie dans les Paramètres (après confirmation), et les derniers
 * passages devant la caméra.
 */
export function PhoneDoorbell({
  entityId,
  events,
  alert = false,
  onClose,
  onOpenEvent,
}: {
  entityId: string;
  /** Ouvert par l'événement `ha_dashboard_doorbell` : l'écran sonne lui-même, jusqu'à une réponse. */
  alert?: boolean;
  /** Les événements Frigate de cette caméra, du plus récent au plus ancien. */
  events: FrigateEvent[];
  onClose: () => void;
  onOpenEvent: (eventId: string) => void;
}) {
  const { t } = useI18n();
  const { formatTime } = useFormats();
  const resolve = useHaUrl();
  const { behaviourSettings } = useTheme();
  const helpers = useHass(s => s.helpers);
  const name = useHass(s => friendlyName(s.entities[entityId]) ?? entityId);
  const lock = behaviourSettings.phoneDoorLock;
  const lockState = useHass(s => (lock ? s.entities[lock]?.state : undefined));
  const lockName = useHass(s => (lock ? (friendlyName(s.entities[lock]) ?? lock) : ''));
  // L'heure du coup de sonnette : celle où l'écran s'ouvre, depuis le lien de la notification.
  const [rangAt] = useState(() => new Date());
  const [confirming, setConfirming] = useState(false);
  // Un appui sur l'écran répond à l'appel : la sonnerie s'arrête. Ignorer et fermer démontent l'écran.
  const [answered, setAnswered] = useState(false);
  useRinging(alert && !answered, behaviourSettings.doorbellAlert);
  const passages = events.filter(e => e.label === 'person').slice(0, PASSAGES);

  const unlock = () => {
    callHAService(helpers, 'lock', 'unlock', { entity_id: lock });
    setConfirming(false);
  };

  return (
    <div
      data-testid='phone-doorbell'
      onPointerDown={() => setAnswered(true)}
      className='fixed inset-0 z-40 overflow-y-auto bg-[var(--ds-ground)] text-[var(--ds-ink)]'
    >
      <div className='relative h-[62dvh] min-h-[300px] landscape:h-[50dvh] landscape:min-h-0 bg-[var(--ds-surface-3)]'>
        <CameraFeed entityId={entityId} className='absolute inset-0 size-full' />
        <span
          aria-hidden='true'
          className='pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(7,9,12,0.45),transparent_25%,transparent_55%,var(--ds-ground))]'
        />
        <span className='absolute left-4 top-[calc(env(safe-area-inset-top)+20px)] flex h-7 items-center gap-2 rounded-full bg-[rgba(7,9,12,0.66)] px-3 text-[0.8125rem] font-semibold text-white'>
          <span aria-hidden='true' className='size-2 rounded-full bg-[#ff7b93]' />
          {t('layout.phone.cameras.live')}
        </span>
        <button
          onClick={onClose}
          aria-label={t('common.close')}
          title={t('common.close')}
          className='absolute right-4 top-[calc(env(safe-area-inset-top)+12px)] flex size-11 items-center justify-center rounded-full bg-[rgba(7,9,12,0.55)] text-white'
        >
          <X size={20} aria-hidden='true' />
        </button>
        <div className='absolute inset-x-5 bottom-6'>
          <p className='text-sm font-semibold text-[var(--ds-accent-text)]'>{name}</p>
          <h1 className='mt-1 text-[1.875rem] font-bold leading-tight'>{t('layout.phone.doorbell.title')}</h1>
          <p className='mt-1 text-[0.9375rem] text-[var(--ds-ink-muted)]'>{formatTime(rangAt)}</p>
        </div>
      </div>

      <div className='flex flex-col gap-6 px-6 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-6'>
        {confirming ? (
          <div
            role='alertdialog'
            aria-label={t('layout.phone.doorbell.confirm', { name: lockName })}
            className='flex flex-col items-center gap-4'
          >
            <p className='text-center text-lg font-bold'>{t('layout.phone.doorbell.confirm', { name: lockName })}</p>
            <div className='flex w-full gap-3'>
              <button
                onClick={() => setConfirming(false)}
                className='h-12 flex-1 rounded-full bg-[var(--ds-surface-2)] text-[0.9375rem] font-semibold'
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={unlock}
                className='h-12 flex-1 rounded-full bg-[var(--ds-good)] text-[0.9375rem] font-bold text-[var(--ds-good-ink)]'
              >
                {t('layout.phone.doorbell.unlock')}
              </button>
            </div>
          </div>
        ) : (
          <div className='flex flex-col gap-4'>
            <div className='flex justify-around'>
              <CallButton label={t('layout.phone.doorbell.ignore')} className='bg-[var(--ds-alert-fill)] text-white' onClick={onClose}>
                <X size={30} aria-hidden='true' />
              </CallButton>
              {lockState === 'locked' && (
                <CallButton
                  label={t('layout.phone.doorbell.open')}
                  className='bg-[var(--ds-good)] text-[var(--ds-good-ink)]'
                  onClick={() => setConfirming(true)}
                >
                  <LockOpen size={30} aria-hidden='true' />
                </CallButton>
              )}
            </div>
            {lock && lockState && (
              <p className='text-center text-[0.8125rem] text-[var(--ds-ink-muted)]'>
                {lockState === 'locked'
                  ? t('layout.phone.doorbell.openHint', { name: lockName })
                  : t('layout.phone.doorbell.lockState', { name: lockName, state: t(`layout.phone.doorbell.lockStates.${lockState}`) })}
              </p>
            )}
          </div>
        )}

        {passages.length > 0 && (
          <section>
            <h2 className='mb-2 text-[0.8125rem] font-semibold uppercase tracking-wide text-[var(--ds-ink-muted)]'>
              {t('layout.phone.doorbell.passages')}
            </h2>
            <div className='flex gap-2'>
              {passages.map(e => {
                const label = `${frigateWho(e) ?? frigateLabel(t, e.label)} · ${formatTime(new Date(e.start_time * 1000))}`;
                return (
                  <button key={e.id} onClick={() => onOpenEvent(e.id)} className='flex min-w-0 flex-1 flex-col gap-2 text-left'>
                    <img
                      src={resolve(frigateMedia(e.id, 'thumbnail.jpg'))}
                      alt=''
                      className='h-[62px] w-full rounded-[12px] bg-[var(--ds-surface-2)] object-cover'
                    />
                    <span className='truncate text-xs text-[var(--ds-ink-muted)]'>{label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function CallButton({
  label,
  className,
  onClick,
  children,
}: {
  label: string;
  className: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button onClick={onClick} className='flex flex-col items-center gap-2 text-sm font-semibold'>
      <span className={cn('flex size-[72px] items-center justify-center rounded-full transition-transform active:scale-95', className)}>
        {children}
      </span>
      {label}
    </button>
  );
}
