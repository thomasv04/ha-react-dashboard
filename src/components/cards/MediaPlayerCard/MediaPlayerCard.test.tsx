import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';

const mass = (name: string, state: string, title: string) => ({
  state,
  attributes: { friendly_name: name, mass_player_type: 'player', media_title: title },
});
const entities: Record<string, { state: string; attributes: Record<string, unknown> }> = {};
const hassState = { helpers: { callService: vi.fn() }, connection: {}, entities };
let config: Record<string, unknown> = {};

vi.mock('@hakit/core', () => ({
  useHass: (selector?: (s: unknown) => unknown) => (selector ? selector(hassState) : hassState),
}));
vi.mock('@/hooks/useSafeEntity', () => ({ useSafeEntity: (id: string) => entities[id] ?? null }));
vi.mock('@/context/WidgetConfigContext', () => ({ useWidgetConfig: () => ({ getWidgetConfig: () => config }) }));
vi.mock('@/components/layout/DashboardGrid', () => ({ useWidgetId: () => 'w1' }));
vi.mock('@/hooks/useSoundFeedback', () => ({ useSoundFeedback: () => vi.fn() }));

import { MediaPlayerCard } from './MediaPlayerCard';

describe('MediaPlayerCard', () => {
  beforeEach(() => {
    for (const k of Object.keys(entities)) delete entities[k];
    entities['media_player.salon_2'] = mass('Salon', 'idle', 'Believer');
    entities['media_player.cuisine'] = mass('Cuisine', 'playing', 'Thunder');
  });

  it('montre le lecteur choisi', () => {
    config = { type: 'media_player', entityId: 'media_player.salon_2' };
    render(<MediaPlayerCard />);
    expect(screen.getByText('Believer')).toBeInTheDocument();
  });

  it("en automatique, suit l'enceinte Music Assistant qui joue, quelle qu'elle soit", () => {
    config = { type: 'media_player', source: 'music_assistant', entityId: 'media_player.salon_2', name: 'Nom fixé' };
    render(<MediaPlayerCard />);
    expect(screen.getByText('Thunder')).toBeInTheDocument();
    // Le nom suit l'enceinte du moment, pas un nom fixé dans la config.
    expect(screen.getByText('Cuisine')).toBeInTheDocument();
    expect(screen.queryByText('Nom fixé')).not.toBeInTheDocument();
  });
});

describe('barre de progression (#91)', () => {
  const start = Date.parse('2026-12-23T10:00:00Z');
  const percent = (container: HTMLElement) => parseFloat(container.querySelector<HTMLElement>('.duration-1000')!.style.width);
  const player = (state: string) => ({
    state,
    attributes: {
      media_title: 'Thunder',
      media_position: 40,
      media_duration: 200,
      media_position_updated_at: new Date(start).toISOString(),
    },
  });

  beforeEach(() => {
    vi.useFakeTimers({ now: start });
    config = { type: 'media_player', entityId: 'media_player.cuisine' };
  });
  afterEach(() => vi.useRealTimers());

  it('gagne 10 s en 10 s de lecture, sans autre changement du lecteur', () => {
    entities['media_player.cuisine'] = player('playing');
    const { container } = render(<MediaPlayerCard />);
    expect(percent(container)).toBe(20);
    act(() => vi.advanceTimersByTime(10_000));
    expect(percent(container)).toBe(25);
  });

  it('ne bouge pas en pause', () => {
    entities['media_player.cuisine'] = player('paused');
    const { container } = render(<MediaPlayerCard />);
    act(() => vi.advanceTimersByTime(120_000));
    expect(percent(container)).toBe(20);
  });
});
