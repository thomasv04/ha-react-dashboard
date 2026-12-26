import { Code2 } from 'lucide-react';
import { defineWidget, type WidgetDefaults } from '@/widgets/define-widget';
import type { TemplateCardConfig } from '@/types/widget-configs';

/** Manifeste du widget « template » — migré des registres historiques (2.2.0). */
export default defineWidget({
  type: 'template',

  component: () => import('./TemplateCard').then(m => ({ default: m.TemplateCard })),

  meta: {
    label: 'widgets.template.label',
    description: 'widgets.template.description',
    category: 'sensors',
    icon: Code2,
    color: '#06b6d4',
  },

  defaultSize: { lg: { w: 3, h: 1 }, md: { w: 4, h: 1 }, sm: { w: 4, h: 1 } },

  sizePresets: {
    lg: [
      { name: 'Compact', w: 2, h: 1 },
      { name: 'Normal', w: 3, h: 1 },
      { name: 'Large', w: 4, h: 2 },
    ],
    md: [
      { name: 'Compact', w: 2, h: 1 },
      { name: 'Normal', w: 4, h: 1 },
      { name: 'Large', w: 4, h: 2 },
    ],
    sm: [
      { name: 'Compact', w: 2, h: 1 },
      { name: 'Normal', w: 4, h: 1 },
      { name: 'Large', w: 4, h: 2 },
    ],
  },

  dispositions: [
    {
      id: 'default',
      label: 'widgets.template.dispositions.default.label',
      minSize: { lg: { w: 2, h: 1 }, md: { w: 2, h: 1 }, sm: { w: 2, h: 1 } },
      defaultSize: { lg: { w: 3, h: 1 }, md: { w: 3, h: 1 }, sm: { w: 4, h: 1 } },
    },
  ],

  fields: [
    { key: 'entityId', label: 'widgets.template.fields.entityId.label', fieldType: 'entity' },
    { key: 'primaryInfo', label: 'widgets.template.fields.primaryInfo.label', fieldType: 'template' },
    { key: 'secondaryInfo', label: 'widgets.template.fields.secondaryInfo.label', fieldType: 'template' },
    { key: 'icon', label: 'widgets.template.fields.icon.label', fieldType: 'template' },
    { key: 'iconColor', label: 'widgets.template.fields.iconColor.label', fieldType: 'template' },
    { key: 'image', label: 'widgets.template.fields.image.label', fieldType: 'template' },
    { key: 'showInfoPanel', label: 'widgets.template.fields.showInfoPanel.label', fieldType: 'boolean', onByDefault: true },
  ],

  defaults: {
    primaryInfo: 'Hello, {{user}}',
    secondaryInfo: "{{ states('sensor.bedroom_temperature') }}°C",
    icon: 'mdi:home',
    iconColor: 'blue',
  } satisfies WidgetDefaults<TemplateCardConfig>,
});
