import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useRef, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { useDialogFocus } from './useDialogFocus';

function Dialog({ onClose, field }: { onClose: () => void; field?: boolean }) {
  const ref = useDialogFocus();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (field) input.current?.focus();
  }, [field]);
  return (
    <div ref={ref} role='dialog' tabIndex={-1}>
      <button onClick={onClose}>fermer</button>
      <button disabled>inactif</button>
      <input aria-label='champ' ref={input} />
    </div>
  );
}

function App({ field, gone }: { field?: boolean; gone?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button data-focus-return>lanceur</button>
      {!gone && <button onClick={() => setOpen(true)}>ouvrir</button>}
      {open && <Dialog onClose={() => setOpen(false)} field={field} />}
    </>
  );
}

const open = (props: { field?: boolean } = {}) => {
  const view = render(<App {...props} />);
  screen.getByText('ouvrir').focus();
  fireEvent.click(screen.getByText('ouvrir'));
  return view;
};

describe('useDialogFocus', () => {
  it('entre dans la fenêtre, puis revient à ce qui l’a ouverte', () => {
    open();
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
    fireEvent.click(screen.getByText('fermer'));
    expect(document.activeElement).toBe(screen.getByText('ouvrir'));
  });

  it('laisse le focus au champ qui le prend, et le rend quand même à la fermeture', () => {
    open({ field: true });
    expect(document.activeElement).toBe(screen.getByLabelText('champ'));
    fireEvent.click(screen.getByText('fermer'));
    expect(document.activeElement).toBe(screen.getByText('ouvrir'));
  });

  it('revient au lanceur quand l’entrée qui l’a ouverte a disparu', () => {
    // Le lanceur se referme juste après avoir ouvert la fenêtre.
    open().rerender(<App gone />);
    fireEvent.click(screen.getByText('fermer'));
    expect(document.activeElement).toBe(screen.getByText('lanceur'));
  });

  it('revient au lanceur quand l’entrée disparaît juste après la fermeture', async () => {
    const Closing = ({ sheet = true }: { sheet?: boolean }) => {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button data-focus-return>lanceur</button>
          {sheet && (
            <div role='dialog' aria-label='apps'>
              <button onClick={() => setOpen(true)}>ouvrir</button>
            </div>
          )}
          {open && <Dialog onClose={() => setOpen(false)} />}
        </>
      );
    };
    const view = render(<Closing />);
    screen.getByText('ouvrir').focus();
    fireEvent.click(screen.getByText('ouvrir'));
    fireEvent.click(screen.getByText('fermer'));
    expect(document.activeElement).toBe(screen.getByText('ouvrir'));
    view.rerender(<Closing sheet={false} />);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText('lanceur')));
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
