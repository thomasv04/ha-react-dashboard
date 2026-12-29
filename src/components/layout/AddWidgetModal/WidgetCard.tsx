import { useMemo } from 'react';
import { Check, Plus } from 'lucide-react';
import { WIDGET_COMPONENTS } from '@/widgets';
import { WidgetIdProvider } from '@/components/layout/DashboardGrid';
import { WidgetConfigOverride } from '@/context/WidgetConfigContext';
import type { WidgetConfigs } from '@/types/widget-configs';
import { WidgetErrorBoundary } from '@/components/ui/WidgetErrorBoundary';
import { useI18n } from '@/i18n';
import { getPreviewDims, type WidgetMeta } from './widget-meta';
import { previewConfig } from './preview-config';

/** Marge, en px, entre la card et le bord de sa vignette. */
const MARGIN = 8;

interface WidgetCardProps {
  meta: WidgetMeta;
  rank: number;
  /** Combien il y en a déjà sur la page. */
  count: number;
  /** Côté de la vignette, en px : la card y entre à l'échelle. */
  side: number;
  onAdd: () => void;
}

/**
 * Une vignette de la galerie : la vraie card, avec des données d'exemple, et un
 * rond qui dit si elle est déjà sur la page. Un appui l'ajoute — encore, si elle y est.
 */
export function WidgetCard({ meta, rank, count, side, onAdd }: WidgetCardProps) {
  const { t } = useI18n();
  const Component = WIDGET_COMPONENTS[meta.type];
  const dims = getPreviewDims(meta.type);
  const configs = useMemo(() => ({ [meta.type]: previewConfig(meta.type, meta.entityDomain) }) as unknown as WidgetConfigs, [meta]);
  const label = t(meta.label);

  return (
    <button
      type='button'
      onClick={onAdd}
      aria-label={t(count ? 'layout.galleryAddMore' : 'layout.galleryAdd', { name: label, count })}
      aria-description={t(meta.description)}
      className='group flex min-w-0 flex-col gap-2 text-left [contain-intrinsic-size:auto_240px] [content-visibility:auto]'
    >
      <span
        // La couleur du widget, assombrie : on le retrouve d'un coup d'œil dans la grille.
        style={{ background: `color-mix(in srgb, ${meta.color} 60%, var(--ds-ground))` }}
        className='relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-[var(--ds-radius-xl)] transition-transform duration-150 group-active:scale-96'
      >
        {Component && (
          <span
            inert
            aria-hidden='true'
            className='block shrink-0'
            style={{
              width: dims.renderW,
              height: dims.renderH,
              scale: ((side - 2 * MARGIN) / Math.max(dims.renderW, dims.renderH)).toFixed(3),
            }}
          >
            <WidgetConfigOverride configs={configs}>
              <WidgetIdProvider id={meta.type}>
                <WidgetErrorBoundary label={label}>
                  <Component />
                </WidgetErrorBoundary>
              </WidgetIdProvider>
            </WidgetConfigOverride>
          </span>
        )}
        <span
          aria-hidden='true'
          className='absolute bottom-2 right-2 flex h-9 min-w-9 items-center justify-center gap-1 rounded-full border-2 border-white bg-black/70 px-1 text-sm font-bold text-white'
        >
          {count ? <Check size={18} strokeWidth={3} /> : <Plus size={18} strokeWidth={3} />}
          {count > 1 && <span className='pr-1 tabular-nums'>{count}</span>}
        </span>
      </span>
      <span className='min-w-0 px-1' aria-hidden='true'>
        <span className='block truncate text-base font-semibold'>
          {rank}. {label}
        </span>
        <span className='line-clamp-2 text-sm text-[var(--ds-ink-muted)]'>{t(meta.description)}</span>
      </span>
    </button>
  );
}
