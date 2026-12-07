# Téléphone — ce qui manque pour une vraie appli

Tour de l'appli téléphone du 6 décembre 2026, en 390 × 844, branchée sur le vrai
Home Assistant. Les onglets parcourus : Maison, Pièces, Plan, Caméras, Musique,
Menu. Pas encore vérifié dans l'app compagnon HA elle-même.

Maquettes : page **Mobile** de [HA Dashboard v2](https://claude.ai/artifact/TanCpXHmu5TDmqUPbjaWMt),
rangée « Téléphone — vers une vraie appli » :

| Planche | Proposition |
| --- | --- |
| [Maison — cloche, présence, actions rapides](https://claude.ai/artifact/TanCpXHmu5TDmqUPbjaWMt#artboard-TelAccueilActions) | A, B, D (la loupe) |
| [Notifications — centre](https://claude.ai/artifact/TanCpXHmu5TDmqUPbjaWMt#artboard-TelNotifications) | A |
| [Notifications — vide](https://claude.ai/artifact/TanCpXHmu5TDmqUPbjaWMt#artboard-TelNotificationsVide) | A |
| [Sonnette — écran d'appel](https://claude.ai/artifact/TanCpXHmu5TDmqUPbjaWMt#artboard-TelAppelSonnette) | C |
| [Recherche d'appareils](https://claude.ai/artifact/TanCpXHmu5TDmqUPbjaWMt#artboard-TelRechercheAppareils) | D |
| [Caméras — Frigate injoignable](https://claude.ai/artifact/TanCpXHmu5TDmqUPbjaWMt#artboard-TelCamerasHorsLigne) | E |
| [Caméras — aucun événement](https://claude.ai/artifact/TanCpXHmu5TDmqUPbjaWMt#artboard-TelCamerasVide) | E |
| [Menu — complet](https://claude.ai/artifact/TanCpXHmu5TDmqUPbjaWMt#artboard-TelMenuComplet) | F |

## Les manques

### 1. Le retour Android sort de l'appli — fait

Corrigé par `useBackClose` (`src/hooks/useBackClose.ts`), branché sur les
onglets, une pièce, une caméra, la liste des événements, le plein écran, le
menu, les Paramètres (et leur section), les feuilles, la fiche d'un appareil
et les modales. Test e2e : « le retour ferme l'écran ouvert » dans
`tests/dashboard/phone.spec.ts`. Reste à vérifier dans l'app compagnon HA.

Constat d'origine :

Ouvrir une pièce puis faire « retour » quitte le dashboard au lieu de revenir aux
Pièces (test Playwright : `history.length` reste à 2, la page part sur
`about:blank`). Les onglets, une pièce, l'écran d'une caméra, la liste des
événements, le menu et les feuilles ne s'inscrivent pas dans l'historique. Dans
l'app compagnon, le geste retour ferme donc la vue.

À faire :

- Chaque écran « au-dessus » (pièce, caméra, liste des événements, menu, feuille,
  Paramètres) pose une entrée d'historique en s'ouvrant (`history.pushState`) et
  se ferme sur `popstate`.
- Le retour depuis un onglet autre que Maison ramène à Maison ; depuis Maison, il
  laisse faire le système.
- Ne pas toucher au hash : `usePageRouting` et `#camera=` s'en servent.
- Pas de maquette : c'est du comportement. Test e2e dans `tests/dashboard/phone.spec.ts`.

### 2. Les notifications n'arrivent pas sur le téléphone — fait

Corrigé par le centre de notifications (proposition A) : la cloche de Maison,
`src/components/phone/PhoneNotifications.tsx` et `phone-notifications.ts`.

Constat d'origine :

`ha_dashboard_notification` remplit `NotificationContext`, mais le seul endroit
qui l'affiche est le tiroir de l'écran de veille (`WallPanelOverlay` →
`NotificationSheet`, `NotificationBadge`). L'écran de veille n'est pas monté sur
le téléphone : une notification envoyée par une automatisation y est reçue, puis
invisible.

Réponse : le centre de notifications (proposition A ci-dessous).

### 3. Le menu est maigre — fait

Corrigé par la proposition F : Notifications, Aide et Outils de développement
au menu.

Constat d'origine :

Profil, Paramètres, Nouveautés, et les modales réglées « dans le menu ». Il manque
l'Aide (la doc des événements, `EventsDoc`) et, pour un administrateur, les Outils
de développement.

### 4. Frigate injoignable : rien ne le dit — fait

Corrigé par la proposition E : bandeau, caméras Frigate hors ligne à leur place,
bloc des événements qui reste et le dit.

Constat d'origine :

Quand Frigate tombe (redémarrage, config invalide), le bloc des événements
disparaît de l'onglet Caméras et les caméras Frigate deviennent `unavailable` :
l'onglet montre alors les autres flux sans explication.

### Relève de la configuration, pas du code

- L'accueil du téléphone reprend celui de la tablette : horloge géante (un tiers
  de l'écran), carte musique très haute et presque vide, l'alarme deux fois
  (carte + clavier). Le réglage « Accueil du téléphone » (Paramètres →
  Disposition) permet une page plus compacte.
- « thermostat_pellet Pellet » est le nom de l'entité dans HA.

## Les propositions

### A. Centre de notifications

- Une cloche en haut de Maison, avec un compteur des notifications non lues.
- Un écran qui rassemble, du plus récent au plus ancien :
  - les notifications du dashboard (`ha_dashboard_notification`) ;
  - les notifications persistantes de HA (`persistent_notification`, mises à jour,
    intégrations en erreur) ;
  - les passages à la sonnette (événements Frigate `person` de la caméra de la
    porte), avec leur vignette.
- Filtres : Tout, Maison, Caméras, Système.
- Glisser une notification vers la gauche la retire ; « Tout effacer » en haut.
- Les boutons d'action d'une notification restent utilisables depuis la liste.
- État vide : « Rien de neuf ».

Fait, sauf les passages à la sonnette : sur Frigate, les alertes sont trop
nombreuses (85 en 24 h ici, dont 52 voitures devant la sonnette) et rien ne
distingue un coup de sonnette d'un passant. Le coup de sonnette est un
`binary_sensor` que seule l'automatisation de la maison connaît : c'est elle qui
envoie `ha_dashboard_notification`, et l'entrée arrive sous « Maison ».
Les filtres sont donc Tout, Maison, Système.

Où : `src/components/phone/PhoneNotifications.tsx`, réutilise
`NotificationCard` (`wallpanel/NotificationSheet.tsx`) et `useNotifications`.
Notifications HA : `persistent_notification` se lit par
`persistent_notification/subscribe` au WebSocket.

### B. Accueil : actions rapides et présence

- En haut de Maison, sous la barre : qui est à la maison (avatars des entités
  `person`, « parti il y a 2 h » pour les absents).
- Puis des pastilles d'actions rapides : « Je pars » (arme l'alarme, éteint tout),
  « Bonne nuit », « Tout éteindre », « Je rentre ». Ce sont des scènes ou des
  scripts choisis dans les Paramètres du téléphone (communs à tous les
  téléphones, comme les caméras).
- Un appui lance l'action, avec un retour haptique et un toast « Fait » ; un
  appui long demande confirmation pour les actions sensibles (alarme).

Fait (`src/components/phone/PhoneHomeTop.tsx`), sauf l'appui long : rien ne dit
qu'un script est « sensible », et un script qui arme l'alarme se relance sans
risque. Les personnes sans traceur (état `unknown`) n'apparaissent pas. Les
actions se choisissent dans Paramètres → Disposition (`phoneActions`) ; sans
choix, la rangée n'apparaît pas.

### C. Écran d'appel quand on sonne

- Plein écran, ouvert par le lien `#camera=sonnette` de la notification de l'app
  compagnon ou par l'événement `ha_dashboard_modal` avec `panel`.
- Le direct en grand, « On sonne à la porte » et l'heure.
- Trois boutons : « Ouvrir » (la serrure, après confirmation), « Parler » (si la
  caméra a l'audio bidirectionnel ; sinon absent), « Ignorer ».
- Sous les boutons : les derniers passages à la porte.

Fait (`src/components/phone/PhoneDoorbell.tsx`), sans « Parler » : le flux de la
caméra n'envoie pas le micro du téléphone. Ouvert par `#doorbell=sonnette` (le
lien de la notification) ou par l'événement `ha_dashboard_doorbell`
(`camera: sonnette`), qui le fait sonner ou vibrer selon le réglage de
l'appareil (`doorbellAlert`). « Ouvrir » n'apparaît que si une serrure est
choisie dans Paramètres → Disposition (`phoneDoorLock`) et qu'elle est
verrouillée. Une page web ne fait pas sonner un téléphone verrouillé comme un
vrai appel : c'est la notification de l'app compagnon (canal Android de haute
importance, `interruption-level: time-sensitive` sur iPhone) qui s'en charge,
l'automatisation de la maison l'envoie.

### D. Recherche d'appareils

- Une loupe sur Maison et sur Pièces ; un champ qui filtre les entités par nom,
  pièce et domaine (« lampe salon », « volet »).
- Les résultats se pilotent sur place : interrupteur pour une lampe, pourcentage
  pour un volet ; un appui ouvre la fiche de l'appareil.
- Les recherches récentes sous le champ.

Fait (`src/components/phone/PhoneSearch.tsx`, logique dans `device-search.ts`).
Un volet montre sa position (« 40 % ») sans curseur dans la liste : il se règle
dans sa fiche, d'un appui. Pas de surlignage des mots trouvés.

### E. États d'erreur et d'attente

- Frigate injoignable : un bandeau dans l'onglet Caméras (« Frigate ne répond
  pas — les événements reviendront dès qu'il sera relancé »), et les caméras
  Frigate grisées plutôt que remplacées par d'autres flux.
- Aucun événement en 24 h : le bloc reste, avec « Rien de détecté depuis 24 h ».

Fait. Indisponible, une caméra Frigate perd ses attributs (`camera_name`) : le
registre de HA (`config/entity_registry/list_for_display`, plateforme
`frigate`) la reconnaît encore. Pas de bouton « Réessayer » : l'onglet
interroge Frigate chaque minute et le bandeau part seul.

### F. Menu complet

- Ajouter l'Aide et, pour un administrateur, les Outils de développement.
- La cloche du centre de notifications y figure aussi, pour qui a masqué Maison.

Fait (`src/components/shell/Launcher.tsx`, branche téléphone) : Notifications
avec le compteur des non lues, Applis (les modales du lanceur), Réglages
(Paramètres, Aide, Outils de développement marqués « Admin », Nouveautés).
L'Aide du téléphone n'a ni les visites guidées ni l'accueil (ils montrent
l'édition, absente du téléphone), ni les gestes de l'écran de veille.

## Ordre proposé

1. Retour Android (sans maquette).
2. Centre de notifications (A) — fait.
3. États d'erreur Caméras (E) — fait.
4. Actions rapides et présence (B) — fait.
5. Écran d'appel (C) — fait.
6. Recherche (D) et menu (F) — faits.

Pour chaque écran : clés i18n `fr` et `en`, variantes `phone:`, vérification en
390 × 844 **et** 844 × 390, test e2e dans `tests/dashboard/phone.spec.ts`.
