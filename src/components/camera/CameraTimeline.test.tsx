import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { timelineX } from '@/components/phone/camera-timeline';
import type { FrigateEvent } from '@/lib/frigate';
import { CameraTimeline } from './CameraTimeline';
import { CAMERA_HOURS } from './camera-window';

vi.mock('@/hooks/useFormats', () => ({
  useFormats: () => ({ formatTime: (d: Date) => d.toISOString().slice(11, 16) }),
}));

const NOW = Date.UTC(2026, 11, 25, 12, 0);
const ago = (min: number) => NOW / 1000 - min * 60;
const EVENTS: FrigateEvent[] = [
  { id: 'a', camera: 'sonnette', label: 'person', start_time: ago(10), has_clip: true },
  { id: 'b', camera: 'sonnette', label: 'car', start_time: ago(60), has_clip: true },
  { id: 'c', camera: 'sonnette', label: 'person', start_time: ago(300), has_clip: true },
];
const VIEW = 1000;

function setup(props: Partial<Parameters<typeof CameraTimeline>[0]> = {}) {
  const onSelect = vi.fn();
  const onScrub = vi.fn();
  render(
    <CameraTimeline
      wide
      events={EVENTS}
      now={NOW}
      selected={undefined}
      at={null}
      position={0}
      onSelect={onSelect}
      onScrub={onScrub}
      {...props}
    />
  );
  const strip = screen.getByRole('group', { name: 'layout.phone.cameras.timeline' });
  return { onSelect, onScrub, strip, blocks: [...strip.querySelectorAll('button')] };
}

describe('frise du grand écran', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(VIEW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('un clic sur un bloc ouvre son événement, « Direct » revient au direct', () => {
    const { onSelect, onScrub, blocks } = setup();
    fireEvent.click(blocks[1]);
    expect(onSelect).toHaveBeenLastCalledWith('b');
    fireEvent.click(screen.getByRole('button', { name: 'layout.phone.cameras.live' }));
    expect(onSelect).toHaveBeenLastCalledWith(null);
    expect(onScrub).not.toHaveBeenCalled();
  });

  it('un clic hors des blocs lit l’enregistrement à cette heure', () => {
    const { onScrub, strip } = setup();
    strip.scrollLeft = 0;
    fireEvent.click(strip, { clientX: timelineX(NOW - 1000 * 60 * 30, NOW, CAMERA_HOURS) });
    expect(onScrub).toHaveBeenCalledExactlyOnceWith(ago(30));
  });

  it('glisser lit l’heure du repère au lâcher, et le clic qui suit ne compte pas', () => {
    const { onScrub, onSelect, strip, blocks } = setup();
    strip.scrollLeft = 5000;
    fireEvent.pointerDown(strip, { pointerType: 'mouse', button: 0, clientX: 500 });
    fireEvent.pointerMove(strip, { pointerType: 'mouse', buttons: 1, clientX: 800 });
    expect(strip.scrollLeft).toBe(4700);
    expect(screen.getByTestId('timeline-marker')).toBeVisible();
    expect(onScrub).not.toHaveBeenCalled();
    fireEvent.pointerUp(strip, { pointerType: 'mouse', clientX: 800 });
    fireEvent.click(blocks[0]);
    expect(onScrub).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByTestId('timeline-marker')).not.toBeVisible();
    // Le clic d'après compte de nouveau.
    fireEvent.pointerDown(blocks[0], { pointerType: 'mouse', button: 0, clientX: 500 });
    fireEvent.pointerUp(blocks[0], { pointerType: 'mouse', clientX: 500 });
    fireEvent.click(blocks[0]);
    expect(onSelect).toHaveBeenCalledWith('a');
  });

  it.each([true, false])('pendant le geste, l’instant visé est annoncé, puis effacé (grand écran : %s)', wide => {
    const onAim = vi.fn();
    const { strip } = setup({ wide, onAim });
    const width = timelineX(NOW, NOW, CAMERA_HOURS);
    fireEvent.touchStart(strip);
    fireEvent.pointerDown(strip, { pointerType: 'touch' });
    // Le repère vise l'instant d'il y a deux heures : au téléphone, au milieu ; au grand écran, au prorata.
    const x = width - 120 * 20;
    strip.scrollLeft = wide ? (x * (width + 40 - VIEW)) / (width + 40) : x - VIEW / 2;
    fireEvent.scroll(strip);
    expect(Math.abs(onAim.mock.lastCall![0] - ago(120))).toBeLessThanOrEqual(1);
    act(() => void vi.advanceTimersByTime(400));
    expect(onAim).toHaveBeenLastCalledWith(null);
  });

  it('un événement montre sa photo, sauf si le suivant est trop près ; sans photo, l’icône reste', () => {
    const near = { id: 'd', camera: 'sonnette', label: 'car', start_time: ago(301), has_clip: true };
    const { blocks } = setup({ events: [...EVENTS, near] });
    const photos = blocks.map(b => b.querySelector('img'));
    expect(photos.map(p => p?.getAttribute('src')?.includes('/thumbnail.jpg') ?? false)).toEqual([true, true, true, false]);
    fireEvent.error(photos[0]!);
    expect(photos[0]).not.toBeVisible();
    expect(blocks[0].querySelector('svg')).toBeVisible();
  });

  it('un bouton lâché hors de la frise n’y laisse pas de geste en cours', () => {
    const { onScrub, strip } = setup();
    strip.scrollLeft = 5000;
    for (const slid of [0, 300]) {
      fireEvent.pointerDown(strip, { pointerType: 'mouse', button: 0, clientX: 500 });
      if (slid) fireEvent.pointerMove(strip, { pointerType: 'mouse', buttons: 1, clientX: 500 + slid });
      const left = strip.scrollLeft;
      // Lâché dehors : aucun `pointerup` ici, puis la souris revient, bouton levé.
      fireEvent.pointerMove(strip, { pointerType: 'mouse', buttons: 0, clientX: 900 });
      fireEvent.pointerMove(strip, { pointerType: 'mouse', buttons: 0, clientX: 950 });
      expect(strip.scrollLeft).toBe(left);
      expect(screen.getByTestId('timeline-marker')).not.toBeVisible();
    }
    expect(onScrub).not.toHaveBeenCalled();
  });

  it('une souris qui tremble reste un clic', () => {
    const { onSelect, blocks } = setup();
    fireEvent.pointerDown(blocks[0], { pointerType: 'mouse', button: 0, clientX: 500 });
    fireEvent.pointerMove(blocks[0], { pointerType: 'mouse', buttons: 1, clientX: 503 });
    fireEvent.pointerUp(blocks[0], { pointerType: 'mouse', clientX: 503 });
    fireEvent.click(blocks[0]);
    expect(onSelect).toHaveBeenCalledWith('a');
  });

  it.each([
    [false, 'smooth'],
    [true, 'auto'],
  ])('se recentre sur l’événement sans glisser quand les animations sont réduites (%s)', (reduced, behavior) => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduced-motion') }));
    const scrollTo = vi.fn();
    HTMLElement.prototype.scrollTo = scrollTo;
    setup({ wide: false, selected: EVENTS[1], at: EVENTS[1].start_time * 1000 });
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior }));
    vi.unstubAllGlobals();
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  });

  it('la molette parcourt la frise sans rien lancer', () => {
    const { onScrub, strip } = setup();
    strip.scrollLeft = 5000;
    // `false` : la page ne défile pas en même temps.
    expect(fireEvent.wheel(strip, { deltaY: -200 })).toBe(false);
    expect(strip.scrollLeft).toBe(4800);
    fireEvent.scroll(strip);
    act(() => vi.advanceTimersByTime(1000));
    expect(onScrub).not.toHaveBeenCalled();
  });

  it('au clavier : un seul bloc dans l’ordre de tabulation, les flèches et Début / Fin le déplacent', () => {
    const { strip, blocks } = setup();
    expect(blocks.map(b => b.tabIndex)).toEqual([0, -1, -1]);
    act(() => blocks[0].focus());
    fireEvent.keyDown(strip, { key: 'ArrowLeft' });
    expect(blocks[1]).toHaveFocus();
    expect(blocks.map(b => b.tabIndex)).toEqual([-1, 0, -1]);
    fireEvent.keyDown(strip, { key: 'Home' });
    expect(blocks[2]).toHaveFocus();
    fireEvent.keyDown(strip, { key: 'ArrowLeft' });
    expect(blocks[2]).toHaveFocus();
    fireEvent.keyDown(strip, { key: 'End' });
    expect(blocks[0]).toHaveFocus();
  });

  it('Page préc. et Page suiv. sautent de cinq minutes dans l’enregistrement', () => {
    const { onScrub, strip } = setup({ at: ago(30), position: 60 });
    fireEvent.keyDown(strip, { key: 'PageUp' });
    expect(onScrub).toHaveBeenLastCalledWith(ago(34));
    fireEvent.keyDown(strip, { key: 'PageDown' });
    expect(onScrub).toHaveBeenLastCalledWith(ago(24));
  });

  it('chaque bloc dit quoi et à quelle heure', () => {
    setup();
    expect(screen.getByRole('button', { name: /, 11:50$/ })).toBeInTheDocument();
  });

  it('au téléphone, ni le clavier ni un clic hors des blocs n’y changent rien', () => {
    const { onScrub, strip, blocks } = setup({ wide: false });
    fireEvent.click(strip, { clientX: 100 });
    fireEvent.keyDown(strip, { key: 'PageUp' });
    expect(onScrub).not.toHaveBeenCalled();
    expect(blocks.map(b => b.tabIndex)).toEqual([0, 0, 0]);
  });
});
