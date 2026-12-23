import { render, screen, fireEvent } from '@testing-library/react';
import { vi, test, expect, beforeEach } from 'vitest';

const sizeMock = vi.hoisted(() => ({ current: { w: 'lg', h: 'tall', compact: false, squat: false } }));
vi.mock('@/hooks/useWidgetSize', () => ({ useWidgetSize: () => sizeMock.current }));

const lockState = vi.hoisted(() => ({ current: 'locked' }));
const callServiceMock = vi.hoisted(() => vi.fn());
const features = vi.hoisted(() => ({ current: 0 }));
const confirmUnlock = vi.hoisted(() => ({ current: false }));

vi.mock('@/context/WidgetConfigContext', () => ({
  useWidgetConfig: () => ({ getWidgetConfig: () => ({ entityId: 'lock.front_door', confirmUnlock: confirmUnlock.current }) }),
}));
vi.mock('@/components/layout/DashboardGrid', () => ({ useWidgetId: () => 'lock' }));
vi.mock('@/hooks/useSoundFeedback', () => ({ useSoundFeedback: () => vi.fn() }));
vi.mock('@/hooks/useSafeEntity', () => ({
  useSafeEntity: () => ({
    state: lockState.current,
    attributes: { friendly_name: "Porte d'entrée", supported_features: features.current },
  }),
}));
vi.mock('@hakit/core', () => ({
  useHass: (selector: (s: { helpers: { callService: typeof callServiceMock } }) => unknown) =>
    selector({ helpers: { callService: callServiceMock } }),
}));

import { LockCard } from './LockCard';

beforeEach(() => {
  callServiceMock.mockClear();
  lockState.current = 'locked';
  features.current = 0;
  confirmUnlock.current = false;
  sizeMock.current = { w: 'lg', h: 'tall', compact: false, squat: false };
});

test('en grande case, le bouton rond déverrouille une serrure verrouillée', () => {
  render(<LockCard />);
  fireEvent.click(screen.getByRole('button', { name: 'widgets.lock.tapToUnlock' }));
  expect(callServiceMock).toHaveBeenCalledWith({ domain: 'lock', service: 'unlock', target: { entity_id: 'lock.front_door' } });
});

test('en grande case, le bouton rond verrouille une serrure déverrouillée', () => {
  lockState.current = 'unlocked';
  render(<LockCard />);
  fireEvent.click(screen.getByRole('button', { name: 'widgets.lock.tapToLock' }));
  expect(callServiceMock).toHaveBeenCalledWith({ domain: 'lock', service: 'lock', target: { entity_id: 'lock.front_door' } });
});

test('une serrure bloquée n’invite pas à toucher : le bouton porte l’état', () => {
  lockState.current = 'jammed';
  render(<LockCard />);
  expect(screen.getByRole('button', { name: 'widgets.lock.jammed' })).toBeDefined();
  expect(screen.queryByText('widgets.lock.tapToUnlock')).toBeNull();
});

test('en case basse, la tuile compacte garde son appui et n’a pas de bouton rond', () => {
  sizeMock.current = { w: 'lg', h: 'short', compact: false, squat: false };
  render(<LockCard />);
  expect(screen.queryByText('widgets.lock.tapToUnlock')).toBeNull();
  fireEvent.click(screen.getByRole('button', { pressed: true }));
  expect(callServiceMock).toHaveBeenCalledWith({ domain: 'lock', service: 'unlock', target: { entity_id: 'lock.front_door' } });
});

test('la tuile compacte a son menu ⋮ en bas à droite, qui ouvre les actions en grand', () => {
  sizeMock.current = { w: 'lg', h: 'short', compact: true, squat: false };
  features.current = 1; // OPEN : le pêne peut être escamoté
  render(<LockCard />);

  fireEvent.click(screen.getByRole('button', { name: 'widgets.lock.more' }));
  expect(screen.getByText('widgets.lock.unlockAction')).toBeDefined();

  fireEvent.click(screen.getByText('widgets.lock.openDoor'));
  expect(callServiceMock).toHaveBeenCalledWith({ domain: 'lock', service: 'open', target: { entity_id: 'lock.front_door' } });
});

test('sur une seule rangée, pas de menu ⋮ : la place manque', () => {
  sizeMock.current = { w: 'lg', h: 'squat', compact: true, squat: true };
  render(<LockCard />);
  expect(screen.queryByRole('button', { name: 'widgets.lock.more' })).toBeNull();
});

test('« Ouvrir » demande la même confirmation que le déverrouillage', () => {
  confirmUnlock.current = true;
  features.current = 1;
  render(<LockCard />);

  fireEvent.click(screen.getByText('widgets.lock.openAction'));
  expect(callServiceMock).not.toHaveBeenCalled();

  fireEvent.click(screen.getByText('common.confirm'));
  expect(callServiceMock).toHaveBeenCalledTimes(1);
  expect(callServiceMock).toHaveBeenCalledWith({ domain: 'lock', service: 'open', target: { entity_id: 'lock.front_door' } });
});

test('une confirmation ne vaut que pour l’action demandée', () => {
  confirmUnlock.current = true;
  features.current = 1;
  render(<LockCard />);

  // « Déverrouiller » attend sa confirmation : « Ouvrir » doit demander la sienne.
  fireEvent.click(screen.getByRole('button', { name: 'widgets.lock.tapToUnlock' }));
  fireEvent.click(screen.getByText('widgets.lock.openAction'));
  expect(callServiceMock).not.toHaveBeenCalled();
});

test('dans la feuille, « Ouvrir la porte » se confirme et la feuille reste ouverte en attendant', () => {
  confirmUnlock.current = true;
  features.current = 1;
  sizeMock.current = { w: 'lg', h: 'short', compact: true, squat: false };
  render(<LockCard />);
  fireEvent.click(screen.getByRole('button', { name: 'widgets.lock.more' }));

  fireEvent.click(screen.getByText('widgets.lock.openDoor'));
  expect(callServiceMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('widgets.lock.confirmUnlock'));
  expect(callServiceMock).toHaveBeenCalledWith({ domain: 'lock', service: 'open', target: { entity_id: 'lock.front_door' } });
});
