import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useBackClose } from './useBackClose';

vi.mock('@/hooks/useIsMobile', () => ({ useIsPhone: () => true }));

const back = () => act(() => history.back());

describe('useBackClose', () => {
  it('le retour ferme le dernier écran ouvert, puis le précédent', async () => {
    const start = history.length;
    const closeRoom = vi.fn();
    const closeSheet = vi.fn();
    const room = renderHook(({ open }) => useBackClose(open, closeRoom), { initialProps: { open: true } });
    const sheet = renderHook(({ open }) => useBackClose(open, closeSheet), { initialProps: { open: true } });
    expect(history.length).toBe(start + 2);

    back();
    await waitFor(() => expect(closeSheet).toHaveBeenCalledTimes(1));
    expect(closeRoom).not.toHaveBeenCalled();
    sheet.rerender({ open: false });

    back();
    await waitFor(() => expect(closeRoom).toHaveBeenCalledTimes(1));
    room.rerender({ open: false });
  });

  it('fermé par un bouton, l’écran retire son entrée et garde l’état de Home Assistant', async () => {
    history.replaceState({ root: true }, '');
    const onClose = vi.fn();
    const { rerender } = renderHook(({ open }) => useBackClose(open, onClose), { initialProps: { open: true } });
    expect(history.state).toMatchObject({ root: true, hrdBack: 1 });

    rerender({ open: false });
    await waitFor(() => expect(history.state).toEqual({ root: true }));
    expect(onClose).not.toHaveBeenCalled();
  });
});
