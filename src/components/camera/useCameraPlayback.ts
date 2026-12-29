import { useRef, useState } from 'react';
import { useFormats } from '@/hooks/useFormats';
import type { FrigateEvent } from '@/lib/frigate';

/**
 * Ce qu'une caméra montre : le direct, le clip d'un événement, ou
 * l'enregistrement continu depuis une heure choisie sur la frise. Partagé par
 * l'écran du téléphone, la page Caméras et la fiche d'une caméra.
 *
 * `events` : ceux de la caméra affichée, du plus récent au plus ancien.
 */
export function useCameraPlayback(events: FrigateEvent[], now: number, initialEventId: string | null = null) {
  // `null` : le direct.
  const [selectedId, setSelectedId] = useState<string | null>(initialEventId);
  const index = events.findIndex(e => e.id === selectedId);
  const selected = index >= 0 ? events[index] : undefined;

  const { formatTime, formatDate } = useFormats();
  const videoRef = useRef<HTMLVideoElement>(null);
  const clockRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [position, setPosition] = useState(0);
  // La durée du clip, pour sa barre de progression.
  const [duration, setDuration] = useState(0);
  // Les clips et l'enregistrement partent muets (lecture automatique) : la sonnette se réécoute d'un appui.
  const [muted, setMuted] = useState(true);
  // L'enregistrement continu lu depuis cet instant (secondes) ; `null` hors enregistrement.
  const [at, setAt] = useState<number | null>(null);
  // Le direct arrêté sur une capture. Tout autre choix, le retour au direct compris, la quitte.
  const [image, setImage] = useState(false);
  const select = (id: string | null) => {
    setImage(false);
    setSelectedId(id);
    setAt(null);
    setPosition(0);
    setDuration(0);
    setPaused(false);
  };
  const showImage = () => {
    select(null);
    setImage(true);
  };
  // Lâchée à moins de 30 s de maintenant, la frise revient au direct.
  const scrub = (time: number) => {
    if (time * 1000 > now - 30_000) return select(null);
    select(null);
    setAt(time);
  };
  // Précédent : plus ancien ; suivant : plus récent, puis le direct. Depuis l'enregistrement : les
  // événements de part et d'autre de l'heure lue.
  const older = selected ? events[index + 1] : at !== null ? events.find(e => e.start_time < at) : events[0];
  const newer = selected
    ? index > 0
      ? events[index - 1].id
      : null
    : at !== null
      ? (events.filter(e => e.start_time > at).at(-1)?.id ?? null)
      : undefined;

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  };

  /** La date et l'heure en grand sur l'image pendant qu'on fait défiler la frise. Hors de React, à chaque pixel. */
  const aim = (time: number | null) => {
    const clock = clockRef.current;
    if (!clock) return;
    clock.hidden = time === null;
    if (time === null) return;
    const date = new Date(time * 1000);
    clock.dataset.date = formatDate(date);
    clock.dataset.time = formatTime(date);
  };

  return {
    selected,
    selectedId,
    at,
    image,
    live: !selected && at === null,
    // Un événement sans clip (enregistrement coupé dans Frigate) n'a que sa photo : rien à lire.
    noVideo: !!selected && !selected.has_clip,
    older,
    newer,
    select,
    showImage,
    scrub,
    videoRef,
    clockRef,
    aim,
    paused,
    setPaused,
    position,
    setPosition,
    duration,
    setDuration,
    muted,
    setMuted,
    togglePlay,
    // À la suite : le clip fini, le suivant plus récent démarre — revoir une matinée d'un geste.
    playNext: () => index > 0 && select(events[index - 1].id),
  };
}

export type CameraPlayback = ReturnType<typeof useCameraPlayback>;
