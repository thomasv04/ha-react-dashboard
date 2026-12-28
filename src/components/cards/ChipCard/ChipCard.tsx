import { useRef } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  AlarmSmoke,
  AppWindow,
  Battery,
  Blinds,
  CircleDot,
  DoorClosed,
  DoorOpen,
  Droplets,
  Fan,
  Flame,
  Footprints,
  Lightbulb,
  Lock,
  LockOpen,
  Plug,
  Power,
  Speaker,
  Sun,
  Thermometer,
  User,
  Video,
  Wind,
  Zap,
} from 'lucide-react';
import { useHass } from '@hakit/core';
import { useSafeEntity } from '@/hooks/useSafeEntity';
import { useWidgetConfig } from '@/context/WidgetConfigContext';
import { useWidgetId } from '@/components/layout/DashboardGrid';
import { useMoreInfoOptional } from '@/context/MoreInfoContext';
import { useChipLightTap } from '@/context/ChipTapContext';
import { modalTypeFor } from '@/components/modals/more-info-registry';
import { useCardActions } from '@/hooks/useCardActions';
import { useLongPress } from '@/hooks/useLongPress';
import { useStateLabel } from '@/hooks/useStateLabel';
import { callHAService, friendlyName, isActiveState, toggleService } from '@/lib/ha-service';
import { useI18n } from '@/i18n';
import { lightColor } from '@/lib/floorplan';
import { resolveIcon, isCustomIcon, getCustomIconUrl, useIconCatalog } from '@/lib/lucide-icon-map';
import { cn } from '@/lib/utils';
import type { ChipCardConfig } from '@/types/widget-configs';

// Importées nommément : passer par des noms résolus à l'exécution ferait
// télécharger tout le catalogue lucide pour une dizaine d'icônes.
const DEVICE_CLASS_ICONS: Record<string, LucideIcon> = {
  temperature: Thermometer,
  humidity: Droplets,
  moisture: Droplets,
  illuminance: Sun,
  power: Zap,
  energy: Zap,
  battery: Battery,
  carbon_dioxide: Wind,
  motion: Footprints,
  occupancy: Footprints,
  presence: Footprints,
  window: AppWindow,
  smoke: AlarmSmoke,
  heat: Flame,
  plug: Plug,
  outlet: Plug,
};

const DOMAIN_ICONS: Record<string, LucideIcon> = {
  light: Lightbulb,
  switch: Power,
  input_boolean: Power,
  fan: Fan,
  cover: Blinds,
  climate: Thermometer,
  media_player: Speaker,
  camera: Video,
  person: User,
  device_tracker: User,
};

/** Portes et ouvrants : l'icône montre l'état. */
const OPENINGS = new Set(['door', 'garage_door', 'opening']);

function defaultIcon(domain: string, deviceClass: string | undefined, state: string | undefined): LucideIcon {
  if (deviceClass && OPENINGS.has(deviceClass)) return state === 'on' ? DoorOpen : DoorClosed;
  if (domain === 'lock') return state === 'unlocked' ? LockOpen : Lock;
  return (deviceClass && DEVICE_CLASS_ICONS[deviceClass]) || DOMAIN_ICONS[domain] || CircleDot;
}

/** Ce qu'un tap bascule. Le reste — capteurs surtout — ouvre sa fiche. */
const TOGGLE_DOMAINS = new Set(['light', 'switch', 'fan', 'input_boolean', 'cover', 'lock']);

/**
 * L'état d'une entité, en une pastille.
 *
 * Tout se déduit de l'entité : icône selon la `device_class`, libellé tel que
 * HA l'écrit (« Détecté », « Ouverte », « 21,5 °C »), couleur réelle d'une
 * lampe allumée. Sur une page plan, on la pose sur la pièce concernée.
 */
export function ChipCard() {
  useIconCatalog();
  const { t } = useI18n();
  const { getWidgetConfig } = useWidgetConfig();
  const widgetId = useWidgetId();
  const config = getWidgetConfig<ChipCardConfig>(widgetId || 'chip');
  const entityId = config?.entityId ?? '';

  const entity = useSafeEntity(entityId);
  const helpers = useHass(s => s.helpers);
  const formatter = useHass(s => s.formatter);
  const runAction = useCardActions();
  const moreInfo = useMoreInfoOptional();
  const lightTap = useChipLightTap();
  const ref = useRef<HTMLButtonElement>(null);
  const held = useRef(false);

  const domain = entityId.split('.')[0];
  const state = entity?.state;
  const deviceClass = entity?.attributes.device_class as string | undefined;
  const haLabel = useStateLabel(entityId, state, deviceClass);

  const openMoreInfo = () => {
    // L'identifiant de la tuile : la fiche y lit le nom choisi, raccourci sur la pastille.
    if (entityId) moreInfo?.openMoreInfo(widgetId || entityId, modalTypeFor(entityId), entityId, ref.current?.getBoundingClientRect());
  };

  const { handlers: longPress, moved } = useLongPress(() => {
    held.current = true;
    const hold = config?.holdAction;
    // `more-info` n'est pas joué par `runAction` : la fiche s'anime depuis le
    // cadre de la pastille, que lui seul ne connaît pas.
    if (hold?.action !== 'more-info' && runAction(hold, entityId)) return;
    openMoreInfo();
  });

  const handleClick = (e: React.MouseEvent) => {
    // La pastille garde ses gestes : sans ça, la case qui l'entoure jouerait
    // aussi les siens, et un appui long ouvrirait deux fiches.
    e.stopPropagation();
    // L'appui long et le glissement finissent tous deux par un `click`.
    if (held.current || moved.current) return;
    const tap = config?.tapAction;
    if (tap?.action === 'more-info') return openMoreInfo();
    if (runAction(tap, entityId)) return;
    // Sur le plan 3D, la lampe ouvre son popover plutôt que de basculer.
    if (domain === 'light' && lightTap && ref.current) return lightTap(entityId, ref.current.getBoundingClientRect());
    if (state && TOGGLE_DOMAINS.has(domain)) {
      const [serviceDomain, service] = toggleService(domain, isActiveState(state));
      callHAService(helpers, serviceDomain, service, { entity_id: entityId });
    } else {
      openMoreInfo();
    }
  };

  const unit = entity?.attributes.unit_of_measurement as string | undefined;
  let label = haLabel;
  if (!label && entity) {
    try {
      // Nombres et unités : @hakit applique la précision d'affichage réglée dans HA.
      // `''` tant que sa configuration n'est pas chargée.
      label = formatter?.stateValue({ entity_id: entityId, ...entity } as never) || undefined;
    } catch {
      // Repli juste en dessous.
    }
  }
  label ??= state === undefined ? t('common.entityNotFound') : unit ? `${state} ${unit}` : state;

  const unavailable = !entity || state === 'unavailable' || state === 'unknown';
  // Un capteur n'est ni « allumé » ni « éteint » : sa valeur n'a pas à se colorer.
  const active = !unavailable && domain !== 'sensor' && isActiveState(state);
  const lamp = domain === 'light' ? lightColor(state, entity?.attributes) : null;
  // Allumée, une lampe garde sa vraie couleur sur l'icône.
  const iconColor = lamp && active ? `rgb(${lamp.join(',')})` : undefined;

  const customIconUrl = config?.icon && isCustomIcon(config.icon) ? getCustomIconUrl(config.icon) : undefined;
  const Icon = customIconUrl ? null : (resolveIcon(config?.icon) ?? defaultIcon(domain, deviceClass, state));

  const title = entity
    ? `${config?.name || friendlyName(entity) || entityId} : ${label}`
    : [config?.name || entityId, label, t('common.missingEntityHint')].filter(Boolean).join(' : ');

  return (
    // 44 px au moins : la case du widget rogne ce qui dépasse, donc aussi la zone d'appui de la pastille.
    <div className='flex h-full min-h-11 min-w-11 items-center justify-center'>
      <button
        ref={ref}
        type='button'
        title={title}
        aria-label={title}
        onClick={handleClick}
        {...longPress}
        onPointerDown={e => {
          e.stopPropagation();
          held.current = false;
          longPress.onPointerDown(e);
        }}
        className={cn(
          'touch-target flex min-w-0 max-w-full cursor-pointer select-none items-center gap-2 whitespace-nowrap rounded-[var(--ds-radius-pill)] px-3 py-2 transition-colors',
          active ? 'bg-[var(--ds-tile-on)] text-[var(--ds-tile-on-ink)]' : 'bg-[var(--ds-surface-2)] text-[var(--ds-ink)]',
          unavailable && 'opacity-45'
        )}
        // `cqi` : sur un plan, le texte suit la largeur du plan dans des bornes lisibles.
        style={{ fontSize: 'clamp(0.75rem, 0.85cqi, 0.9375rem)' }}
      >
        {customIconUrl ? (
          <img src={customIconUrl} alt='' className='shrink-0 object-contain' style={{ width: '1.15em', height: '1.15em' }} />
        ) : Icon ? (
          // eslint-disable-next-line react-hooks/static-components
          <Icon size='1.15em' aria-hidden='true' className='shrink-0' style={{ color: iconColor }} />
        ) : null}
        {/* Trop étroite, la pastille raccourcit le nom : la valeur ne cède qu'après lui. */}
        {config?.name && (
          <span className={cn('min-w-0 truncate font-medium', active ? 'text-[var(--ds-tile-on-muted)]' : 'text-[var(--ds-ink-muted)]')}>
            {config.name}
          </span>
        )}
        <span
          className={cn(
            'truncate font-semibold tabular-nums',
            // Toute la place sauf l'icône et les deux intervalles.
            config?.name ? 'max-w-[calc(100%-1.15em-1rem)] shrink-0' : 'min-w-0'
          )}
        >
          {label}
        </span>
      </button>
    </div>
  );
}
