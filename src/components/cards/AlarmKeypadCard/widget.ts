import { KeyRound } from 'lucide-react';
import { defineWidget, type WidgetDefaults } from '@/widgets/define-widget';
import type { AlarmKeypadCardConfig } from '@/types/widget-configs';

export default defineWidget({
  type: 'alarm_keypad',

  component: () => import('./AlarmKeypadCard').then(m => ({ default: m.AlarmKeypadCard })),

  meta: {
    label: 'widgets.alarm_keypad.label',
    description: 'widgets.alarm_keypad.description',
    category: 'home',
    icon: KeyRound,
    color: '#ef4444',
    entityDomain: 'alarm_control_panel',
  },

  defaultSize: { lg: { w: 3, h: 5 }, md: { w: 4, h: 5 }, sm: { w: 4, h: 5 } },
  minSize: { lg: { w: 2, h: 4 }, md: { w: 2, h: 4 }, sm: { w: 2, h: 4 } },

  fields: [
    { key: 'entityId', label: 'widgets.alarm.fields.entityId.label', fieldType: 'entity', domain: 'alarm_control_panel' },
    { key: 'name', label: 'widgets.alarm.fields.name.label', fieldType: 'text' },
  ],

  defaults: {
    entityId: 'alarm_control_panel.alarmo',
  } satisfies WidgetDefaults<AlarmKeypadCardConfig>,
});
