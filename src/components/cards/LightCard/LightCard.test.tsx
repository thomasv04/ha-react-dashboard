import { render, screen, fireEvent } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const callServiceMock = vi.fn();
const entities: Record<string, { state: string }> = {
  'light.a': { state: 'on' },
  'light.b': { state: 'off' },
  'light.c': { state: 'on' },
};
let config: Record<string, unknown>;

// Le texte traduit porte ses variables : le compte d'un groupe se lit.
vi.mock('@/i18n', () => ({
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${Object.values(params).join(' ')}` : key) }),
}));

const mockEntity = {
  state: 'on',
  attributes: {
    friendly_name: 'Salon',
    brightness: 178,
    supported_color_modes: ['brightness'],
  },
};

vi.mock('@hakit/core', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  useHass: (selector?: any) => {
    const state = { helpers: { callService: callServiceMock }, entities };
    return typeof selector === 'function' ? selector(state) : state;
  },
}));

vi.mock('@/hooks/useSafeEntity', () => ({
  useSafeEntity: vi.fn(() => mockEntity),
}));

vi.mock('@/context/WidgetConfigContext', () => ({
  useWidgetConfig: vi.fn(() => ({
    getWidgetConfig: () => config,
  })),
}));

vi.mock('@/components/layout/DashboardGrid', () => ({
  useWidgetId: () => 'light',
}));

import { LightCard } from './LightCard';
import { useSafeEntity } from '@/hooks/useSafeEntity';

describe('LightCard', () => {
  beforeEach(() => {
    callServiceMock.mockClear();
    config = { type: 'light', entityId: 'light.salon', name: 'Salon' };
    vi.mocked(useSafeEntity).mockReturnValue(mockEntity);
  });

  it('renders light name and brightness', () => {
    render(<LightCard />);
    expect(screen.getByText(/salon/i)).toBeDefined();
    // 178/255 ≈ 70%
    expect(screen.getByText(/70/)).toBeDefined();
  });

  it('renders fallback when entity not found', () => {
    vi.mocked(useSafeEntity).mockReturnValueOnce(null);
    render(<LightCard />);
    expect(screen.getByText('widgets.light.notFound')).toBeDefined();
  });

  it('toggles light on click', () => {
    render(<LightCard />);
    const toggleBtn = screen.getAllByRole('button')[0];
    fireEvent.click(toggleBtn);
    expect(callServiceMock).toHaveBeenCalledWith(expect.objectContaining({ service: 'toggle' }));
  });

  describe('option « groupe »', () => {
    const group = { ...mockEntity, attributes: { ...mockEntity.attributes, entity_id: ['light.a', 'light.b', 'light.c'] } };

    it('compte les lampes allumées, d’après la liste que donne Home Assistant', () => {
      config.isGroup = true;
      vi.mocked(useSafeEntity).mockReturnValue(group as never);
      render(<LightCard />);
      expect(screen.getByText('widgets.light.groupOn 2/3 · 70 %')).toBeInTheDocument();
    });

    it('compte les lampes choisies dans la configuration quand il y en a', () => {
      Object.assign(config, { isGroup: true, groupEntities: ['light.a', 'light.b'] });
      vi.mocked(useSafeEntity).mockReturnValue(group as never);
      render(<LightCard />);
      expect(screen.getByText('widgets.light.groupOn 1/2 · 70 %')).toBeInTheDocument();
    });

    it('éteint, le groupe le dit comme une lampe', () => {
      config.isGroup = true;
      vi.mocked(useSafeEntity).mockReturnValue({ ...group, state: 'off' } as never);
      render(<LightCard />);
      expect(screen.getByText('widgets.light.off')).toBeInTheDocument();
    });

    it('décochée, ou sans liste de lampes, la carte reste celle d’une lampe seule', () => {
      vi.mocked(useSafeEntity).mockReturnValue(group as never);
      const { unmount } = render(<LightCard />);
      expect(screen.getByText('widgets.light.on · 70 %')).toBeInTheDocument();
      unmount();

      config.isGroup = true;
      vi.mocked(useSafeEntity).mockReturnValue(mockEntity as never);
      render(<LightCard />);
      expect(screen.getByText('widgets.light.on · 70 %')).toBeInTheDocument();
    });
  });
});
