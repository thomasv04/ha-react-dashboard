import { useCallback, useState } from 'react';
import { useUser } from '@hakit/core';
import { Grip, X } from 'lucide-react';
import { useNow } from '@/hooks/useNow';
import { useWeatherNow } from '@/hooks/useWeatherNow';
import { useFormats } from '@/hooks/useFormats';
import { useI18n } from '@/i18n';
import { useTheme } from '@/context/ThemeContext';
import { useWallPanel } from '@/context/WallPanelContext';
import { usePanel, type PanelId } from '@/context/PanelContext';
import { gesturesOf } from '@/types/wallpanel';
import { useEditMode } from '@/context/DashboardLayoutContext';
import { cn } from '@/lib/utils';
import { pullDown } from '@/lib/pull-down';
import { NotificationCenter } from './NotificationCenter';
import { QuickSettings } from './QuickSettings';

/** Glissé vers le bas, en px, qui vaut un appui sur la poignée. */
const PULL = 24;

/**
 * La poignée en haut au centre, comme sur l'Echo Show : un appui, ou un glissé
 * vers le bas, ouvre le menu rapide — la modale que la veille ouvre déjà d'un
 * balayage vers le haut. Sans menu rapide choisi, pas de poignée.
 */
function QuickHandle() {
  const { t } = useI18n();
  const { config } = useWallPanel();
  const { openPanel } = usePanel();
  const quickPanelId = gesturesOf(config).quickPanelId;
  if (!quickPanelId) return null;
  const open = () => openPanel(quickPanelId as PanelId);
  return (
    <button
      onClick={open}
      onPointerDown={e => pullDown(e, PULL, open)}
      title={t('layout.wallPanel.gestures.quickMenu')}
      aria-label={t('layout.wallPanel.gestures.quickMenu')}
      className='pointer-events-auto absolute left-1/2 top-1 flex h-9 w-36 -translate-x-1/2 touch-none items-start justify-center pt-2'
    >
      <span aria-hidden='true' className='h-1.5 w-24 rounded-full bg-[var(--ds-accent)] opacity-80' />
    </button>
  );
}

/** Le bouton des apps, en haut à gauche — sur l'accueil comme sur la veille. */
export function LauncherButton({
  open = false,
  onClick,
  className,
  tour,
}: {
  open?: boolean;
  onClick: (e: React.MouseEvent) => void;
  className?: string;
  /** Repère de la visite guidée (`data-tour`). */
  tour?: string;
}) {
  const { t } = useI18n();
  const label = open ? t('layout.shell.closeLauncher') : t('layout.shell.openLauncher');
  return (
    <button
      onClick={onClick}
      data-tour={tour}
      data-focus-return
      title={label}
      aria-label={label}
      className={cn(
        'pointer-events-auto flex size-[60px] items-center justify-center rounded-[var(--ds-radius-md)] bg-[var(--ds-accent)] text-[var(--ds-accent-ink)] active:scale-95 transition-transform',
        className
      )}
    >
      {open ? <X size={28} /> : <Grip size={28} />}
    </button>
  );
}

/** L'initiale de l'utilisateur connecté, si l'appareil l'affiche (Paramètres → Disposition). */
export function UserBadge({ className }: { className?: string }) {
  const user = useUser();
  const { behaviourSettings } = useTheme();
  if (!behaviourSettings.showUser || !user?.name) return null;
  return (
    <span
      role='img'
      aria-label={user.name}
      className={cn('flex size-14 items-center justify-center rounded-full bg-[var(--ds-surface-3)] text-[1.375rem] font-bold', className)}
    >
      {user.name.charAt(0).toUpperCase()}
    </span>
  );
}

/**
 * Barre du haut : lanceur d'apps à gauche, météo, heure et utilisateur à droite.
 * Lisible de loin — c'est ce qu'on regarde en passant devant la tablette.
 */
export function TopBar({ launcherOpen, onToggleLauncher }: { launcherOpen: boolean; onToggleLauncher: () => void }) {
  const { t } = useI18n();
  const { formatTime } = useFormats();
  const now = useNow();
  const { isEditMode } = useEditMode();
  const { temperature, Icon: WeatherIcon } = useWeatherNow();
  // En modification, la barre d'outils passe par-dessus : sous 1280 px, l'heure lui laisse la place ;
  // sous 1440 px, la météo.
  const behindEditBar = isEditMode && 'max-xl:hidden';

  const [quick, setQuick] = useState(false);
  const closeQuick = useCallback(() => setQuick(false), []);

  return (
    <>
      {/* Au-dessus du voile du lanceur : le bouton devient son X, comme sur l'Echo Show. */}
      <header
        className={`fixed inset-x-0 top-0 ${launcherOpen ? 'z-[62]' : 'z-40'} flex items-center justify-between px-6 sm:px-8 pt-6 pointer-events-none`}
      >
        <QuickHandle />
        <LauncherButton open={launcherOpen} onClick={onToggleLauncher} tour='settings' />

        <div className='flex items-center gap-6 text-[var(--ds-ink)]'>
          <div className={cn(isEditMode && 'max-md:hidden')}>
            <NotificationCenter />
          </div>
          {/* Le coin : un appui, ou un glissé vers le bas, ouvre les réglages rapides. */}
          <button
            type='button'
            onClick={() => setQuick(true)}
            onPointerDown={e => pullDown(e, PULL, () => setQuick(true))}
            title={t('layout.shell.quickSettings')}
            className={cn('pointer-events-auto flex min-h-14 touch-none items-center gap-6', behindEditBar)}
          >
            {temperature != null && (
              <span className={cn('flex items-center gap-2 text-[2.75rem] leading-none font-medium', isEditMode && 'max-[1440px]:hidden')}>
                <WeatherIcon size={34} aria-hidden='true' />
                {Math.round(temperature)}°
              </span>
            )}
            <time className='text-[3.5rem] leading-none font-semibold tracking-[-1px] tabular-nums'>{formatTime(now)}</time>
            <span className='sr-only'>{t('layout.shell.quickSettings')}</span>
          </button>
          <UserBadge />
        </div>
      </header>
      <QuickSettings open={quick} onClose={closeQuick} />
    </>
  );
}
