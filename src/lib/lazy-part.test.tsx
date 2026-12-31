import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { lazyPart } from './lazy-part';

describe('lazyPart', () => {
  it('ne télécharge rien avant la première ouverture, puis reste monté', async () => {
    const load = vi.fn(async () => ({ open }: { open: boolean }) => <p>{open ? 'ouvert' : 'fermé'}</p>);
    const Part = lazyPart(load);
    const { rerender } = render(<Part open={false} />);
    expect(load).not.toHaveBeenCalled();
    rerender(<Part open />);
    expect(await screen.findByText('ouvert')).toBeInTheDocument();
    rerender(<Part open={false} />);
    expect(screen.getByText('fermé')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  });
});
