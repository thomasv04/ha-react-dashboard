import { useRef, useState, type ReactNode } from 'react';
import { Sun, House, Zap, BatteryCharging } from 'lucide-react';
import { useSafeEntity } from '@/hooks/useSafeEntity';
import { useWidgetConfig } from '@/context/WidgetConfigContext';
import { useHideTitle } from '@/hooks/useHideTitle';
import { useWidgetId } from '@/components/layout/DashboardGrid';
import { useElementBox, useWidgetSize } from '@/hooks/useWidgetSize';
import { useI18n } from '@/i18n';
import { isMissingState, readableState } from '@/i18n/translate-or';
import { useFormats } from '@/hooks/useFormats';
import { formatPower } from './format-power';
import { cn, clamp } from '@/lib/utils';
import { TEXT_SCALE } from '@/lib/panel-grid';
import { iconTint } from '@/lib/accent';
import type { EnergyFlowCardConfig } from '@/types/widget-configs';
import { normalizePackState } from '@/lib/battery-state';

// ── Géométrie du schéma ───────────────────────────────────────────────────────
// Repère en unités SVG : le viewBox grandit avec la card, mais ne réduit jamais
// le dessin — dans moins de place il se resserre, et ses textes gardent leur taille.

const NODE = { w: 96, h: 44 };
const FULL = { w: 300, h: 190 };

type NodeKey = 'solar' | 'home' | 'battery' | 'grid';
type Box = { w: number; h: number };

const isLeft = (key: NodeKey) => key === 'solar' || key === 'battery';

/** Coin de chaque nœud : solaire ↖, maison ↗, batterie ↙, réseau ↘ */
function corner(key: NodeKey, vb: Box) {
  const x = clamp((vb.w - 288) / 2, 0, 6);
  const y = clamp((vb.h - 174) / 2, 0, 8);
  return { x: isLeft(key) ? x : vb.w - NODE.w - x, y: key === 'solar' || key === 'home' ? y : vb.h - NODE.h - y };
}

/** Départ d'un lien, côté centre du nœud, et son coude. */
function anchor(key: NodeKey, vb: Box) {
  const n = corner(key, vb);
  const x = isLeft(key) ? n.x + NODE.w : n.x;
  const reach = Math.min(46, Math.abs(vb.w / 2 - x));
  return { x, y: n.y + NODE.h / 2, elbowX: vb.w / 2 + (isLeft(key) ? -reach : reach) };
}

/**
 * Tracé orthogonal nœud → centre : segment horizontal, coude, segment vertical.
 * Les liens se rejoignent sur la croix centrale, ce qui donne la lecture
 * « tout transite par le point de couplage » du schéma d'origine.
 */
function linkPath(key: NodeKey, vb: Box): string {
  const a = anchor(key, vb);
  return `M ${a.x} ${a.y} H ${a.elbowX} V ${vb.h / 2}`;
}

// ── Rendu ─────────────────────────────────────────────────────────────────────

interface FlowNodeProps {
  vb: Box;
  nodeKey: NodeKey;
  label: string;
  value: string;
  unit: string;
  color: string;
  /** Couleur du texte lisible sur `color` */
  ink: string;
  Icon: typeof Sun;
}

function FlowNode({ vb, nodeKey, label, value, unit, color, ink, Icon }: FlowNodeProps) {
  const n = corner(nodeKey, vb);
  return (
    <foreignObject x={n.x} y={n.y} width={NODE.w} height={NODE.h}>
      {/* En pixels, pas en `rem` : le schéma s'agrandit déjà en entier avec sa tuile. */}
      <div className='flex h-full w-full items-center gap-[8px] rounded-full px-[12px]' style={{ background: color, color: ink }}>
        <Icon size={14} className='shrink-0' />
        <div className='min-w-0 leading-none'>
          <div className='truncate text-[12px]/[16px]'>{label}</div>
          <div className='truncate text-[13px] font-semibold tabular-nums'>
            {value}
            <span className='ml-[4px] text-[12px] font-normal'>{unit}</span>
          </div>
        </div>
      </div>
    </foreignObject>
  );
}

/** Lien + points animés. `active` pilote l'affichage du flux. */
function FlowLink({
  vb,
  nodeKey,
  color,
  active,
  reverse,
}: {
  vb: Box;
  nodeKey: NodeKey;
  color: string;
  active: boolean;
  reverse?: boolean;
}) {
  const d = linkPath(nodeKey, vb);
  // Le sens du flux s'obtient en parcourant le tracé à l'envers : c'est le même
  // chemin, décrit du centre vers le nœud.
  const path = reverse ? reversePath(nodeKey, vb) : d;

  return (
    <>
      <path d={d} fill='none' style={{ stroke: 'var(--ds-surface-3)' }} strokeWidth={3} strokeLinecap='round' />
      {active &&
        [0, 1, 2].map(i => (
          <circle
            key={i}
            r={3}
            className='flow-dot'
            style={
              {
                fill: color,
                offsetPath: `path('${path}')`,
                offsetRotate: '0deg',
                '--flow-delay': `${i * 0.73}s`,
              } as React.CSSProperties & Record<string, string>
            }
          />
        ))}
    </>
  );
}

/** Même tracé, décrit dans l'autre sens (centre → nœud). */
function reversePath(key: NodeKey, vb: Box): string {
  const a = anchor(key, vb);
  return `M ${a.elbowX} ${vb.h / 2} V ${a.y} H ${a.x}`;
}

/** Le schéma, à la mesure de la place qu'il a. */
function FlowDiagram({ children }: { children: (vb: Box) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [vb, setVb] = useState<Box>(FULL);
  useElementBox(ref, (w, h) => {
    const next = { w: Math.min(Math.round(w / TEXT_SCALE), FULL.w), h: Math.min(Math.round(h / TEXT_SCALE), FULL.h) };
    setVb(prev => (prev.w === next.w && prev.h === next.h ? prev : next));
  });
  return (
    <div ref={ref} className='min-h-0 w-full flex-1'>
      <svg viewBox={`0 0 ${vb.w} ${vb.h}`} className='size-full' preserveAspectRatio='xMidYMid meet'>
        {children(vb)}
      </svg>
    </div>
  );
}

const num = (s: string | undefined): number => {
  const n = Number.parseFloat(s ?? '');
  return Number.isFinite(n) ? n : 0;
};

export function EnergyFlowCard() {
  const { t } = useI18n();
  const { locale } = useFormats();
  const { getWidgetConfig } = useWidgetConfig();
  const hideTitle = useHideTitle();
  const widgetId = useWidgetId();
  const config = getWidgetConfig<EnergyFlowCardConfig>(widgetId || 'energy_flow');
  const cardRef = useRef<HTMLDivElement>(null);
  const size = useWidgetSize(cardRef);

  const solarE = useSafeEntity(config?.solarProductionEntity ?? '');
  const homeE = useSafeEntity(config?.homeOutputPowerEntity ?? '');
  const gridE = useSafeEntity(config?.gridInputPowerEntity ?? '');
  const battLevelE = useSafeEntity(config?.batteryLevelEntity ?? '');
  const battStateE = useSafeEntity(config?.batteryStateEntity ?? '');

  const solar = num(solarE?.state);
  const home = num(homeE?.state);
  // `gridInvert` : les onduleurs ne s'accordent pas sur le signe de la
  // puissance réseau. Positif = soutirage ici ; l'option inverse la convention
  // sans qu'il faille créer un capteur template côté Home Assistant.
  const grid = (config?.gridInvert ? -1 : 1) * num(gridE?.state);
  const battLevel = num(battLevelE?.state);
  // Certains onduleurs publient un code numérique (`1` / `2`) plutôt qu'un
  // libellé — c'est le cas ici : la normalisation est partagée avec EnergyCard.
  const battState = normalizePackState(battStateE?.state ?? '');
  const charging = battState === 'charging';
  const discharging = battState === 'discharging';

  // Autoconsommation : part de la consommation qui ne vient pas du réseau.
  // Sans consommation, le taux n'a pas de sens — afficher 100 % laissait croire
  // à une autonomie parfaite alors qu'il n'y a simplement rien à couvrir.
  const gridImport = Math.max(0, grid);
  const selfUse = home > 0 && !isMissingState(gridE?.state) ? Math.round(clamp((home - gridImport) / home, 0, 1) * 100) : null;
  const selfUseLabel = selfUse === null ? '—' : `${selfUse}%`;

  // Couleurs des nœuds et texte lisible dessus — les points du flux prennent celle du nœud.
  const COLORS = { solar: 'var(--ds-warm-light)', home: 'var(--ds-cool)', battery: 'var(--ds-good)', grid: 'var(--ds-tile-on)' };
  const INK = { solar: 'var(--ds-warm-light-ink)', home: 'var(--ds-cool-ink)', battery: 'var(--ds-good-ink)', grid: '#ffffff' };

  // Un capteur hors ligne ne mesure pas « 0 W » : un tiret. Non réglé, il garde son zéro.
  const power = (entity: typeof solarE, watts: number) =>
    isMissingState(entity?.state) ? { value: '—', unit: '' } : formatPower(watts, locale);
  const solarF = power(solarE, solar);
  const homeF = power(homeE, home);
  const gridF = power(gridE, Math.abs(grid));

  // Une seule rangée : le schéma n'a pas la place, on garde les chiffres.
  if (size.squat) {
    return (
      <div
        ref={cardRef}
        className='flex h-full items-center gap-4 overflow-hidden rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-2)] px-4 text-[var(--ds-ink)]'
      >
        {(
          [
            [Sun, COLORS.solar, solarF],
            [House, COLORS.home, homeF],
            [Zap, COLORS.grid, gridF],
          ] as const
        ).map(([Icon, color, v], i) => (
          <div key={i} className='flex items-center gap-2 min-w-0'>
            <Icon size={16} style={{ color: iconTint(color) }} className='shrink-0' />
            <span className='text-[0.9375rem] font-semibold tabular-nums'>
              {v.value}
              <span className='ml-1 text-xs text-[var(--ds-ink-muted)]'>{v.unit}</span>
            </span>
          </div>
        ))}
        <div className='ml-auto shrink-0 text-sm font-bold tabular-nums' style={{ color: 'var(--ds-good-text)' }}>
          {selfUseLabel}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={cardRef}
      className={cn(
        'flex h-full flex-col overflow-hidden rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-2)] text-[var(--ds-ink)]',
        size.h === 'short' ? 'p-3' : 'p-[var(--ds-space-4)]'
      )}
    >
      {!hideTitle && config?.name && <div className='mb-1 shrink-0 truncate text-[1.0625rem] font-semibold'>{config.name}</div>}

      <FlowDiagram>
        {vb => (
          <>
            {/* Liens — le sens de circulation traduit l'état réel de l'installation */}
            <FlowLink vb={vb} nodeKey='solar' color={COLORS.solar} active={solar > 5} />
            <FlowLink vb={vb} nodeKey='home' color={COLORS.home} active={home > 5} reverse />
            <FlowLink vb={vb} nodeKey='battery' color={COLORS.battery} active={charging || discharging} reverse={charging} />
            <FlowLink vb={vb} nodeKey='grid' color={COLORS.grid} active={Math.abs(grid) > 5} reverse={grid < 0} />

            {/* Pastille centrale : autoconsommation */}
            <circle cx={vb.w / 2} cy={vb.h / 2 - 8} r={26} style={{ fill: 'var(--ds-surface-3)' }} />
            <text x={vb.w / 2} y={vb.h / 2 - 3} textAnchor='middle' style={{ fill: 'var(--ds-ink)' }} fontSize={15} fontWeight={600}>
              {selfUseLabel}
            </text>
            <text x={vb.w / 2} y={vb.h / 2 + 33} textAnchor='middle' style={{ fill: 'var(--ds-ink-muted)' }} fontSize={12}>
              {isMissingState(homeE?.state) ? readableState(homeE?.state ?? '', t) : t('widgets.energy_flow.selfUse')}
            </text>

            {/* Nœuds */}
            <FlowNode
              vb={vb}
              nodeKey='solar'
              label={t('widgets.energy_flow.solar')}
              {...solarF}
              color={COLORS.solar}
              ink={INK.solar}
              Icon={Sun}
            />
            <FlowNode
              vb={vb}
              nodeKey='home'
              label={t('widgets.energy_flow.home')}
              {...homeF}
              color={COLORS.home}
              ink={INK.home}
              Icon={House}
            />
            <FlowNode
              vb={vb}
              nodeKey='battery'
              label={t('widgets.energy_flow.battery')}
              value={isMissingState(battLevelE?.state) ? '—' : String(Math.round(battLevel))}
              unit={isMissingState(battLevelE?.state) ? '' : '%'}
              color={COLORS.battery}
              ink={INK.battery}
              Icon={BatteryCharging}
            />
            <FlowNode
              vb={vb}
              nodeKey='grid'
              label={t('widgets.energy_flow.grid')}
              {...gridF}
              color={COLORS.grid}
              ink={INK.grid}
              Icon={Zap}
            />
          </>
        )}
      </FlowDiagram>
    </div>
  );
}
