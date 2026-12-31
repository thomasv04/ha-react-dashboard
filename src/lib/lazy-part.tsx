import { lazy, Suspense, useState, type ComponentType } from 'react';
import { WidgetErrorBoundary } from '@/components/ui/WidgetErrorBoundary';

/**
 * Un écran secondaire qui ne se télécharge qu'à sa première ouverture.
 *
 * Avec une prop `open`, rien n'est demandé tant qu'elle est fausse ; ensuite
 * l'écran reste monté, pour jouer sa fermeture. Un téléchargement manqué
 * n'emporte que cet écran.
 */
export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  const Part = lazy(() => load().then(component => ({ default: component as ComponentType<object> })));
  return function LazyPart(props: P) {
    const open = (props as { open?: boolean }).open !== false;
    const [wanted, setWanted] = useState(open);
    if (open && !wanted) setWanted(true);
    if (!wanted) return null;
    return (
      <WidgetErrorBoundary messageKey='common.panelUnavailable'>
        <Suspense fallback={null}>
          <Part {...props} />
        </Suspense>
      </WidgetErrorBoundary>
    );
  };
}
