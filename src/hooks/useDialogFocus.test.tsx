import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { useDialogFocus } from './useDialogFocus';

function Dialog({ onClose, autoFocus }: { onClose: () => void; autoFocus?: boolean }) {
  const ref = useDialogFocus();
  return (
    <div ref={ref} role='dialog' tabIndex={-1}>
      <button onClick={onClose}>fermer</button>
      <button disabled>inactif</button>
      <input aria-label='champ' autoFocus={autoFocus} />
    </div>
  );
}

function App({ autoFocus }: { autoFocus?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>ouvrir</button>
      {open && <Dialog onClose={() => setOpen(false)} autoFocus={autoFocus} />}
    </>
  );
}

const open = (autoFocus?: boolean) => {
  render(<App autoFocus={autoFocus} />);
  screen.getByText('ouvrir').focus();
  fireEvent.click(screen.getByText('ouvrir'));
};

describe('useDialogFocus', () => {
  it('entre dans la fenêtre, puis revient à ce qui l’a ouverte', () => {
    open();
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
    fireEvent.click(screen.getByText('fermer'));
    expect(document.activeElement).toBe(screen.getByText('ouvrir'));
  });

  it('laisse le focus au champ qui le prend de lui-même', () => {
    open(true);
    expect(document.activeElement).toBe(screen.getByLabelText('champ'));
  });

  it('fait tourner Tab dans la fenêtre', () => {
    open();
    screen.getByLabelText('champ').focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByText('fermer'));
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByLabelText('champ'));
  });
});
