import { Clock } from 'lucide-react';
import { defineWidget, type WidgetDefaults } from '@/widgets/define-widget';
import type { ClockCardConfig } from '@/types/widget-configs';

export default defineWidget({
  type: 'clock',

  component: () => import('./ClockCard').then(m => ({ default: m.ClockCard })),

  meta: {
    label: 'widgets.clock.label',
    description: 'widgets.clock.description',
    category: 'home',
    icon: Clock,
    color: '#a78bfa',
    // Aucune entité : l'horloge lit celle du navigateur.
  },

  // Tailles en unités de grille (1 rangée = 80 px par défaut)
  defaultSize: { lg: { w: 3, h: 3 }, md: { w: 4, h: 3 }, sm: { w: 2, h: 3 } },
  minSize: { lg: { w: 2, h: 1 }, md: { w: 2, h: 1 }, sm: { w: 2, h: 1 } },

  // Un preset par palier de la card : bandeau, numérique, cadran analogique.
  sizePresets: {
    lg: [
      { name: 'Compact', w: 3, h: 1 },
      { name: 'Normal', w: 3, h: 2 },
      { name: 'Large', w: 3, h: 3 },
    ],
  },

  fields: [
    { key: 'name', label: 'widgets.clock.fields.name.label', fieldType: 'text' },
    {
      key: 'display',
      label: 'widgets.clock.fields.display.label',
      fieldType: 'select',
      options: [
        { value: 'time', label: 'widgets.clock.fields.display.options.time' },
        { value: 'date', label: 'widgets.clock.fields.display.options.date' },
      ],
    },
    { key: 'showAnalog', label: 'widgets.clock.fields.showAnalog.label', fieldType: 'boolean', onByDefault: true },
    { key: 'showDate', label: 'widgets.clock.fields.showDate.label', fieldType: 'boolean', onByDefault: true },
    { key: 'showSeconds', label: 'widgets.clock.fields.showSeconds.label', fieldType: 'boolean' },
    { key: 'hour12', label: 'widgets.clock.fields.hour12.label', fieldType: 'boolean', onByDefault: 'regional-hour12' },
  ],

  defaults: {
    showAnalog: true,
    showDate: true,
    showSeconds: false,
    hour12: false,
  } satisfies WidgetDefaults<ClockCardConfig>,
});
