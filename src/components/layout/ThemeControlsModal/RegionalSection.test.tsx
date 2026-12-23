import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const apiFetch = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => ({ ok: true, json: async () => ({ devices: 2 }) })));
const settings = {
  themeId: 'custom',
  accentColor: '#ff8800',
  importedTheme: { name: 'Mon thème' },
  perfSettings: {},
  autoTheme: {},
  soundSettings: {},
  regionalSettings: {},
  behaviourSettings: {},
  christmasSettings: {},
};

vi.mock('@/context/ThemeContext', () => ({ useTheme: () => settings }));
vi.mock('@/lib/api-base', () => ({ apiFetch }));

import { RegionalSection } from './RegionalSection';

it('« Appliquer à tous » envoie aussi la couleur d’accent et le thème importé', async () => {
  render(<RegionalSection />);
  fireEvent.click(screen.getByText('settings.regional_section.broadcastBtn'));
  fireEvent.click(screen.getByText('settings.regional_section.broadcastConfirmBtn'));

  await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1));
  expect(JSON.parse((apiFetch.mock.calls[0][1] as RequestInit).body as string)).toEqual({ data: settings });
});
