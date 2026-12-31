import type { TourId } from './TourOverlay';

/**
 * Ce que le reste de l'application a besoin de connaître de l'accueil, de la
 * visite guidée et des nouveautés : leurs déclencheurs. À part de leurs écrans,
 * pour que les demander ne les télécharge pas au premier chargement.
 */

const TOUR_DONE_KEY = 'ha-dashboard-tour-done';
const ONBOARDING_DONE_KEY = 'ha-dashboard-onboarding-done';

export const START_TOUR_EVENT = 'ha-dashboard:start-tour';
export const SHOW_RELEASE_NOTES_EVENT = 'ha-dashboard:show-release-notes';
/** Relance l'accueil depuis l'aide, sur une installation déjà configurée. */
export const START_ONBOARDING_EVENT = 'ha-dashboard:start-onboarding';

/** Relancer un tour depuis n'importe où (bouton d'aide, réglages). */
export function startTour(id: TourId = 'basics') {
  window.dispatchEvent(new CustomEvent(START_TOUR_EVENT, { detail: id }));
}

export function hasSeenTour(): boolean {
  try {
    return localStorage.getItem(TOUR_DONE_KEY) === 'true';
  } catch {
    return true; // pas de stockage → ne pas harceler à chaque chargement
  }
}

export function markTourSeen() {
  try {
    localStorage.setItem(TOUR_DONE_KEY, 'true');
  } catch {
    // ignore
  }
}

/** Rouvrir les nouveautés à la demande (bouton de l'aide). */
export function showReleaseNotes() {
  window.dispatchEvent(new Event(SHOW_RELEASE_NOTES_EVENT));
}

export function hasDoneOnboarding(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_DONE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markOnboardingDone() {
  try {
    localStorage.setItem(ONBOARDING_DONE_KEY, 'true');
  } catch {
    // Stockage refusé : l'accueil reviendra, sans autre conséquence.
  }
}
