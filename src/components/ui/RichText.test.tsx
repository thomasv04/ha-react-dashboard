import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { RichText } from './RichText';

describe('RichText', () => {
  it('assainit le HTML', async () => {
    const { container } = render(<RichText type='html' value='<b>gras</b><img src=x onerror="alert(1)"><script>1</script>' />);
    expect(await screen.findByText('gras')).toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/onerror|<script/);
  });
});
