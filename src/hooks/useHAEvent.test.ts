import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const { connection, hass } = vi.hoisted(() => ({
  connection: {
    subscribeEvents: vi.fn(),
    subscribeMessage: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  },
  hass: { user: null as { is_admin: boolean; id?: string; name?: string } | null },
}));

vi.mock('@hakit/core', () => ({
  useHass: (selector: (s: { connection: typeof connection }) => unknown) => selector({ connection }),
  useUser: () => hass.user,
}));

import { useHAEvent } from './useHAEvent';

const mount = () => renderHook(() => useHAEvent('ha_dashboard_toast', () => {}));

describe('useHAEvent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    connection.subscribeEvents.mockResolvedValue(() => {});
    connection.subscribeMessage.mockResolvedValue(() => {});
  });
  afterEach(() => vi.useRealTimers());

  it('waits for the user before subscribing', () => {
    hass.user = null;
    mount();
    expect(connection.subscribeEvents).not.toHaveBeenCalled();
    expect(connection.subscribeMessage).not.toHaveBeenCalled();
  });

  it('ignores an event addressed to other accounts', () => {
    hass.user = { is_admin: true, id: 'abc', name: 'Tablette' };
    const handler = vi.fn();
    renderHook(() => useHAEvent('ha_dashboard_toast', handler));
    const [emit] = connection.subscribeEvents.mock.calls[0];
    for (const users of [undefined, '', ['tablette '], 'ABC', ['Paul'], []]) emit({ data: { users } });
    expect(handler.mock.calls.map(([data]) => data.users)).toEqual([undefined, '', ['tablette '], 'ABC']);
  });

  it('subscribes an admin to the event bus', () => {
    hass.user = { is_admin: true };
    mount();
    expect(connection.subscribeEvents).toHaveBeenCalledWith(expect.any(Function), 'ha_dashboard_toast');
    expect(connection.subscribeMessage).not.toHaveBeenCalled();
  });

  it('goes through the integration for a non-admin, retrying and resubscribing', async () => {
    hass.user = { is_admin: false };
    connection.subscribeMessage.mockRejectedValueOnce({ code: 'unknown_command' });
    mount();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(connection.subscribeEvents).not.toHaveBeenCalled();
    expect(connection.subscribeMessage).toHaveBeenCalledTimes(2);
    expect(connection.subscribeMessage).toHaveBeenLastCalledWith(
      expect.any(Function),
      { type: 'ha_react_dashboard/subscribe', event_type: 'ha_dashboard_toast' },
      { resubscribe: false }
    );

    const [, onReady] = connection.addEventListener.mock.calls[0];
    await act(async () => onReady());
    expect(connection.subscribeMessage).toHaveBeenCalledTimes(3);
  });
});
