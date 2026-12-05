import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STREAM_GRACE_MS, useStreamActive } from './useStreamActive';

let report: (visible: boolean) => void = () => {};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
        report = visible => cb([{ isIntersecting: visible }]);
      }
      observe() {}
      disconnect() {}
    }
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useStreamActive', () => {
  it('garde le flux pendant une disparition brève, le coupe passé le délai', () => {
    const ref = { current: document.createElement('div') };
    const { result } = renderHook(() => useStreamActive(ref));

    act(() => report(true));
    expect(result.current).toBe(true);

    // Rotation, plein écran : le cadre sort un instant puis revient.
    act(() => report(false));
    act(() => vi.advanceTimersByTime(STREAM_GRACE_MS - 1_000));
    act(() => report(true));
    act(() => vi.advanceTimersByTime(STREAM_GRACE_MS));
    expect(result.current).toBe(true);

    act(() => report(false));
    act(() => vi.advanceTimersByTime(STREAM_GRACE_MS));
    expect(result.current).toBe(false);
  });

  it('désactivé, il coupe sans attendre', () => {
    const ref = { current: document.createElement('div') };
    const { result, rerender } = renderHook(({ on }) => useStreamActive(ref, on), { initialProps: { on: true } });
    act(() => report(true));
    rerender({ on: false });
    expect(result.current).toBe(false);
  });
});
