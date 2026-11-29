import { useEffect, useRef } from 'react';
import { useHass, useUser } from '@hakit/core';

const RETRY_MS = 10_000;
const MAX_RETRIES = 30;

/**
 * Écoute un événement `ha_dashboard_*`.
 *
 * Home Assistant refuse `subscribe_events` sur un événement personnalisé à un
 * compte non administrateur : il passe par la commande de l'intégration
 * `ha_react_dashboard`, qui le relaie. Sans elle (add-on seul), il ne reçoit rien.
 */
export function useHAEvent<T>(eventType: string, handler: (data: T) => void) {
  const connection = useHass(s => s.connection);
  const user = useUser();
  const isAdmin = user?.is_admin;

  // Ref stable : le handler change à chaque rendu, l'abonnement non.
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    // Tant que le compte n'est pas connu, on ne sait pas quelle voie prendre.
    if (!connection || isAdmin === undefined) return;

    const callback = (event: { data: T }) => handlerRef.current(event.data);
    let cancelled = false;
    let unsubscribe: (() => unknown) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let retries = 0;

    const subscribe = () => {
      const current = ++attempt;
      clearTimeout(timer);
      const pending = isAdmin
        ? connection.subscribeEvents(callback, eventType)
        : // `resubscribe: false` : on se réabonne nous-mêmes, pour pouvoir réessayer.
          connection.subscribeMessage(callback, { type: 'ha_react_dashboard/subscribe', event_type: eventType }, { resubscribe: false });
      pending.then(
        unsub => {
          if (cancelled || current !== attempt) unsub();
          else {
            unsubscribe = unsub;
            retries = 0;
          }
        },
        () => {
          // Après un redémarrage de HA, la connexion peut revenir avant l'intégration.
          if (!cancelled && current === attempt && retries++ < MAX_RETRIES) timer = setTimeout(subscribe, RETRY_MS);
        }
      );
    };

    // À la reconnexion, l'ancien abonnement est déjà mort côté serveur.
    const resubscribe = () => {
      unsubscribe = undefined;
      retries = 0;
      subscribe();
    };

    subscribe();
    // Un administrateur est réabonné par la bibliothèque.
    if (!isAdmin) connection.addEventListener('ready', resubscribe);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (!isAdmin) connection.removeEventListener('ready', resubscribe);
      unsubscribe?.();
    };
  }, [connection, eventType, isAdmin]);
}
