import { useEffect } from 'react';
import { usePages } from '@/context/PageContext';
import { useIsPhone } from '@/hooks/useIsMobile';

/**
 * Synchronise la page active avec le hash de l'URL.
 * - Au montage : lit le hash pour naviguer vers la bonne page
 * - Quand la page change : met à jour le hash
 * - Écoute les changements de hash (bouton back du navigateur)
 */
export function usePageRouting() {
  // La page où l'on a navigué, pas celle que montre l'écran de veille : la
  // veille ne réécrit pas l'URL, et le retour de `hashchange` ne l'y fige pas.
  const { navigatedPageId: currentPageId, setCurrentPage, pages } = usePages();
  const phone = useIsPhone();

  // Lire la page depuis le hash au montage
  useEffect(() => {
    const hash = window.location.hash.slice(1); // #lumieres → "lumieres"
    if (hash && pages.some(p => p.id === hash)) {
      setCurrentPage(hash);
    }
    // Au montage seulement : c'est le lien d'entrée qui décide de la page.
    // Rejouer sur `pages` ramènerait l'utilisateur au hash à chaque
    // rechargement de la liste, en écrasant sa navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mettre à jour le hash quand la page change
  useEffect(() => {
    if (currentPageId !== 'home') {
      // Téléphone : le retour passe par les onglets (`useBackClose`). Une entrée d'historique de plus
      // émettrait un `popstate` sans état, qui refermerait l'onglet qu'on vient d'ouvrir.
      if (phone) history.replaceState(history.state, '', `#${currentPageId}`);
      else window.location.hash = currentPageId;
    } else {
      // Supprimer le hash pour la page d'accueil
      // L'état reste : il porte les écrans ouverts (`useBackClose`) et celui de Home Assistant.
      history.replaceState(history.state, '', window.location.pathname + window.location.search);
    }
  }, [currentPageId, phone]);

  // Écouter les changements de hash (bouton back du navigateur)
  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash.slice(1);
      if (hash && pages.some(p => p.id === hash)) {
        setCurrentPage(hash);
      } else {
        setCurrentPage('home');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [pages, setCurrentPage]);
}
