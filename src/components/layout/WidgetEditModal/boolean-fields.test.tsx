import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WIDGET_FIELD_DEFS } from '@/widgets';
import { ChildFieldRenderer } from './GroupWidgetsTab';
import { WidgetEditModal } from '.';

/**
 * Ce que fait chaque card quand l'option manque de sa configuration (« ?? »,
 * « !== false »… dans la card). Une case doit montrer cela, et rien d'autre.
 */
const WITHOUT_VALUE: Record<string, boolean> = {
  'alarm.requireCode': true,
  'automation.showInfoPanel': true,
  'batteries.onlyLow': false,
  'button.requireConfirm': false,
  'calendar.showDate': false,
  'chip.glow': true,
  'clock.showAnalog': true,
  'clock.showDate': true,
  'clock.showSeconds': false,
  // Format régional : 24 h en français.
  'clock.hour12': false,
  'cover.showInfoPanel': true,
  'cover_sections.showAll': true,
  'energy.showInfoPanel': true,
  'energy_flow.gridInvert': false,
  'fan.hideOscillate': false,
  'fan.showInfoPanel': true,
  'light.isGroup': false,
  'light.showBrightness': true,
  'light.showColorTemp': true,
  'light.showColor': true,
  'light.showInfoPanel': true,
  'lock.confirmUnlock': false,
  'person.showInfoPanel': true,
  'sensor.showInfoPanel': true,
  'sensor.staleBadge': false,
  'template.showInfoPanel': true,
  'thermostat.showInfoPanel': true,
  'todo.showCompleted': false,
  'todo.allowAdd': true,
};

const state = vi.hoisted(() => ({ language: 'fr', config: {} as Record<string, unknown> }));

vi.mock('@/i18n', () => ({ useI18n: () => ({ t: (key: string) => key, language: state.language }) }));
vi.mock('@/context/WidgetConfigContext', () => ({
  useWidgetConfig: () => ({
    editingWidgetId: 'w1',
    setEditingWidgetId: vi.fn(),
    widgetConfigs: { w1: state.config },
    updateWidgetConfig: vi.fn(),
    setPreviewConfig: vi.fn(),
    clearPreviewConfig: vi.fn(),
  }),
}));
vi.mock('@/context/DashboardLayoutContext', async importOriginal => ({
  ...(await importOriginal<object>()),
  useDashboardLayout: () => ({ layout: {} }),
}));
vi.mock('@/lib/panel-grid', async importOriginal => ({ ...(await importOriginal<object>()), findWidget: () => undefined }));
vi.mock('./TilePreview', () => ({ TilePreview: () => null }));
vi.mock('./EntityPicker', () => ({ EntityPicker: () => null }));
vi.mock('./EntityListField', () => ({ EntityListField: () => null }));

const booleans = Object.entries(WIDGET_FIELD_DEFS).flatMap(([type, fields]) =>
  (fields ?? []).filter(f => f.fieldType === 'boolean').map(field => ({ type, field, id: `${type}.${field.key}` }))
);

const switchState = (label: string) => screen.getByRole('switch', { name: label }).getAttribute('aria-checked');

describe('cases à cocher des réglages (#92)', () => {
  it('couvrent toutes les options des cards', () => {
    expect(booleans.map(b => b.id).sort()).toEqual(Object.keys(WITHOUT_VALUE).sort());
  });

  it.each(booleans)('$id absent : la fiche montre ce que fait la card', ({ type, field, id }) => {
    state.language = 'fr';
    state.config = { type };
    render(<WidgetEditModal />);
    expect(switchState(field.label)).toBe(String(WITHOUT_VALUE[id]));
  });

  it.each(booleans)('$id absent : groupe et panneau montrent ce que fait la card', ({ type, field, id }) => {
    state.language = 'fr';
    render(<ChildFieldRenderer field={field} draft={{ type }} onPatch={vi.fn()} />);
    expect(switchState(field.label)).toBe(String(WITHOUT_VALUE[id]));
  });

  it.each(booleans)('$id : une valeur choisie l’emporte', ({ type, field }) => {
    for (const value of [true, false]) {
      const { unmount } = render(<ChildFieldRenderer field={field} draft={{ type, [field.key]: value }} onPatch={vi.fn()} />);
      expect(switchState(field.label)).toBe(String(value));
      unmount();
    }
  });

  it('format 12 h absent : suit le format régional, comme l’horloge', () => {
    state.language = 'en-US';
    state.config = { type: 'clock' };
    render(<WidgetEditModal />);
    expect(switchState('widgets.clock.fields.hour12.label')).toBe('true');
  });
});
