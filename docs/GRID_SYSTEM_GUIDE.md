# Panneaux et tuiles

Depuis la 4.0, une page n'est plus une grille libre en coordonnées : c'est une
suite de **panneaux**, côte à côte comme sur l'Echo Show.

## Le modèle

```ts
interface DashboardLayout {
  panels: LayoutPanel[];
}

interface LayoutPanel {
  id: string;
  title?: string;
  cols: number;     // largeur, en colonnes de la trame (2 à 12)
  below?: boolean;  // rangé sous le panneau précédent, dans sa colonne
  widgets: GridWidget[]; // dans l'ordre où ils se rangent
}

interface GridWidget {
  id: string;
  type: ManifestWidgetType;
  w: number; // colonnes
  h: number; // rangées
  disposition?: string;
  pos?: FloorplanPos; // page Plan uniquement
}
```

Pas de `x`/`y` : une tuile prend sa place d'après son rang, en `grid-auto-flow:
row dense`. Une seule disposition pour toutes les tailles d'écran ; sous 768 px
les panneaux s'empilent, et une tuile plus large que l'écran est ramenée à la
largeur disponible.

## La trame

Dans `src/lib/panel-grid.ts` : colonnes de 96 px, rangées de 80 px, gouttière de
16 px. Ce n'est plus un réglage. Quand l'écran est occupé au moins à moitié, ses
colonnes s'élargissent (du double au plus) pour le remplir ; quand il manque un peu
de place, elles se resserrent (80 px au moins) pour que tout tienne (`fillCol`). Les
colonnes de droite que rien n'occupe ne comptent pas (`usedCols`). Les tailles des manifestes
(`defaultSize.lg`, `minSize.lg`, `sizePresets.lg`) s'expriment dans cette trame.

## Les dispositions d'avant la 4.0

`toPanelLayout()` convertit au chargement (serveur, cache, écran de veille) :
la grille `lg` devient un panneau de 12 colonnes, dans l'ordre de lecture.

## Édition

Sur le modèle de l'Echo Show 16. On y entre par un appui long sur un endroit
vide, par le menu d'un widget (appui long dessus) ou par le lanceur
(« Modifier le dashboard »). Tous passent par `requestEdit()`
(`src/lib/panel-grid.ts`) : une action faite hors édition, comme « Retirer »,
s'enregistre aussitôt.

Les widgets restent en place, avec quatre commandes (`GridItemOverlay`) :
régler, retirer (sans confirmation, « Annuler » dans le message), changer de
taille, et le calque lui-même pour déplacer. Les tailles ont un nom et se
calculent dans `src/lib/tile-sizes.ts` ; il n'y a plus de coin à tirer.

« … » → « Organiser pages et panneaux » (`organizing`) ramène le rail et la
carte des panneaux : ⚙ y règle titre, largeur, « sous le précédent », ordre et
suppression.

## Les pages d'un écran

Quand tout ne tient pas en largeur, le plateau défile en continu, tous les panneaux
à la suite. Paramètres → Disposition → « Défilement des écrans » (`pageScroll`, propre
à chaque appareil) le fait avancer d'un écran à la fois, comme l'Echo Show (`paged`
dans `DashboardGrid`) : balayage, molette, souris ou points du bas ; un widget tenu
une demi-seconde au bord passe alors à la page voisine. En édition, une place vide
s'ajoute à la fin. La carte des panneaux et les écrans empilés n'ont
pas de pages.

Le déplacement des tuiles passe par les événements pointeur, pour marcher au
doigt sur une tablette murale.
