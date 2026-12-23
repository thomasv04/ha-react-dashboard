import { ArrowUpDown } from 'lucide-react';
import { defineWidget, type WidgetDefaults } from '@/widgets/define-widget';
import type { CoverCardConfig } from '@/types/widget-configs';

/** Manifeste du widget « cover » — migré des registres historiques (2.2.0). */
export default defineWidget({
  type: 'cover',

  component: () => import('./CoverCard').then(m => ({ default: m.CoverCard })),

  meta: {
    label: 'widgets.cover.label',
    description: 'widgets.cover.description',
    category: 'home',
    icon: ArrowUpDown,
    color: '#64748b',
    entityDomain: 'cover',
  },

  defaultSize: { lg: { w: 2, h: 3 }, md: { w: 2, h: 3 }, sm: { w: 2, h: 3 } },

  sizePresets: {
    lg: [
      { name: 'Compact', w: 2, h: 2 },
      { name: 'Normal', w: 2, h: 3 },
      { name: 'Large', w: 3, h: 4 },
    ],
    md: [
      { name: 'Compact', w: 2, h: 2 },
      { name: 'Normal', w: 2, h: 3 },
      { name: 'Large', w: 4, h: 3 },
    ],
    sm: [
      { name: 'Compact', w: 2, h: 2 },
      { name: 'Normal', w: 2, h: 3 },
      { name: 'Large', w: 4, h: 3 },
    ],
  },

  dispositions: [
    {
      id: 'default',
      label: 'widgets.cover.dispositions.default.label',
      minSize: { lg: { w: 2, h: 2 }, md: { w: 2, h: 2 }, sm: { w: 2, h: 2 } },
      defaultSize: { lg: { w: 2, h: 3 }, md: { w: 2, h: 3 }, sm: { w: 2, h: 3 } },
    },
  ],

  fields: [
    { key: 'entityId', label: 'widgets.cover.fields.entityId.label', fieldType: 'entity', domain: 'cover' },
    { key: 'name', label: 'widgets.cover.fields.name.label', fieldType: 'text' },
    { key: 'icon', label: 'widgets.cover.fields.icon.label', fieldType: 'icon' },
    { key: 'showInfoPanel', label: 'widgets.cover.fields.showInfoPanel.label', fieldType: 'boolean', onByDefault: true },
  ],

  defaults: {
    entityId: 'cover.living_room',
    name: 'Volet Salon',
  } satisfies WidgetDefaults<CoverCardConfig>,
});
