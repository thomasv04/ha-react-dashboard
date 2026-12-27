import { renderHook, act, cleanup } from '@testing-library/react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { useDropdownPortal } from './useDropdownPortal';

/** Un déclencheur de 30 px de haut, dont le haut est à `top`. */
const trigger = (top: number) =>
  Object.assign(document.body.appendChild(document.createElement('button')), {
    getBoundingClientRect: () => ({ top, bottom: top + 30, left: 100, width: 200 }) as DOMRect,
  });

describe('useDropdownPortal', () => {
  // Le démontage rend le focus au champ : les champs partent aussi, pour que le test suivant parte de zéro.
  afterEach(() => {
    cleanup();
    document.body.replaceChildren();
  });

  it('opens below its trigger when there is room', () => {
    const { result } = renderHook(() => useDropdownPortal<HTMLElement>());
    result.current.triggerRef.current = trigger(100);
    act(() => result.current.show());

    expect(result.current.open).toBe(true);
    expect(result.current.dropStyle).toMatchObject({ top: 134, left: 100, width: 200 });
    expect(result.current.dropStyle.bottom).toBeUndefined();
  });

  it('opens upward near the bottom of the screen, where it would be cut off', () => {
    const { result } = renderHook(() => useDropdownPortal<HTMLElement>());
    result.current.triggerRef.current = trigger(window.innerHeight - 60);
    act(() => result.current.show());

    expect(result.current.dropStyle).toMatchObject({ bottom: 64 });
    expect(result.current.dropStyle.top).toBeUndefined();
  });

  it('stays open when shown twice — safe in a StrictMode effect', () => {
    const { result } = renderHook(() => useDropdownPortal<HTMLElement>());
    result.current.triggerRef.current = trigger(100);
    act(() => {
      result.current.show();
      result.current.show();
    });
    expect(result.current.open).toBe(true);
  });

  it('closes on scroll only when its field has moved', () => {
    const { result } = renderHook(() => useDropdownPortal<HTMLElement>());
    const field = trigger(100);
    result.current.triggerRef.current = field;
    act(() => result.current.show());

    act(() => void window.dispatchEvent(new Event('scroll')));
    expect(result.current.open).toBe(true);

    field.getBoundingClientRect = () => ({ top: 60, bottom: 90, left: 100, width: 200 }) as DOMRect;
    act(() => void window.dispatchEvent(new Event('scroll')));
    expect(result.current.open).toBe(false);
  });

  it('closes on Escape without closing the dialog around it, and gives the focus back', () => {
    const onWindow = vi.fn();
    window.addEventListener('keydown', onWindow);
    const { result } = renderHook(() => useDropdownPortal<HTMLElement>());
    const field = trigger(100);
    result.current.triggerRef.current = field;
    act(() => result.current.show());
    act(() => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    window.removeEventListener('keydown', onWindow);

    expect(result.current.open).toBe(false);
    expect(onWindow).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field);
  });
});
