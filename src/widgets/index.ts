import React, { lazy, memo, Suspense, type ComponentType } from 'react';
import { LoadingTile } from '@/components/ui/MissingEntity';
import { WIDGETS } from './registry';
import type { WidgetDefinition } from './define-widget';

import type { WidgetMeta } from '@/components/layout/AddWidgetModal/widget-meta';
import type { WidgetDispositions } from '@/config/widget-dispositions';
import type { WidgetCatalogEntry } from '@/config/widget-catalog';
import type { WidgetFieldDef } from '@/types/widget-fields';
import type { WidgetConfig, WidgetConfigs } from '@/types/widget-types';
import type { GridWidget, WidgetSizePresets } from '@/context/DashboardLayoutContext';

export type { WidgetDefinition } from './define-widget';
export { defineWidget } from './define-widget';
export { WIDGETS } from './registry';

type WidgetType = GridWidget['type'];

/**
 * Registres dérivés : chaque facette (composants, méta, catalogue, tailles,
 * dispositions, champs, valeurs par défaut) se calcule depuis `WIDGETS`.
 *
 * Conséquence pratique : **un nouveau widget ne touche aucun fichier central**
 * hors `registry.ts`. Cf. `CLAUDE.md` § « Créer un widget ».
 */

// Élargi à `WidgetDefinition` pour lire les champs facultatifs (`minSize`,
// `dispositions`…) : absents d'un manifeste qui ne les déclare pas, ils ne sont
// pas lisibles sur l'union des littéraux. `type` garde en revanche son type
// étroit — c'est lui que `GridWidget['type']` reprend.
const defs: readonly (Omit<WidgetDefinition, 'type'> & { type: WidgetType })[] = WIDGETS;

// ── Composants (lazy + memo, un chunk par card) ──────────────────────────────

function lazyMemo(factory: () => Promise<{ default: ComponentType }>) {
  const Lazy = lazy(factory);
  return memo(function LazyWidget(props: Record<string, unknown>) {
    return React.createElement(Suspense, { fallback: React.createElement(LoadingTile) }, React.createElement(Lazy, props));
  });
}

export const WIDGET_COMPONENTS: Partial<Record<WidgetType, ComponentType>> = Object.fromEntries(
  defs.map(d => [d.type, lazyMemo(d.component)])
);

// ── Méta du catalogue « Ajouter un widget » ──────────────────────────────────

export const WIDGET_META: WidgetMeta[] = defs.map((d): WidgetMeta => ({
  type: d.type,
  label: d.meta.label,
  description: d.meta.description,
  category: d.meta.category,
  icon: d.meta.icon,
  color: d.meta.color,
  entityDomain: d.meta.entityDomain,
  entityConfigKey: d.meta.entityConfigKey,
}));

// ── Catalogue (tailles posées à l'ajout) ─────────────────────────────────────

export const WIDGET_CATALOG: WidgetCatalogEntry[] = defs.map((d): WidgetCatalogEntry => ({
  type: d.type,
  // Le libellé du catalogue est une clé i18n pour les widgets déclarés,
  // là où l'historique stockait du français en dur.
  label: d.meta.label,
  lg: d.defaultSize.lg,
  md: d.defaultSize.md,
  sm: d.defaultSize.sm,
}));

// ── Dispositions ─────────────────────────────────────────────────────────────

export const WIDGET_DISPOSITIONS: WidgetDispositions = Object.fromEntries(
  defs.map(d => [
    d.type,
    d.dispositions ?? [
      {
        id: 'default',
        label: 'layout.dispositionDefault',
        minSize: {
          lg: d.minSize?.lg ?? d.defaultSize.lg,
          md: d.minSize?.md ?? d.defaultSize.md,
          sm: d.minSize?.sm ?? d.defaultSize.sm,
        },
        defaultSize: d.defaultSize,
      },
    ],
  ])
);

// ── Presets de taille ────────────────────────────────────────────────────────

export const SIZE_PRESETS: WidgetSizePresets = Object.fromEntries(
  defs.flatMap(d => (d.sizePresets ? [[d.type, d.sizePresets] as const] : []))
);

// ── Champs d'édition ─────────────────────────────────────────────────────────

export const WIDGET_FIELD_DEFS: Record<string, WidgetFieldDef[]> = Object.fromEntries(
  defs.flatMap(d => (d.fields ? [[d.type, d.fields] as const] : []))
);

// ── Configurations par défaut ────────────────────────────────────────────────

export const DEFAULT_WIDGET_CONFIGS: WidgetConfigs = Object.fromEntries(
  defs.map(d => [d.type, { type: d.type, ...d.defaults } as WidgetConfig])
);

// ── Aperçu du catalogue ──────────────────────────────────────────────────────

/** Dimensions de l'aperçu, en unités de grille. */
export function getPreviewSize(type: string, fallback: { w: number; h: number } | undefined) {
  const def = defs.find(d => d.type === type);
  if (!def) return fallback;
  return def.previewSize ?? def.defaultSize.lg;
}

/** Le manifeste d'un type. */
export function getWidgetDefinition(type: string): WidgetDefinition | undefined {
  return defs.find(d => d.type === type);
}

// ── Helpers de disposition ───────────────────────────────────────────────────
// Ils vivaient dans `@/config/widget-dispositions`, mais doivent lire le
// registre dérivé pour voir les widgets déclarés par manifeste.

/** Disposition active d'un widget ; à défaut, la première de son type. */
export function getDisposition(widgetType: string, dispositionId?: string) {
  const dispositions = WIDGET_DISPOSITIONS[widgetType];
  if (!dispositions?.length) return undefined;
  if (dispositionId) return dispositions.find(d => d.id === dispositionId) ?? dispositions[0];
  return dispositions[0];
}

/** Taille minimum d'un widget. */
export function getMinSize(widgetType: string, dispositionId?: string): { w: number; h: number } {
  // Une seule disposition depuis la 4.0 : les tailles `lg` des manifestes font foi.
  return getDisposition(widgetType, dispositionId)?.minSize.lg ?? { w: 1, h: 1 };
}
