# HA Dashboard — Claude Code Instructions

# RTK — Token-Optimized CLI

**rtk** is a CLI proxy that filters and compresses command outputs, saving 60-90% tokens.

## Rule

Always prefix shell commands with `rtk`:

```bash
# Instead of:              Use:
git status                  
git log -10                rtk git log -10
cargo test                 rtk cargo test
docker ps                  rtk docker ps
kubectl get pods           rtk kubectl pods
```

## Meta commands (use directly)

```bash
rtk gain              # Token savings dashboard
rtk gain --history    # Per-command savings history
rtk discover          # Find missed rtk opportunities
rtk proxy <cmd>       # Run raw (no filtering) but track usage
```

## Releasing a new version (MANDATORY)

When asked to create a new tag / release, **always** use:

```bash
npm run create-tag              # patch : 2.0.18 → 2.0.19
npm run create-tag -- --minor   # 2.0.18 → 2.1.0
npm run create-tag -- --major   # 2.0.18 → 3.0.0
npm run create-tag -- 2.4.0     # version explicite
```

This script automatically:
1. Reads the current version from `ha-react-dashboard/config.yaml`
2. Computes the next version (patch by default, see flags above)
3. Commits, pushes to `main`, creates the git tag and pushes it

It refuses to run outside `main`, on a dirty tree, on an existing tag, or on a
version that does not move forward. It also warns when
`src/data/release-notes.ts` announces a different version than the tag.

**Never** manually edit `config.yaml` or run the git commands by hand for a release.

## i18n — Internationalisation (MANDATORY)

All user-visible strings **must** go through the translation system. Never hardcode text in components.

```tsx
import { useI18n } from '@/i18n';

function MyComponent() {
  const { t, tArray } = useI18n();
  return <span>{t('widgets.cover.open')}</span>;
}
```

### Translation files

```
src/i18n/locales/
├── en/          ← English (default language)
│   ├── common.json       — on/off, save, cancel, etc.
│   ├── dashboard.json    — edit mode, pages, loading
│   ├── widgets.json      — all widget strings
│   ├── panels.json       — panel titles and states
│   ├── settings.json     — settings modal strings
│   ├── layout.json       — add widget, edit modal, grid overlay
│   └── activityBar.json  — activity bar pill labels
└── fr/          ← Français (same file structure)
```

- `t('category.key')` — single string
- `tArray('widgets.weather.days')` — string array (e.g. day names)
- `t('panels.vacuum_panel.battery', { value: 85 })` — with `{placeholder}` interpolation
- Keys missing in the current language fall back to English automatically

### Rules

- **Never** write hardcoded French or English text in TSX/TS — always use `t()`
- When adding a new widget: add keys under `widgets.<widgetType>` in both `en/widgets.json` and `fr/widgets.json`
- When adding new UI text: add to the appropriate category file in **both** `en/` and `fr/`
- Translation overrides (user-customised strings) are stored server-side at `GET/PUT /api/translations/overrides`

## Créer un widget

### La commande

```bash
npm run new:widget
```

Le générateur pose quatre questions (type, nom, libellé, domaine HA) puis écrit
le composant, le manifeste, l'enregistrement, les types et les clés i18n `fr`/`en`.
Mode non interactif :

```bash
npm run new:widget -- --type=doorbell --name=Doorbell --domain=binary_sensor
```

Vérifier ensuite avec `npm run check:widgets && npm run type-check`.

### Le manifeste : une seule source de vérité

Tout ce qui définit un widget vit dans `src/components/cards/<Nom>/widget.ts`,
à côté de son composant. Les registres partagés en sont **dérivés** par
`src/widgets/index.ts` — il n'y a rien à tenir en phase à la main.

```ts
import { Gauge } from 'lucide-react';
import { defineWidget, type WidgetDefaults } from '@/widgets/define-widget';
import type { DoorbellCardConfig } from '@/types/widget-configs';

export default defineWidget({
  type: 'doorbell',
  component: () => import('./DoorbellCard').then(m => ({ default: m.DoorbellCard })),

  meta: {
    label: 'widgets.doorbell.label',            // clé i18n, jamais du texte
    description: 'widgets.doorbell.description',
    category: 'home',                            // onglet du catalogue
    icon: Gauge,
    color: '#3b82f6',
    entityDomain: 'binary_sensor',               // pré-filtre le sélecteur d'entité
  },

  defaultSize: { lg: { w: 3, h: 2 }, md: { w: 4, h: 2 }, sm: { w: 2, h: 2 } },
  minSize:     { lg: { w: 2, h: 1 }, md: { w: 2, h: 1 }, sm: { w: 2, h: 1 } },

  sizePresets: { lg: [{ name: 'Compact', w: 2, h: 1 }, /* … */] },  // facultatif
  dispositions: [/* variantes de mise en page */],                   // facultatif

  fields: [
    { key: 'entityId', label: 'Entité', fieldType: 'entity', domain: 'binary_sensor' },
    { key: 'name', label: 'Nom affiché', fieldType: 'text' },
  ],

  defaults: { entityId: '' } satisfies WidgetDefaults<DoorbellCardConfig>,
});
```

Puis **une seule ligne** dans un fichier partagé — l'import dans
`src/widgets/registry.ts`. Le générateur s'en charge.

Reste une déclaration que TypeScript ne peut pas dériver d'une valeur, et que
le générateur écrit aussi : l'interface de configuration dans
`src/types/widget-types.ts`. L'union `GridWidget['type']`, elle, se dérive des
manifestes enregistrés.

Cette interface étend `WidgetConfigBase`, le cœur commun à toutes les cards
(actions tap/appui long, visibilité, styles d'état, sans fond, sans titre) que
la tuile et l'éditeur appliquent à tous les widgets ; elle n'ajoute que ses
champs propres. Un réglage valable pour tous les widgets va dans
`WidgetConfigBase` (via une des interfaces `src/types/card-*.ts`), pas dans
chaque config. Dans le manifeste, annoter `defaults` avec la config **du
widget** (`WidgetDefaults<DoorbellCardConfig>`) : `WidgetDefaults<WidgetConfig>`
ne vérifie que le cœur commun.

Le titre d'une card s'affiche sous `{!hideTitle && …}`, avec
`const hideTitle = useHideTitle()` (`@/hooks/useHideTitle`) : l'utilisateur peut
le masquer depuis l'éditeur.

### Où vit une tuile

Une page est une suite de panneaux, chacun avec ses tuiles dans l'ordre (pas de
coordonnées) — voir `docs/GRID_SYSTEM_GUIDE.md`. Trame : colonnes de 96 px,
étirées (80 à 192 px) pour que l'écran soit rempli sans déborder (`fillCol`),
rangées de 80 px (`src/lib/panel-grid.ts`). Une seule disposition pour tous les
écrans.

### Anatomie du composant

Une card **doit** s'adapter à sa case, sur les deux axes — les rangées de la
grille font 80 px, une card peut donc être large et très basse :

```tsx
const cardRef = useRef<HTMLDivElement>(null);
const size = useWidgetSize(cardRef);   // { w, h, compact, squat }

// size.squat  → une seule rangée : passer en disposition horizontale
// size.h      → 'squat' | 'short' | 'normal' | 'tall' (1 / 2 / 3 / 4+ rangées)
// size.w      → 'xs' | 'sm' | 'md' | 'lg' | 'xl'
// size.compact→ étroit *ou* écrasé : masquer le contenu secondaire
```

Ne jamais laisser une card déborder de sa case : le contenu serait rogné. Faire
disparaître les blocs secondaires plutôt que de les laisser dépasser.

### Une seule façon de déclarer un widget

Depuis la 2.2.0, **tous** les widgets passent par un manifeste. Les sept
registres centraux (`LEGACY_WIDGET_META`, `LEGACY_WIDGET_CATALOG`,
`LEGACY_SIZE_PRESETS`, `LEGACY_WIDGET_DISPOSITIONS`, `LEGACY_WIDGET_FIELD_DEFS`,
`LEGACY_DEFAULT_WIDGET_CONFIGS`, `LEGACY_WIDGET_COMPONENTS`) ont été supprimés,
et avec eux la synchronisation manuelle qu'ils imposaient.

`npm run check:widgets` vérifie ce que le compilateur ne voit pas : aucun
manifeste ne traîne sans import.

### Toujours importer depuis `@/widgets`

`WIDGET_COMPONENTS`, `WIDGET_META`, `WIDGET_CATALOG`, `WIDGET_DISPOSITIONS`,
`SIZE_PRESETS`, `WIDGET_FIELD_DEFS`, `DEFAULT_WIDGET_CONFIGS`, `getMinSize`,
`getDisposition` — seul `@/widgets` tient compte des manifestes. Importer
directement depuis `@/config/*` ou `@/types/widget-fields` renvoie les données
historiques, sans les widgets déclarés.

## Panel selects — UI component (MANDATORY)

Never use a native `<select>` to let the user pick a panel (built-in or custom). Always use `PanelSelectField`:

```tsx
import { PanelSelectField } from '@/components/layout/WidgetEditModal/PanelSelectField';

<PanelSelectField
  label='Panneau lié'
  value={panelId}
  onChange={v => setPanelId(v)}
/>
```

- Displays built-in panels with emoji icons, custom panels (from `CustomPanelContext`) in a separate group
- Renders as a styled dropdown portal — respects the current theme
- `value` / `onChange` use the `PanelId` string format (`'lumieres'`, `'custom:my-id'`, or `''` for none)

## Thèmes et CSS — le dashboard vit aussi dans une shadow root (MANDATORY)

En mode carte Home Assistant (`ha-card.ts` → `ha-panel.tsx`), le dashboard est
rendu **dans la shadow root** de `hui-panel-view`, avec sa propre copie de
`dashboard.css`. Le serveur de dev (`npm run dev`, SPA) ne reproduit **pas** ce
contexte : une règle peut marcher en local et ne rien faire chez l'utilisateur.

`ThemeContext` pose les classes `theme-*` / `perf-*` et `data-theme` sur
`<html>`, hors de la shadow root. `mirrorThemeClasses` (`src/lib/theme-classes.ts`)
les recopie sur le conteneur de l'app à l'intérieur. Seules les variables CSS
traversent d'elles-mêmes la frontière (héritage).

Règles :

- **Jamais** `:root.theme-x`, `html.theme-x` ni `:root[data-…]` dans une règle de
  thème : `<html>` n'existe pas dans la shadow root. Écrire `.theme-x …`. Pour
  retrouver la spécificité de `:root.theme-x`, doubler la classe :
  `.theme-x.theme-x`.
- `:root { --var }` reste valable pour des **variables** : elles sont posées
  sur `<html>` et héritées dans la shadow root.
- Une nouvelle classe d'état posée sur `<html>` doit commencer par `theme-` ou
  `perf-` pour être recopiée — sinon, l'ajouter au motif de `theme-classes.ts`.
- Un changement de thème se vérifie **aussi en mode carte** : dans le dashboard
  HA, `document.documentElement.className` doit se retrouver sur le `div` enfant
  de `ha-react-dashboard-panel`.

## Téléphone — une appli à onglets (MANDATORY)

Sur un téléphone, `Dashboard` rend `PhoneShell` (`src/components/phone/`) à la
place de la barre du haut, du rail et du lanceur : onglets Maison / Pièces /
Plan / Caméras / Musique, mini-lecteur au-dessus. Maquettes : planches
« Téléphone » de `HA Dashboard v2 (2).html`.

- **« Téléphone » = largeur < 640 px *ou* hauteur < 500 px** : couché pour le
  plein écran d'une caméra, il dépasse 640 px de large et ne doit pas basculer
  sur l'interface tablette. En JS, `useIsPhone()` (`@/hooks/useIsMobile`) ; en
  CSS, les variantes `phone:` et `tablet:` (`index.css`). **Jamais** `max-sm:`
  ou `sm:hidden` pour du « téléphone » : la largeur seule rate le paysage.
- Pas d'édition sur un téléphone : elle se fait sur la tablette.
- Réglages du téléphone **communs à tous les téléphones** : `phoneHomePage`,
  `phoneTabs`, `phoneActions`, `phoneHomeRules`, `phoneCameras`, `phoneDoorLock`
  (`src/lib/phone-shared.ts`). Rangés côté serveur sous l'appareil `phone`
  (`useSettingsSync(…, 'phone')`), ils passent par-dessus ceux de l'appareil
  dans `behaviourSettings` ; `setBehaviourSettings` écrit ceux qui changent dans
  le jeu commun. `doorbellAlert` reste propre à chaque appareil. Un réglage
  commun de plus s'ajoute à `SHARED_PHONE_KEYS`.
- Barre du bas : Maison, Pièces, Plan, Caméras, Musique, puis les pages de
  Paramètres → Disposition → « Onglets du téléphone » (`phoneTabs`, onglet
  `page:<id>`). Une page en onglet s'affiche seule, sans présence, actions
  rapides ni choix de page ; revenir à Maison ramène à sa page d'accueil.
- Une page « Téléphone seulement » (`Page.phoneOnly`, réglée dans
  « Personnaliser l'onglet ») n'apparaît sur la tablette ni dans le rail ni dans
  les favoris du lanceur (`tabletPages`), sauf en édition, estompée. Le
  téléphone la propose toujours.
- Maison montre la page d'accueil du téléphone (Paramètres → Disposition,
  `phoneHomePage` ; sinon celle de la tablette), ou celle de la
  pilule, sur la trame fluide
  `PHONE_COLS` (4 colonnes), sous la présence (entités `person`) et les
  actions rapides (scènes et scripts de Paramètres → Disposition,
  `phoneActions`) ; Pièces se déduit des zones HA
  (`room-layout.ts`) ; Caméras et l'écran d'une caméra lisent Frigate
  (`camera-timeline.ts` pour la frise).
- « Maison selon le moment » (`phoneHomeRules`, `src/lib/home-rules.ts`) : des
  moments qui changent Maison selon l'heure, le soleil (`sun.sun`), la présence
  ou l'état d'une entité. Toutes les conditions d'un moment doivent tenir ; ses
  effets : cards mises en haut, cards masquées, autre page, autres actions
  rapides. Plusieurs moments à la fois : ils se cumulent dans leur ordre, le
  premier l'emporte pour la page et les actions, masquer passe avant mettre en
  haut. La vue est calculée (`useHomeView`, `applyHomeView` via
  `LayoutViewCtx`), jamais écrite dans la disposition. L'éditeur
  (`src/components/home-rules/`) est une phrase à trous : un trou s'ouvre dans
  la même feuille et ne s'applique qu'à « OK ». Maquettes : page « Maison selon
  le moment » de `HA Dashboard v2`. `tests/dashboard/home-rules.spec.ts`.
- Caméras : celles choisies dans Paramètres → Disposition (`phoneCameras`),
  sinon les caméras Frigate (`src/lib/phone-cameras.ts`). Une
  caméra Frigate se reconnaît à ses attributs `camera_name` et `client_id`,
  jamais à son `entity_id` ; indisponible, elle perd ces attributs et seul le
  registre de HA (plateforme `frigate`) la reconnaît : l'onglet la garde, hors
  ligne, sous un bandeau « Frigate ne répond pas ». Lâcher la frise lit l'enregistrement continu par le
  proxy VOD de l'intégration (adresse signée par `auth/sign_path`) : pas de
  CORS depuis `localhost`, donc à vérifier servi par HA.
- Le lecteur, la frise, les listes et l'état d'une caméra vivent dans
  `src/components/camera/`, partagés par le téléphone (`PhoneCameras`,
  `PhoneCamera`) et le grand écran : la page `cameras` (`CamerasView`, une par
  dashboard, ajoutée du menu de gauche quand on organise les pages ; au téléphone elle ouvre
  l'onglet Caméras) et la fiche d'une caméra (`CameraMoreInfo`, la même
  `CameraStage`). `CameraTimeline` en `wide` : glisser ou cliquer hors d'un bloc
  lit l'enregistrement, la molette parcourt sans rien lancer, le clavier va
  d'un bloc à l'autre. Pendant le geste, la date et l'heure visées s'affichent au
  centre de l'image (`onAim`, `playback.aim`). Un événement y montre sa photo, ou un
  bloc bleu quand le suivant est à moins de 48 px. Sans Frigate (`FrigateState`), le direct et la capture
  restent, sous un message. Une page qui n'est pas à tuiles s'écarte par
  `isTilePage`. `tests/dashboard/cameras.spec.ts`, avec le faux Frigate de
  `tests/dashboard/frigate.ts`.
- `#camera=<nom>` dans l'adresse ouvre une caméra (`useCameraLink`,
  `findCamera`) : sur le téléphone, son écran ; sur la tablette, sa fiche. Le
  nom est l'`entity_id`, le nom Frigate ou le nom affiché, casse ignorée, ou à
  défaut leur début (`sonnette` → `camera.sonnette_frigate`). Usage : le
  `clickAction` d'une notification de l'app compagnon quand on sonne,
  `clickAction: /<chemin-du-dashboard>#camera=sonnette`.
- `#doorbell=<nom>` ouvre à la place l'écran d'appel (`PhoneDoorbell`) : le
  direct, « Ignorer », « Ouvrir » la serrure de Paramètres → Disposition
  (`phoneDoorLock`, après confirmation) et les derniers passages.
  L'événement `ha_dashboard_doorbell` (`camera: sonnette`) l'ouvre sur tous les
  écrans ouverts et le fait sonner, vibrer ou rester muet selon
  `doorbellAlert` (par appareil) ; sur la tablette, il lève l'écran de veille et
  ouvre la fiche de la caméra. Une page web ne sonne pas téléphone verrouillé :
  ça, c'est la notification de l'app compagnon.
- La loupe de Maison et de Pièces ouvre la recherche d'appareils
  (`PhoneSearch`, `device-search.ts`) : chaque mot tapé doit se trouver dans le
  nom, la pièce (zones HA) ou les mots du domaine (`layout.phone.search.keywords`,
  « lampe » trouve les `light`), accents ignorés ; un interrupteur pour ce qui
  s'allume, un appui ouvre la fiche, les recherches récentes en `localStorage`.
- Le menu (`Launcher`, branche téléphone) : Notifications, Applis, puis
  Paramètres, Aide (sans visites guidées ni gestes de veille), Outils de
  développement pour un administrateur, Nouveautés.
- La cloche de Maison ouvre le centre de notifications (`PhoneNotifications`,
  `phone-notifications.ts`) : celles du dashboard et les notifications
  persistantes de HA. L'écran de veille n'est pas monté sur le téléphone, son
  tiroir n'y existe pas.
- Les feuilles (`ds/Sheet`), les fiches d'appareil, les Paramètres et
  l'appli Musique ont leur version téléphone dans leur propre composant.
- Le retour (geste Android, bouton du navigateur) ferme l'écran ouvert au lieu de
  quitter l'appli : tout écran qui s'ouvre par-dessus (pièce, caméra, feuille,
  menu, réglage…) appelle `useBackClose(open, onClose)` (`@/hooks/useBackClose`).
  Sans lui, le retour sort du dashboard. Changer de page n'ajoute pas d'entrée
  d'historique sur le téléphone (`usePageRouting`) : son `popstate` sans état
  refermait l'onglet qu'on venait d'ouvrir (Plan, onglets de page).
- Vérifier en 390 × 844 **et** en 844 × 390 ; `tests/dashboard/phone.spec.ts`.

## Grand écran — l'interface de l'Echo Show 16

La tablette reprend la disposition et les gestes de l'Echo Show 16, sans logo
ni image d'Amazon. Édition et pages : `docs/GRID_SYSTEM_GUIDE.md`.

- Seule exception voulue : un écran trop large défile **en continu** par défaut ; les
  pages de l'Echo sont un choix (Paramètres → Disposition, `pageScroll`, par appareil).

- Ce que l'Echo n'a pas (dupliquer, annuler, organiser les panneaux, aide)
  reste accessible par un menu, jamais par un bouton de plus à l'écran.
- Un écran plein s'ouvre avec `ScreenHeader` (`ds/ScreenHeader.tsx`) : poignée
  à appuyer ou à tirer vers le bas, titre centré, pas de croix.
- Le coin haut droit (heure et météo) ouvre `QuickSettings` : ne pas déranger,
  luminosité, volume. La luminosité est un voile noir (`BrightnessVeil`) : une
  page web ne règle pas le rétroéclairage.
- La page Caméras est bord à bord et toujours sombre : la classe `ds-dark`
  (`design/tokens.css`) pose le thème sombre sur un seul sous-arbre.
- Un réglage de plus dans les Paramètres s'ajoute à `SEARCHABLE`
  (`ThemeControlsModal/settings-search.ts`), sinon la recherche l'ignore.

## Événements Home Assistant — toast, notification, modale (depuis une automatisation)

Le dashboard écoute trois événements sur le WebSocket de HA. N'importe quelle
automatisation, script ou l'outil *Outils de développement > Événements* de HA
peut les émettre : **tous les écrans ouverts réagissent en même temps**,
sauf si `users` désigne des destinataires.

```yaml
action:
  - event: ha_dashboard_toast # idem notification et modale
    event_data:
      title: "On sonne à la porte"
      users: [Tablette] # nom ou id de compte HA, casse ignorée
```

Sans `users` : tout le monde. Liste vide : personne. `useHAEvent` filtre pour tous
les comptes ; l'intégration (`websocket.py`, `_is_for`) n'envoie en plus rien aux
comptes non administrateurs non visés — les administrateurs, abonnés au bus de HA,
reçoivent l'événement et l'ignorent.

Un compte non administrateur les reçoit par la commande
`ha_react_dashboard/subscribe` de l'intégration (`websocket.py`, `useHAEvent`) :
HA lui refuse `subscribe_events` sur un événement personnalisé. Un nouvel
événement s'ajoute donc aussi à `EVENT_TYPES` côté Python.

| Événement                   | Affiche                                                        |
| --------------------------- | -------------------------------------------------------------- |
| `ha_dashboard_toast`        | une alerte discrète dans le coin, qui s'efface seule           |
| `ha_dashboard_notification` | une entrée dans le tiroir de l'écran de veille (balayage bas) et sous la cloche, tablette et téléphone |
| `ha_dashboard_modal`        | une fenêtre centrée, avec boutons                              |
| `ha_dashboard_doorbell`     | l'écran d'appel de la sonnette (`camera:` obligatoire), voir « Téléphone » |

Dans une automatisation, le bloc est `event:` + `event_data:` :

```yaml
action:
  - event: ha_dashboard_toast
    event_data:
      title: "Le courrier est arrivé !" # obligatoire
      description: "Boîte aux lettres ouverte"
      duration_ms: 8000 # défaut 5000
      persistent: false # true : reste jusqu'à la fermeture
      sound: notification # notification | alert | success | warning | error | click | pop… | une URL | false pour couper
      actions:
        - label: "Voir la sonnette"
          variant: primary # default | primary | danger
          service: input_boolean.turn_on # « domaine.service » complet
          service_data:
            entity_id: input_boolean.show_camera_sonnette
        - label: "Ignorer"
```

```yaml
action:
  - event: ha_dashboard_notification
    event_data:
      id: update-2.3.0 # même id = remplace ; absent = nouvelle entrée
      title: "Mise à jour disponible"
      message: "Une nouvelle version est prête." # title ou message, au moins un
      content_type: plain # plain | html (assaini) | markdown (affiché brut)
      level: info # info | success | warning | error
      icon: Download # nom d'icône lucide
      actions:
        - label: "Installer"
          variant: primary
          service: hassio.addon_update
          service_data: { addon: ha-react-dashboard }
          keep: false # true : la notification reste après l'action
# La retirer : event_data: { id: update-2.3.0, dismiss: true }
# Sans id, `dismiss: true` vide tout le tiroir.
```

```yaml
action:
  - event: ha_dashboard_modal
    event_data:
      title: "Mise à jour disponible"
      content: "Une nouvelle version est prête."
      content_type: plain # plain | html (assaini) | markdown (affiché brut)
      width: md # sm | md | lg | full | screen (plein écran, sans marge)
      dismissible: false # pas d'Échap ni de clic extérieur : il faut choisir un bouton
      duration_ms: 30000 # se ferme seule après ce délai, même bloquante ; absent : reste
      sound: notification # ou false
      actions:
        - label: "Installer"
          variant: primary
          service: hassio.addon_update
          service_data: { addon: ha-react-dashboard }
        - label: "Plus tard"
# Ouvrir une modale du dashboard (avec ses cards, la caméra de la sonnette…) :
#   event_data: { panel: "Sonnette", duration_ms: 30000 }
# `panel` : nom, id ou référence `custom:<id>` ; seuls duration_ms et sound comptent.
# Lève l'écran de veille ; une modale introuvable affiche un toast qui le dit.
```

Points à savoir :

- **Modèles `{{ … }}`** : c'est Home Assistant qui les rend, avant d'émettre
  l'événement. Le résultat arrive en **valeur native** (objet, liste, nombre) :
  le dashboard l'écrit en texte (un objet en JSON indenté, `asText` dans
  `ha-events.ts`). Pour un seul champ, viser le champ :
  `content: "{{ courrier_message.data.message }}"`. Si **rien** n'apparaît, le
  problème est côté HA : une variable non définie fait échouer l'action et
  **aucun événement n'est émis** — lire la trace de l'automatisation
  (Paramètres > Automatisations > la trace), pas le dashboard.
- **Son** : `sound:` est joué seulement si **Paramètres > Sons est activé sur cet
  appareil** (désactivé par défaut, propre à chaque tablette). « Ne pas déranger »
  masque en plus les toasts non persistants. Et un navigateur n'ouvre pas l'audio
  tant que personne n'a touché l'écran depuis le chargement de la page : une
  tablette murale intacte reste muette jusqu'au premier toucher.
- Un bouton appelle un service **sans cible** : l'entité va dans `service_data`
  (`entity_id`), pas dans un champ `target`. `service` doit être `domaine.service`.
- Un bouton de modale ou de toast ferme toujours sa fenêtre ; `dismissible: false`
  la garde ouverte jusque-là, ou jusqu'à la fin de `duration_ms`.
- Le HTML est assaini (`RichText`), le markdown **n'est pas rendu** : il s'affiche
  tel quel. Ne pas promettre de mise en forme markdown.
- Dans *Outils de développement > Événements* de HA, le **type** et les
  **données** sont deux champs : ne coller que le contenu de `event_data`, pas le
  bloc `action:`. L'interrupteur « Outils de dév. » de l'aide donne cette forme.
- Pour essayer sans automatisation : lanceur > **Outils de développement** du
  dashboard (administrateurs) — formulaire, aperçu local, envoi réel à tous les
  écrans, et YAML prêt à copier. Émettre un événement demande un compte admin.

Où ça vit : `src/lib/ha-events.ts` (types + traduction événement → affichage,
partagée par les abonnements `useHAToast` / `useHANotification` / `useHAModal` et
par l'aperçu ; `panel` passe par `useHAPanel`, monté dans `Dashboard` sous les
contextes des modales), `src/components/devtools/` (le bac à sable),
`src/components/onboarding/EventsDoc.tsx` (la doc de l'Aide). **Ajouter un champ à
un événement** : le typer dans `ha-events.ts`, le gérer dans `modalFromEvent` /
`toastFromEvent` / `applyNotificationEvent`, l'ajouter au formulaire
(`event-data.ts`, `DevToolsSheet.tsx`), à `EventsDoc.tsx` et à cette section.

## Server API

### En production : HACS, donc l'intégration Python (MANDATORY)

En prod, le dashboard est installé **par HACS**, en carte / panneau Lovelace :
l'API est servie par l'intégration Python `custom_components/ha_react_dashboard`
(`api.py`, sous `/api/ha_react_dashboard/`), **pas** par le serveur Express de
l'add-on (`server/`), qui n'est pas installé. `src/lib/api-base.ts` choisit la
base selon le contexte (ingress add-on, carte, dev).

- Toute route ajoutée dans `server/routes/` doit avoir son **équivalent dans
  l'intégration Python**, au même contrat (chemins, corps, codes d'erreur), avec
  ses tests dans `tests/python/`. Sinon la fonction marche en dev et pas chez
  l'utilisateur.
- Une fonction qui dépend d'une autre intégration HA (Music Assistant…) passe
  côté Python par la connexion de cette intégration (`entry.runtime_data`),
  sans jeton à saisir.
- Le serveur de dev (`npm run dev` + `server/`) ne reproduit pas ce contexte :
  vérifier aussi dans HA.

### Routes

- `GET/PUT /api/config` — dashboard layout (2 MB limit)
- `GET/PUT /api/settings/current?device_id=` — per-device settings
- `GET/PUT /api/translations/overrides` — user translation overrides
- `GET /api/profiles` — user profiles
- `POST /api/uploads/background` — background image upload
