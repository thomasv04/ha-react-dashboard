import { expect, it } from 'vitest';
import { revealClippedText } from './useFullTextTitle';

function name(width: number, title = '') {
  const el = document.createElement('div');
  el.textContent = 'Capteur de température de la chambre';
  el.style.textOverflow = 'ellipsis';
  if (title) el.title = title;
  Object.defineProperties(el, { scrollWidth: { value: width, configurable: true }, clientWidth: { value: 100 } });
  document.body.append(el);
  return el;
}

it('montre le nom entier seulement quand il est raccourci', () => {
  const el = name(240);
  revealClippedText([el, document.body]);
  expect(el.title).toBe('Capteur de température de la chambre');

  // La tuile s'élargit : la bulle n'a plus lieu d'être.
  Object.defineProperty(el, 'scrollWidth', { value: 100 });
  revealClippedText([el, document.body]);
  expect(el.hasAttribute('title')).toBe(false);
});

it('laisse un titre écrit par la card', () => {
  const el = name(240, 'Ouvrir');
  revealClippedText([el]);
  expect(el.title).toBe('Ouvrir');
});
