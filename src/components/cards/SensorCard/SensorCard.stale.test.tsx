import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

/** Le badge de fraîcheur, avec le vrai `useSafeEntity` : c'est lui qui perdait la date (#90). */
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const entities: Record<string, unknown> = {};
let config: Record<string, unknown> = {};

vi.mock('@hakit/core', () => ({
  useHass: (selector: (s: unknown) => unknown) => selector({ entities, helpers: { callService: vi.fn() } }),
}));
vi.mock('@/context/WidgetConfigContext', () => ({ useWidgetConfig: () => ({ getWidgetConfig: () => config }) }));
vi.mock('@/components/layout/DashboardGrid', () => ({ useWidgetId: () => 'w1' }));
vi.mock('@/hooks/useSensorHistory', () => ({ useSensorHistory: () => ({ data: [], loading: false }) }));

import { SensorCard } from './SensorCard';

const reading = (minutes: number) => ({
  state: '22.5',
  attributes: { friendly_name: 'Chambre' },
  last_changed: ago(minutes + 60),
  last_updated: ago(minutes),
});

describe('badge de fraîcheur', () => {
  beforeEach(() => {
    config = { type: 'sensor', entityId: 'sensor.chambre', staleBadge: true };
  });

  it('signale un capteur sans mise à jour depuis 20 minutes', () => {
    entities['sensor.chambre'] = reading(20);
    render(<SensorCard />);
    expect(screen.getByText('widgets.sensor.stale · widgets.sensor.updatedAgo')).toBeInTheDocument();
  });

  it('dit seulement l’âge d’un relevé récent', () => {
    entities['sensor.chambre'] = reading(3);
    render(<SensorCard />);
    expect(screen.getByText('widgets.sensor.updatedAgo')).toBeInTheDocument();
  });

  it('se tait quand l’option est désactivée', () => {
    config.staleBadge = false;
    entities['sensor.chambre'] = reading(20);
    render(<SensorCard />);
    expect(screen.queryByText(/updatedAgo/)).toBeNull();
  });
});
