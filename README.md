<div align="center">

<img src="docs/images/logo.png" alt="HA React Dashboard" width="160" />

# HA React Dashboard

**Un tableau de bord Home Assistant pour tablette murale et téléphone** — de grandes
tuiles dans l'esprit de l'Echo Show, qui se règlent directement à l'écran, sans YAML.

</div>

<img src="docs/images/dashboard.png" alt="L'accueil sur une tablette : lampe, météo, thermostat, musique, volet et agenda" />

> Toutes les captures de ce README sont produites depuis l'environnement de test
> à entités simulées (`SCREENSHOTS=1 npx playwright test --config playwright.dashboard.config.ts screenshots`).
> Aucune donnée d'une vraie installation n'y figure.

## Aperçu

| Édition | Choix de la taille |
|---|---|
| <img src="docs/images/edit-mode.png" alt="L'accueil en mode édition, chaque tuile avec ses boutons" /> | <img src="docs/images/sizes.png" alt="La feuille « Choisissez une nouvelle taille pour ce widget »" /> |
| Un appui long sur le fond ouvre l'édition. Les tuiles se déplacent au doigt ou à la souris. | Chaque widget propose les tailles qui lui vont. |

| Galerie de widgets | Caméras |
|---|---|
| <img src="docs/images/widget-catalog.png" alt="La galerie de widgets, avec un aperçu de chacun" /> | <img src="docs/images/cameras.png" alt="Une caméra en direct, avec la frise de ses événements" /> |
| 35 types de widgets, classés, avec leur aperçu et une recherche. | Le direct et, avec Frigate, une frise pour revoir les événements et l'enregistrement. |

| Téléphone : Maison | Téléphone : Caméras |
|---|---|
| <img src="docs/images/phone-home.png" alt="L'onglet Maison sur un téléphone" width="300" /> | <img src="docs/images/phone-cameras.png" alt="L'onglet Caméras sur un téléphone" width="300" /> |

<img src="docs/images/settings.png" alt="Les paramètres, avec leur recherche" width="640" />

## ✨ Fonctionnalités

**Tablette**

- Des panneaux de tuiles côte à côte, qui se resserrent ou s'élargissent pour remplir l'écran.
- Quand tout ne tient pas, l'écran défile en continu ou page par page, au choix de chaque appareil.
- Écran de veille, plein écran, réglages rapides (ne pas déranger, luminosité, volume).
- Plan de la maison, en 3D si vous avez un modèle, page Caméras et page Musique.

**Téléphone**

- Une appli à onglets : Maison, Pièces, Plan, Caméras, Musique, et vos propres pages.
- Une page Maison qui change selon l'heure, le soleil, la présence ou l'état d'une entité.
- Recherche d'appareils, centre de notifications, écran d'appel quand on sonne.

**Partout**

- États en temps réel ; disposition enregistrée dans Home Assistant et commune à tous les écrans.
- Thème sombre ou clair, bascule automatique, couleur d'accent, ou un thème repris de Home Assistant.
- Toasts, notifications et fenêtres envoyés depuis vos automatisations
  (événements `ha_dashboard_toast`, `ha_dashboard_notification`, `ha_dashboard_modal`,
  `ha_dashboard_doorbell`). Les champs et des exemples à copier sont dans l'aide du dashboard.
- Interface en français et en anglais.

---

## 🚀 Installation

### **Option 1: Lovelace dashboard via HACS (Recommended)** ⭐

C'est la seule option qui produit un **vrai tableau de bord Lovelace**, donc la seule
qui permet « définir par défaut sur cet appareil » — ouvrir l'application Home
Assistant sur son téléphone arrive directement sur le dashboard, en plein écran,
sans en-tête ni barre latérale.

> Un panneau d'add-on (ingress) ou un panneau custom **ne peut pas** être défini
> comme tableau de bord par défaut : le sélecteur de HA ne liste que les tableaux
> de bord Lovelace.

#### Étapes

1. **Ajouter le dépôt à HACS**
   - HACS → Intégrations → ⋮ → **Dépôt personnalisé**
   - URL : `https://github.com/thomasv04/ha-react-dashboard`
   - Catégorie : **Integration**
   - Installer **HA React Dashboard**, puis redémarrer Home Assistant

2. **Ajouter l'intégration**
   - Paramètres → Appareils et services → **Ajouter une intégration** → *HA React Dashboard*
   - Elle crée le tableau de bord **React Dashboard** (visible dans la barre latérale),
     sert le bundle et expose l'API de persistance.

3. **En faire le tableau de bord par défaut**
   - Depuis **chaque** téléphone/tablette : Paramètres → Tableaux de bord →
     *React Dashboard* → **Définir par défaut sur cet appareil**

#### Ce que fait l'intégration

| | |
|---|---|
| Bundle | Servi sous `/ha_react_dashboard_static/`, injecté dans le frontend. L'entrée fait environ 2 ko : le dashboard lui-même (≈ 700 ko compressés) n'est téléchargé qu'à l'ouverture de la carte. |
| Tableau de bord | `config/ha_react_dashboard/dashboard.yaml`, une vue en mode panneau contenant `type: custom:ha-react-dashboard-panel`. Modifiable à la main, jamais réécrit. |
| Plein écran | La carte masque l'en-tête et la barre latérale de HA. Réglable **par appareil** depuis le dashboard : Paramètres → Disposition → Plein écran. `kiosk: false` sur la carte ne change que le défaut. |
| Persistance | `/api/ha_react_dashboard/*` (config, profils, réglages par appareil, traductions, téléversements) → `.storage/ha_react_dashboard`, avec l'authentification HA. |

> ⚠️ Les icônes SVG téléversées ne sont pas prises en charge dans ce mode
> (PNG/WebP uniquement) : les nettoyer demanderait un parseur côté Python.

---

### **Option 2: Home Assistant Add-on**

The dashboard runs **directly inside Home Assistant** with no token required, automatic session management, and persistent storage.

#### Prerequisites
- Home Assistant OS or Supervised (add-ons do not exist on Home Assistant Container)
- Admin access to add custom repositories

#### Steps

1. **Add Custom Repository**
   - Settings → Add-ons → **Add-on Store** → ⋮ → **Repositories**
   - URL: `https://github.com/thomasv04/ha-react-dashboard`
   - Un dépôt d'add-on n'a **pas** de catégorie. Celle-ci n'existe que dans le
     dialogue « dépôt personnalisé » de HACS, où il faut choisir **Integration**
     — pas *Dashboard*, qui déposerait l'intégration dans `www/community/` où
     Home Assistant ne la chargera jamais.

2. **Install Add-on**
   - Go to **Add-ons Store** tab
   - Search for **"HA React Dashboard"**
   - Click **Install**

3. **Start & Open**
   - **Info** tab → **Start**, then **Open Web UI**
   - Turn on **Show in sidebar** to keep it at hand

> The add-on panel is only available to Home Assistant **administrators**. For a
> dashboard every member of the household can open, use option 1.

**No configuration needed!** The add-on automatically connects to your local HA instance.

---

### **Option 3: Manual SSH Deploy**

Build locally, upload via SSH to your Home Assistant instance.

#### Prerequisites
- Node.js 22 (the version used by the CI)
- SSH access to Home Assistant

#### Setup

1. **Clone & Configure**
   ```bash
   git clone https://github.com/thomasv04/ha-react-dashboard.git
   cd ha-react-dashboard
   cp .env.example .env
   ```

2. **Fill `.env`**
   ```env
   VITE_HA_URL=http://homeassistant.local:8123
   VITE_HA_TOKEN=eyJhbGciOiJIUzI1NiIs...  # Generate from HA profile
   VITE_FOLDER_NAME=ha-dashboard
   VITE_SSH_HOSTNAME=192.168.1.100
   VITE_SSH_USERNAME=root
   VITE_SSH_PASSWORD=your_password
   ```

   **To get HA Token:**
   - Home Assistant → Settings → Profile → **Long-Lived Access Tokens**
   - Create new token → Copy to `.env`

3. **Deploy**
   ```bash
   npm install
   npm run build
   npm run deploy
   ```

4. **Access**
   - Navigate to: `http://homeassistant.local:8123/local/ha-dashboard/`

---

### **Option 4: Frontend Integration (Static Files)**

Host the built dashboard files directly in Home Assistant's `/www/` folder.

```bash
npm install
npm run build

# Copy dist/ to /config/www/ha-dashboard/
# Then add to Home Assistant dashboard or access via /local/ha-dashboard/
```

---

## 🛠️ Local Development

### Prerequisites
- Node.js 22 (the version used by the CI)

### Setup

```bash
# Install dependencies
npm install

# Create .env for local dev
cp .env.example .env

# Update VITE_HA_URL and VITE_HA_TOKEN in .env
# ⚠️ Never commit .env!
```

### Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Start Vite dev server with HMR (localhost:5173) |
| `npm run build` | Build production bundle to `./dist` |
| `npm run type-check` | TypeScript type checking |
| `npm run lint` | ESLint validation |
| `npm run test` | Run Vitest (watch mode) |
| `npm run test:run` | Run tests once |
| `npm run test:e2e:dashboard` | Playwright tests of the dashboard, against a simulated Home Assistant |
| `npm run test:visual` | Visual regression tests (Docker) |
| `npm run test:ha` | End-to-end tests inside a real Home Assistant container (Docker) |
| `npm run new:widget` | Scaffold a widget: component, manifest, types and translations |
| `npm run check:widgets` | Check that every widget manifest is registered |
| `npm run storybook` | Open Storybook (localhost:6006) |
| `npm run sync` | Sync HA entity/service types for TypeScript |
| `npm run build:panel` | Build the Lovelace card bundle into `custom_components/ha_react_dashboard/www` |
| `npm run deploy:integration` | Copie l'intégration dans `/config/custom_components` (essai sans HACS) |
| `pytest` | Tests de l'intégration Home Assistant (voir ci-dessous) |

#### Tests de l'intégration Python

Le harnais installe la version de Home Assistant fixée dans `requirements-test.txt` et exige **Python 3.14**.

```bash
npm run build:panel        # une vue sert ce bundle
python -m venv .venv-test
.venv-test/bin/pip install -r requirements-test.txt
.venv-test/bin/pytest
```

⚠️ **Linux / macOS uniquement** : `homeassistant/runner.py` importe `fcntl`, absent de Windows — HA 2026 ne s'y importe pas. Sous Windows, passer par Docker, ce qui reproduit exactement la CI :

```bash
docker run --rm -v "/$PWD://w" -w //w python:3.14-slim sh -c "pip install -q -r requirements-test.txt && pytest"
```

### Thèmes : le mode carte n'est pas le serveur de dev

Installé via HACS, le dashboard est une carte Lovelace rendue **dans une shadow
root**, avec sa propre copie de la feuille de style. Le serveur de dev (SPA) ne
reproduit pas ce contexte. Les classes de thème posées sur `<html>` y sont
recopiées par `mirrorThemeClasses` (`src/lib/theme-classes.ts`) : une règle de
thème s'écrit donc `.theme-x …`, jamais `:root.theme-x` ni `html.theme-x`, qui
ne trouveraient pas `<html>` depuis la shadow root. Détails dans `CLAUDE.md`.

### Example Dev Session

```bash
# Terminal 1: Start dev server
npm run dev
# → http://localhost:5173

# Terminal 2: Run tests in watch mode
npm run test

# Terminal 3: (Optional) Start Storybook
npm run storybook
# → http://localhost:6006
```

---

## 📦 Tech Stack

- **React 19** + TypeScript
- **Vite 8** — Ultra-fast bundler
- **Tailwind CSS 4** — Utility-first styling
- **@hakit/core** — Home Assistant WebSocket integration
- **Framer Motion** — Smooth animations
- **Vitest** — Unit tests
- **Playwright** — End-to-end and visual tests
- **Storybook 10** — Component documentation
- **ESLint + Prettier** — Code quality

---

## 🎨 Project Structure

```
ha-dashboard/
├── src/
│   ├── components/
│   │   ├── cards/          # One folder per widget: component + widget.ts manifest
│   │   ├── layout/         # Tile grid, editing, widget gallery, settings
│   │   ├── shell/          # Top bar, page rail, launcher (tablet)
│   │   ├── phone/          # Tabbed phone app
│   │   ├── camera/         # Player, timeline and events, shared by phone and tablet
│   │   ├── wallpanel/      # Screensaver and quick settings
│   │   └── ds/             # Design system components
│   ├── widgets/            # Registry derived from the manifests
│   ├── context/            # Layout, theme, settings
│   ├── i18n/               # French and English strings
│   ├── ha-card.ts          # Lovelace card entry point
│   └── main.tsx            # Standalone entry point
├── custom_components/ha_react_dashboard/   # Home Assistant integration (HACS)
├── server/                 # Express server used by the add-on and in development
├── ha-react-dashboard/     # Add-on manifest
├── tests/                  # Playwright (dashboard/) and pytest (python/)
├── docs/                   # Guides and screenshots
└── scripts/                # Release, deploy, widget generator, test runners
```

See [`docs/GRID_SYSTEM_GUIDE.md`](docs/GRID_SYSTEM_GUIDE.md) for the tile grid and
[`CLAUDE.md`](CLAUDE.md) for the conventions: widgets, translations, themes, events.

---

## 🔧 Configuration

### Environment Variables

For development and manual deployment only: the HACS integration and the add-on need none.

| Variable | Required | Purpose |
|----------|----------|---------|
| `VITE_HA_URL` | Yes | Home Assistant instance URL |
| `VITE_HA_TOKEN` | Yes | Long-lived access token |
| `VITE_FOLDER_NAME` | Yes | Deployment folder name (options 3 and 4) |

### Supported Entity Types

- **Lights, covers, locks, fans, vacuums, alarm panels** — State and controls
- **Climate** — Thermostats and pellet stoves
- **Cameras** — Live stream and snapshots; events and recordings with Frigate
- **Media players** — Playback and volume; library and queue with Music Assistant
- **Weather, sensors, batteries, energy, electricity tariff (Tempo)** — Values and charts
- **People, calendars, to-do lists, automations** — Presence, agenda, on/off
- Anything else through the template and button widgets

---

## 📊 Testing & Quality

### Unit Tests (Vitest)
```bash
npm run test                # Watch mode
npm run test:run           # Single run
npm run test:coverage      # Coverage report
```

### Type Safety
```bash
npm run type-check         # Full TypeScript check
npm run sync              # Sync HA types from instance
```

### Code Quality
```bash
npm run lint              # ESLint validation
npm run prettier          # Auto-format code
npm run prettier:check    # Check formatting
```

### CI/CD
- **GitHub Actions** runs unit tests, lint and type-check on every pull request
- The same workflow also runs the Playwright, visual, integration (pytest) and real Home Assistant tests
- Add-on release builds multi-arch Docker images (amd64, aarch64)

---

## 🐛 Troubleshooting

### Dashboard not connecting to Home Assistant

**Check:**
1. `VITE_HA_URL` is correct (e.g., `http://homeassistant.local:8123`)
2. In add-on mode: Ensure HA instance is accessible via `http://homeassistant:8123`
3. In manual mode: Token is valid and not expired
4. Browser console for WebSocket connection errors

### Widgets not updating

- Check entity names are correct in widget config
- Verify Home Assistant logs for entity errors
- Restart the add-on or dev server

### Build/Deploy fails

- Clear `node_modules` and reinstall: `rm -rf node_modules && npm install`
- Check `npm run type-check` for TypeScript errors
- Verify SSH credentials for manual deploy

---

## 📝 Development Workflow

### Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Make changes + test: `npm run test:run && npm run test:e2e:dashboard`
4. Check quality: `npm run lint && npm run type-check`
5. Commit: `git commit -m "feat: add my feature"`
6. Push: `git push origin feature/my-feature`
7. Open a Pull Request

### Releases

Semantic versioning (SemVer) with automated Docker builds:

```bash
npm run create-tag              # patch: 4.4.0 → 4.4.1
npm run create-tag -- --minor   # 4.4.0 → 4.5.0
npm run create-tag -- --major   # 4.4.0 → 5.0.0
```

The script updates the version, commits, tags and pushes from an up-to-date `main`.
GitHub Actions then runs the checks, builds the Docker images for ghcr.io, zips the
integration for HACS and publishes the GitHub release. The **Create Release Tag**
workflow does the same from the Actions tab, without a local clone.

Never create the tag by hand: the version in the manifests would not follow.

---

## 📄 License

MIT License — See [LICENSE](LICENSE) for details

---

## 🙋 Support

- **GitHub Issues**: [Report bugs & request features](https://github.com/thomasv04/ha-react-dashboard/issues)

---

## 🤝 Credits

Built with:
- [Home Assistant](https://www.home-assistant.io/) — Smart home platform
- [@hakit/core](https://github.com/shannonhochkins/ha-component-kit) — HA WebSocket integration
- [React](https://react.dev/) — UI framework
- [Tailwind CSS](https://tailwindcss.com/) — Styling
- [Framer Motion](https://www.framer.com/motion/) — Animations
