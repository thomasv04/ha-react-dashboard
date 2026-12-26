import { render } from '@testing-library/react';
import { vi, test, expect } from 'vitest';

vi.mock('@/context/WidgetConfigContext', () => ({
  useWidgetConfig: vi.fn(() => ({ getWidgetConfig: () => undefined })),
}));

let level = '';
vi.mock('@/hooks/useSafeEntity', () => ({
  useSafeEntity: (id: string) => (level && id === 'sensor.battery_level' ? { state: level } : null),
}));

import { EnergyCard } from './EnergyCard';

test('renders EnergyCard', () => {
  const { container } = render(<EnergyCard />);
  expect(container).toBeDefined();
});

// Les couples eux-mêmes sont mesurés dans `design/contrast.test.ts`.
test.each([
  ['80', '--ds-good)', 'var(--ds-good-ink)'],
  ['40', '--ds-heat)', 'var(--ds-good-ink)'],
  ['12', '--ds-alert-fill)', 'rgb(255, 255, 255)'],
])('batterie à %s %% : un remplissage et une encre qui se lisent', (value, fill, ink) => {
  level = value;
  const { getByRole } = render(<EnergyCard />);
  const pill = getByRole('img', { name: new RegExp(`${value} %`) });
  const filled = pill.querySelector<HTMLElement>('[style]')!;
  expect(filled.getAttribute('style')).toContain(fill);
  expect(filled.style.color).toBe(ink);
});
