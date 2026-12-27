import React from 'react';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { vi, test, expect } from 'vitest';

vi.mock('@/i18n', () => ({
  useI18n: () => ({
    t: (k: string) => {
      const map: Record<string, string> = {
        'widgets.alarm.disarmed': 'Désarmé',
        'widgets.alarm.disarm': 'Désarmer',
        'widgets.alarm.arm_home': 'Armé domicile',
        'widgets.alarm.arm_away': 'Armé absent',
        'widgets.alarm.arm_night': 'Armé nuit',
        'widgets.alarm.pending': 'En attente',
        'widgets.alarm.triggered': 'Alarme déclenchée',
      };
      return map[k] ?? k;
    },
    tArray: () => [],
  }),
}));

// `motion` en Proxy : lister div/button à la main cassait dès que la card
// utilisait un autre élément animé (`motion.circle` pour l'anneau d'état).
// Ici, `motion.<n'importe quoi>` rend l'élément DOM correspondant.
vi.mock('framer-motion', () => ({
  motion: new Proxy({} as Record<string, unknown>, {
    get:
      (_t, tag: string) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ({ children, ...props }: any) =>
        React.createElement(tag, props, children),
  }),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  AnimatePresence: ({ children }: any) => <>{children}</>,
}));

// Mock partiel à partir du module réel : la liste d'icônes écrite à la main
// cassait dès qu'un module du graphe en importait une de plus (le manifeste
// d'un widget, par exemple), et vitest valide les exports nommés — un Proxy ne
// suffit donc pas.
vi.mock('lucide-react', async importOriginal => {
  const actual = await importOriginal<typeof import('lucide-react')>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const Stub = (p: any) => <span {...p} />;
  return { ...actual, ShieldCheck: Stub, ShieldAlert: Stub, ShieldOff: Stub, Delete: Stub, ChevronDown: Stub };
});

// La card lit sa config par le contexte ; le test la rend hors provider.
vi.mock('@/context/WidgetConfigContext', () => ({
  useWidgetConfig: vi.fn(() => ({ getWidgetConfig: () => undefined })),
}));

const mockCallService = vi.fn();
vi.mock('@hakit/core', () => ({
  // Le bouchon doit appliquer le sélecteur : le code de production passe
  // `useHass(s => s.helpers)` pour ne pas s'abonner au store entier.
  useHass: (selector?: (s: { helpers: { callService: typeof mockCallService } }) => unknown) => {
    const state = { helpers: { callService: mockCallService } };
    return typeof selector === 'function' ? selector(state) : state;
  },
}));

// `attributes` toujours présent : c'est le contrat de `useSafeEntity`, qui
// normalise à `{}`. Le bouchon doit refléter ce contrat, sinon il teste une
// forme d'entité qui n'existe pas à l'exécution.
vi.mock('@/hooks/useSafeEntity', () => ({
  useSafeEntity: vi.fn(() => ({ state: 'disarmed', attributes: {} })),
}));

import { useSafeEntity } from '@/hooks/useSafeEntity';
import { AlarmCard, AlarmModeModal } from './AlarmCard';

test('dit quoi faire quand l’alarme est introuvable', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (useSafeEntity as any).mockImplementationOnce(() => null);
  render(<AlarmCard />);
  expect(screen.getByTitle(/common\.missingEntityHint/)).toBeTruthy();
});

test('shows state label and numpad, handles code input and disarm', () => {
  render(<AlarmCard />);

  // initial label from mocked state 'disarmed'
  expect(screen.getByText('Désarmé')).toBeDefined();

  // expand the keypad: first button is the chevron
  const buttons = screen.getAllByRole('button');
  expect(buttons.length).toBeGreaterThan(0);
  fireEvent.click(buttons[0]);

  // press 1,2,3
  fireEvent.click(screen.getByText('1'));
  fireEvent.click(screen.getByText('2'));
  fireEvent.click(screen.getByText('3'));

  // masked code should show 3 bullets
  expect(screen.getByText('•••')).toBeDefined();

  // press backspace (⌫)
  // deux boutons effacent : celui du champ et la touche du pavé — le premier suffit
  fireEvent.click(screen.getAllByLabelText('widgets.alarm.backspace')[0]);
  expect(screen.getByText('••')).toBeDefined();

  // disarm
  // « Désarmer » apparaît sur la pastille de mode et sur le bouton de
  // confirmation ; c'est le dernier (la confirmation) qui déclenche l'appel.
  const disarms = screen.getAllByText('Désarmer');
  fireEvent.click(disarms[disarms.length - 1]);

  expect(mockCallService).toHaveBeenCalled();
  expect(mockCallService).toHaveBeenCalledWith(expect.objectContaining({ service: 'alarm_disarm', serviceData: { code: '12' } }));
});

test('fermer le clavier efface le code saisi', () => {
  render(<AlarmCard />);
  fireEvent.click(screen.getAllByRole('button')[0]);
  fireEvent.click(screen.getByText('1'));
  fireEvent.click(screen.getByText('2'));
  expect(screen.getByText('••')).toBeDefined();

  fireEvent.click(screen.getByLabelText('common.close'));
  fireEvent.click(screen.getAllByRole('button')[0]);
  expect(screen.getByText('widgets.alarm.pinPlaceholder')).toBeDefined();
});

test('un code commencé puis abandonné s’efface seul', () => {
  vi.useFakeTimers();
  try {
    render(<AlarmCard />);
    fireEvent.click(screen.getAllByRole('button')[0]);
    fireEvent.click(screen.getByText('1'));
    act(() => void vi.advanceTimersByTime(20_000));
    // Une touche de plus relance le délai.
    fireEvent.click(screen.getByText('2'));
    act(() => void vi.advanceTimersByTime(20_000));
    expect(screen.getByText('••')).toBeDefined();

    act(() => void vi.advanceTimersByTime(10_000));
    expect(screen.getByText('widgets.alarm.pinPlaceholder')).toBeDefined();
  } finally {
    vi.useRealTimers();
  }
});

test('sur deux rangées, la card garde ses boutons de mode', () => {
  // jsdom ne mesure rien : on donne à la card la taille d'une tuile 3 × 2.
  const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 320, height: 176 } as DOMRect);
  try {
    render(<AlarmCard />);
    for (const name of ['Désarmer', 'widgets.alarm.modeHome', 'widgets.alarm.modeAway', 'widgets.alarm.modeNight']) {
      expect(screen.getByRole('button', { name })).toBeDefined();
    }
    fireEvent.click(screen.getByRole('button', { name: 'widgets.alarm.modeNight' }));
    expect(screen.getByRole('dialog')).toBeDefined();
  } finally {
    rect.mockRestore();
  }
});

test('the mode window of an alarm offers only the modes the alarm supports', () => {
  // ARM_HOME | ARM_NIGHT : ni absent, ni vacances. Dernier test du fichier : le bouchon peut rester.
  vi.mocked(useSafeEntity).mockReturnValue({ state: 'disarmed', attributes: { supported_features: 5 } } as never);
  render(<AlarmModeModal entityId='alarm_control_panel.maison' open onClose={() => {}} />);
  expect(screen.getByRole('button', { name: 'widgets.alarm.modeNight' })).toBeDefined();
  expect(screen.queryByText('widgets.alarm.modeAway')).toBeNull();
});

test('déclenchée, la card dit ce qui l’a déclenchée et offre le pavé complet', () => {
  vi.mocked(useSafeEntity).mockImplementation(
    (id: string) =>
      (id === 'binary_sensor.porte_fenetre'
        ? { state: 'on', attributes: { friendly_name: 'Porte-fenêtre salon' } }
        : {
            state: 'triggered',
            last_changed: new Date().toISOString(),
            attributes: { open_sensors: { 'binary_sensor.porte_fenetre': 'on' } },
          }) as never
  );
  mockCallService.mockClear();
  render(<AlarmCard />);

  expect(screen.getByText('widgets.alarm.intrusion')).toBeDefined();
  expect(screen.getByText('Porte-fenêtre salon · widgets.sensor.justNow')).toBeDefined();
  // Le pavé est dans la card, et complet : le 0 et la validation n'y manquent pas.
  for (const k of ['1', '2', '3', '4']) fireEvent.click(screen.getByRole('button', { name: k }));
  expect(screen.getByRole('button', { name: '0' })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Désarmer' }));
  expect(mockCallService).toHaveBeenCalledWith(expect.objectContaining({ service: 'alarm_disarm', serviceData: { code: '1234' } }));
  vi.mocked(useSafeEntity).mockReset();
});
