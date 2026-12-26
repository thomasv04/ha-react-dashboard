/**
 * Les durées relatives suivent la langue de l'interface, card par card : le
 * « j » de « 2j ago » était écrit dans le code (#89). Textes réels, pas de clés.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

const at = (hours: number) => new Date(Date.now() - hours * 3_600_000 - 5_000);
const TWO_DAYS = at(50).toISOString();
const entities = {
  'sensor.chambre': { state: '22', attributes: {}, last_changed: TWO_DAYS, last_updated: TWO_DAYS },
  'automation.nuit': { state: 'on', attributes: { last_triggered: TWO_DAYS } },
  'binary_sensor.motion': { state: 'off', attributes: {}, last_changed: TWO_DAYS },
  'alarm_control_panel.maison': { state: 'triggered', attributes: { code_format: 'number' }, last_changed: TWO_DAYS },
};
let config: Record<string, unknown> = {};

vi.unmock('@/i18n');
vi.mock('@/lib/api-base', async original => ({ ...(await original<object>()), apiFetch: () => Promise.reject(new Error('hors ligne')) }));
vi.mock('@hakit/core', () => ({
  useHass: (selector?: (s: unknown) => unknown) => {
    const state = { entities, helpers: { callService: vi.fn() }, connection: null };
    return selector ? selector(state) : state;
  },
}));
vi.mock('@/context/WidgetConfigContext', () => ({ useWidgetConfig: () => ({ getWidgetConfig: () => config }) }));
vi.mock('@/components/layout/DashboardGrid', () => ({ useWidgetId: () => 'w1' }));
vi.mock('@/hooks/useSensorHistory', () => ({ useSensorHistory: () => ({ data: [], loading: false }) }));
vi.mock('@/hooks/useFrigateEvents', () => ({
  useFrigateEvents: () => ({
    status: 'ready',
    events: [{ id: 'e1', camera: 'entree', label: 'person', start_time: at(50).getTime() / 1000 }],
  }),
}));
vi.mock('@/components/ui/CameraFeed/components/CameraFeed', () => ({ CameraFeed: () => null }));
// Une alarme déclenchée montre sa cause et son heure à partir de 240 × 300.
vi.mock('@/hooks/useWidgetSize', async original => ({
  ...(await original<object>()),
  useElementBox: (_ref: unknown, onChange: (w: number, h: number) => void) => useEffect(() => onChange(400, 400), []), // eslint-disable-line react-hooks/exhaustive-deps
}));

import { useEffect } from 'react';
import { I18nProvider } from '@/i18n';
import { AlarmCard } from '@/components/cards/AlarmCard/AlarmCard';
import { AutomationCard } from '@/components/cards/AutomationCard/AutomationCard';
import { CameraCard } from '@/components/cards/CameraCard/CameraCard';
import { CameraEventsCard } from '@/components/cards/CameraEventsCard/CameraEventsCard';
import { SensorCard } from '@/components/cards/SensorCard/SensorCard';
import { BinaryTimeline } from '@/components/charts/BinaryTimeline';

const show = (language: 'en' | 'fr', node: ReactNode) => {
  localStorage.setItem('ha-dashboard-lang', language);
  render(<I18nProvider>{node}</I18nProvider>);
};

const CARDS: [string, Record<string, unknown>, ReactNode][] = [
  ['Capteur', { entityId: 'sensor.chambre', staleBadge: true }, <SensorCard />],
  ['Automatisation', { entityId: 'automation.nuit' }, <AutomationCard />],
  ['Caméra', { cameras: [{ entityId: 'camera.allee', name: 'A', eventEntity: 'binary_sensor.motion' }] }, <CameraCard />],
  ['Alarme', { entityId: 'alarm_control_panel.maison' }, <AlarmCard />],
  ['Événements caméra', {}, <CameraEventsCard />],
];

beforeEach(() => localStorage.clear());

describe('durées relatives', () => {
  it.each(CARDS)('card %s : « 2d ago » en anglais, « il y a 2j » en français', async (_name, cardConfig, node) => {
    config = cardConfig;
    show('en', node);
    expect(await screen.findByText(/2d ago/)).toBeInTheDocument();
    document.body.innerHTML = '';
    show('fr', node);
    expect(await screen.findByText(/il y a 2j/)).toBeInTheDocument();
  });

  const data = [50, 3, 0.1, 0].map(h => ({ time: at(h), state: 'on', value: null })) as never;

  it('frise des capteurs binaires en anglais', async () => {
    show('en', <BinaryTimeline data={data} />);
    expect(await screen.findByText('just now')).toBeInTheDocument();
    for (const text of ['6m ago', '3h ago', '2d ago']) expect(screen.getByText(text)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/il y a|instant/);
  });

  it('frise des capteurs binaires en français : inchangée', async () => {
    show('fr', <BinaryTimeline data={data} />);
    expect(await screen.findByText("à l'instant")).toBeInTheDocument();
    for (const text of ['il y a 6min', 'il y a 3h', 'il y a 2j']) expect(screen.getByText(text)).toBeInTheDocument();
  });
});
