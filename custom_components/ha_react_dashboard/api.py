"""Vues HTTP — l'équivalent HA des routes Express de l'add-on.

Le bundle React tourne ici sur l'origine de Home Assistant : le serveur Express
de l'add-on n'est plus joignable. Ces vues rejouent le même contrat REST sous
`/api/ha_react_dashboard/`, avec l'authentification HA native.
"""

from __future__ import annotations

import json
import logging
import re
import time
import uuid
from functools import wraps
from pathlib import Path
from typing import Any

from aiohttp import web

from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from .const import (
    DOMAIN,
    GLB_MAGIC,
    ICON_TYPES,
    IMAGE_TYPES,
    MAX_ICON_SIZE,
    MAX_IMAGE_SIZE,
    MAX_MODEL_SIZE,
    MAX_TOTAL_BYTES,
    MODEL_TYPES,
    ORPHAN_GRACE_SECONDS,
    UPLOAD_DIR,
)
from .music import async_register_music_views
from .store import DashboardStore

_LOGGER = logging.getLogger(__name__)

BASE = f"/api/{DOMAIN}"
DEVICE_ID_RE = re.compile(r"^[\w-]{1,128}$")

#: Nombre d'états de configuration conservés. Doit rester aligné sur
#: `CONFIG_HISTORY_LIMIT` de `server/db.js` — les deux backends servent le même
#: frontend.
CONFIG_HISTORY_LIMIT = 20


def _uploads_path(hass: HomeAssistant) -> Path:
    return Path(hass.config.path(UPLOAD_DIR, "uploads"))


def _safe_name(filename: str) -> str | None:
    """Refuse tout ce qui n'est pas un simple nom de fichier."""
    if not filename or "/" in filename or "\\" in filename or filename.startswith("."):
        return None
    return filename


def require_admin(handler):
    """Réserve un point d'entrée aux administrateurs.

    `HomeAssistantView` authentifie déjà (`requires_auth` vaut True par
    défaut), mais ne distingue pas les rôles : n'importe quel utilisateur
    Home Assistant pouvait réécrire la configuration partagée du dashboard.
    Le verrou `is_admin` du frontend ne fait que masquer des boutons.

    Volontairement **non** appliqué à `/settings/current` : ces réglages sont
    propres à un appareil (thème, performances), pas partagés. Les verrouiller
    empêcherait une tablette murale ou le téléphone d'un proche de choisir son
    propre affichage.
    """

    @wraps(handler)
    async def wrapper(self, request: web.Request, *args: Any, **kwargs: Any) -> web.Response:
        user = request.get("hass_user")
        if user is None or not user.is_admin:
            return self.json(
                {"error": "Admin privileges required"}, status_code=403
            )
        return await handler(self, request, *args, **kwargs)

    return wrapper


class _Base(HomeAssistantView):
    """Vue partageant l'accès au store."""

    def __init__(self, hass: HomeAssistant, store: DashboardStore) -> None:
        self.hass = hass
        self.store = store


# ── Config ────────────────────────────────────────────────────────────────────


class _ConfigWriter(_Base):
    """Écriture historisée de la configuration.

    Même contrat que l'add-on (`server/routes/config.js`), à deux détails de
    stockage près — ici un `Store` HA, là SQLite. Le frontend ne sait pas lequel
    des deux lui répond : ils doivent se comporter à l'identique.
    """

    async def _write(self, config: dict[str, Any], label: str | None = None) -> int:
        """Archive l'état courant puis écrit le nouveau. Renvoie la révision."""
        current = self.store.get("config")
        # Une seule écriture : quatre d'affilée rendaient la main entre la
        # vérification de la révision et sa mise à jour, et deux tablettes
        # passaient alors toutes les deux.
        values: dict[str, Any] = {}

        # Deux enregistrements identiques d'affilée ne méritent pas deux
        # entrées : les places disponibles seraient consommées sans qu'aucun
        # état distinct ne devienne récupérable.
        if current is not None and current != config:
            history = list(self.store.get("config_history", []))
            entry_id = self.store.get("config_history_seq", 0) + 1
            history.append(
                {
                    "id": entry_id,
                    "data": current,
                    "version": current.get("version", 2),
                    "size": len(str(current)),
                    "label": label,
                    "created_at": dt_util.utcnow().isoformat(),
                }
            )
            values["config_history"] = history[-CONFIG_HISTORY_LIMIT:]
            values["config_history_seq"] = entry_id

        revision = self.store.get("config_revision", 0) + 1
        await self.store.async_update({**values, "config": config, "config_revision": revision})
        return revision


class ConfigView(_ConfigWriter):
    url = f"{BASE}/config"
    name = f"api:{DOMAIN}:config"

    async def get(self, request: web.Request) -> web.Response:
        revision = str(self.store.get("config_revision", 0))
        config = self.store.get("config")
        if config is None:
            return self.json(
                {"message": "No config yet", "layout": []},
                headers={"X-Config-Revision": revision},
            )
        return self.json(config, headers={"X-Config-Revision": revision})

    @require_admin
    async def put(self, request: web.Request) -> web.Response:
        body = await request.json()
        if not isinstance(body, dict):
            return self.json({"error": "Invalid config"}, status_code=400)

        # En-tête absent = client antérieur à la 2.2.0, ou import volontairement
        # écrasant. On n'impose pas : refuser casserait les versions déjà
        # déployées sans rien protéger de plus.
        expected = request.headers.get("X-Expected-Revision")
        if expected is not None:
            current = self.store.get("config_revision", 0)
            try:
                stale = current != int(expected)
            except ValueError:
                return self.json(
                    {"error": "Invalid X-Expected-Revision"}, status_code=400
                )
            if stale:
                return self.json(
                    {
                        "error": "Conflict",
                        "current_revision": current,
                        "message": "Config was modified by another device",
                    },
                    status_code=409,
                )

        revision = await self._write(body)
        return self.json(
            {"success": True, "revision": revision},
            headers={"X-Config-Revision": str(revision)},
        )


class ConfigHistoryView(_Base):
    url = f"{BASE}/config/history"
    name = f"api:{DOMAIN}:config:history"

    @require_admin
    async def get(self, request: web.Request) -> web.Response:
        """Liste les états archivés, du plus récent au plus ancien.

        Les données elles-mêmes ne sont pas renvoyées : la liste sert à choisir
        un point de restauration, pas à le charger.
        """
        history = self.store.get("config_history", [])
        return self.json(
            [
                {k: v for k, v in entry.items() if k != "data"}
                for entry in reversed(history)
            ]
        )


class ConfigRestoreView(_ConfigWriter):
    url = f"{BASE}/config/history/{{entry_id}}/restore"
    name = f"api:{DOMAIN}:config:restore"

    @require_admin
    async def post(self, request: web.Request, entry_id: str) -> web.Response:
        try:
            wanted = int(entry_id)
        except ValueError:
            return self.json({"error": "Invalid history id"}, status_code=400)

        entry = next(
            (e for e in self.store.get("config_history", []) if e.get("id") == wanted),
            None,
        )
        if entry is None:
            return self.json({"error": "History entry not found"}, status_code=404)

        # La restauration passe par le chemin d'écriture normal : l'état courant
        # est donc lui-même archivé. Se tromper de point de restauration reste
        # rattrapable.
        revision = await self._write(entry["data"], label="avant restauration")
        return self.json({"success": True, "revision": revision})


# ── Profils ───────────────────────────────────────────────────────────────────


class ProfilesView(_Base):
    url = f"{BASE}/profiles"
    name = f"api:{DOMAIN}:profiles"

    async def get(self, request: web.Request) -> web.Response:
        profiles = self.store.collection("profiles")
        return self.json(
            [
                {k: v for k, v in profile.items() if k != "data"}
                for profile in profiles.values()
            ]
        )

    @require_admin
    async def post(self, request: web.Request) -> web.Response:
        body = await request.json()
        label, data = body.get("label"), body.get("data")
        if not label or data is None:
            return self.json({"error": "Missing label or data"}, status_code=400)

        profile_id = str(uuid.uuid4())
        now = dt_util.utcnow().isoformat()
        await self.store.async_set_item(
            "profiles",
            profile_id,
            {
                "id": profile_id,
                "label": label,
                "data": data,
                "created_at": now,
                "updated_at": now,
            },
        )
        return self.json({"id": profile_id, "label": label}, status_code=201)


class ProfileView(_Base):
    url = f"{BASE}/profiles/{{profile_id}}"
    name = f"api:{DOMAIN}:profile"

    async def get(self, request: web.Request, profile_id: str) -> web.Response:
        profile = self.store.collection("profiles").get(profile_id)
        if profile is None:
            return self.json({"error": "Profile not found"}, status_code=404)
        return self.json(profile)

    @require_admin
    async def put(self, request: web.Request, profile_id: str) -> web.Response:
        profile = self.store.collection("profiles").get(profile_id)
        if profile is None:
            return self.json({"error": "Profile not found"}, status_code=404)

        body = await request.json()
        updated = {**profile}
        if body.get("label") is not None:
            updated["label"] = body["label"]
        if body.get("data") is not None:
            updated["data"] = body["data"]
        updated["updated_at"] = dt_util.utcnow().isoformat()
        await self.store.async_set_item("profiles", profile_id, updated)
        return self.json({"success": True})

    @require_admin
    async def delete(self, request: web.Request, profile_id: str) -> web.Response:
        if not await self.store.async_delete_item("profiles", profile_id):
            return self.json({"error": "Profile not found"}, status_code=404)
        return self.json({"success": True})


# ── Réglages par appareil ─────────────────────────────────────────────────────


class SettingsView(_Base):
    url = f"{BASE}/settings/current"
    name = f"api:{DOMAIN}:settings"

    @staticmethod
    def _device_id(raw: Any) -> str:
        return raw if isinstance(raw, str) and DEVICE_ID_RE.match(raw) else "default"

    async def get(self, request: web.Request) -> web.Response:
        device_id = self._device_id(request.query.get("device_id"))
        settings = self.store.collection("settings").get(device_id)
        if settings is None:
            return self.json({"message": "No settings", "revision": 0})
        return self.json(settings)

    async def put(self, request: web.Request) -> web.Response:
        body = await request.json()
        data = body.get("data")
        if not isinstance(data, dict):
            return self.json({"error": "Invalid settings data"}, status_code=400)

        device_id = self._device_id(body.get("device_id"))
        current = self.store.collection("settings").get(device_id)
        expected = body.get("expected_revision")

        # Même garde-fou que l'add-on : deux tablettes qui écrivent en même
        # temps ne doivent pas s'écraser en silence.
        if current and expected is not None and current.get("revision") != expected:
            return self.json(
                {
                    "error": "Conflict",
                    "current_revision": current.get("revision"),
                    "message": "Settings were modified by another device",
                },
                status_code=409,
            )

        revision = (current or {}).get("revision", 0) + 1
        await self.store.async_set_item(
            "settings",
            device_id,
            {"device_id": device_id, "data": data, "revision": revision},
        )
        return self.json({"success": True, "revision": revision})


class SettingsBroadcastView(_Base):
    """Recopie des réglages courants sur tous les appareils connus.

    Réservé aux administrateurs, contrairement au reste des réglages : écrire
    les siens n'engage que soi, les imposer à toute la maison est une autre
    affaire.
    """

    url = f"{BASE}/settings/broadcast"
    name = f"api:{DOMAIN}:settings:broadcast"

    @require_admin
    async def post(self, request: web.Request) -> web.Response:
        body = await request.json()
        data = body.get("data") if isinstance(body, dict) else None
        if not isinstance(data, dict):
            return self.json({"error": "Invalid settings data"}, status_code=400)

        settings = dict(self.store.collection("settings"))
        for device_id, entry in settings.items():
            settings[device_id] = {
                "device_id": device_id,
                "data": data,
                # Révision incrémentée : un appareil resté ouvert verra un 409 à
                # sa prochaine écriture et rechargera, au lieu de réimposer
                # silencieusement ses anciens réglages.
                "revision": entry.get("revision", 0) + 1,
            }
        await self.store.async_set("settings", settings)
        return self.json({"success": True, "devices": len(settings)})


# ── Traductions ───────────────────────────────────────────────────────────────


class TranslationsView(_Base):
    url = f"{BASE}/translations/overrides"
    name = f"api:{DOMAIN}:translations"

    async def get(self, request: web.Request) -> web.Response:
        return self.json({"overrides": self.store.get("translations", {})})

    @require_admin
    async def put(self, request: web.Request) -> web.Response:
        body = await request.json()
        overrides = body.get("overrides") if isinstance(body, dict) else None
        if not isinstance(overrides, dict):
            return self.json({"error": "Invalid overrides data"}, status_code=400)
        if any(
            not isinstance(k, str)
            or not isinstance(v, str)
            or len(k) > 256
            or len(v) > 2048
            for k, v in overrides.items()
        ):
            return self.json(
                {"error": "All keys and values must be strings"}, status_code=400
            )
        await self.store.async_set("translations", overrides)
        return self.json({"success": True})


# ── Téléversements ────────────────────────────────────────────────────────────


#: Clé du store → sous-dossier des fichiers.
UPLOAD_KINDS = {"images": "", "icons": "icons"}


async def async_prune_orphan_uploads(hass: HomeAssistant, store: DashboardStore) -> int:
    """Supprime les fichiers que plus rien ne référence. Renvoie leur nombre.

    Même règle que `pruneOrphanUploads` de l'add-on : le nom du fichier, un UUID,
    est cherché dans tout ce que le dashboard enregistre, historique compris.
    """
    # Pas de configuration : installation neuve, ou store perdu. Ne rien supprimer.
    if store.get("config") is None:
        return 0
    saved = [
        store.get(key)
        for key in ("config", "config_history", "profiles", "settings")
    ]
    files = {kind: list(store.get(kind, [])) for kind in UPLOAD_KINDS}
    root = _uploads_path(hass)

    def _prune() -> dict[str, list[dict[str, Any]]]:
        haystack = json.dumps(saved)
        cutoff = time.time() - ORPHAN_GRACE_SECONDS

        def _keep(file: dict[str, Any], subdir: str) -> bool:
            if file["filename"] in haystack:
                return True
            path = root / subdir / file["filename"]
            try:
                # Téléversé avant d'être enregistré dans la configuration : un
                # fichier récent vient peut-être d'être choisi.
                if path.stat().st_mtime > cutoff:
                    return True
                path.unlink()
            except FileNotFoundError:
                pass
            except OSError as err:
                _LOGGER.warning("Fichier inutilisé non supprimé, %s : %s", path, err)
                return True
            return False

        return {
            kind: [f for f in files[kind] if _keep(f, subdir)]
            for kind, subdir in UPLOAD_KINDS.items()
        }

    kept = await hass.async_add_executor_job(_prune)
    removed = sum(len(files[kind]) - len(kept[kind]) for kind in UPLOAD_KINDS)
    if removed:
        await store.async_update(kept)
        _LOGGER.info("%s fichier(s) inutilisé(s) supprimé(s)", removed)
    return removed


class _UploadBase(_Base):
    """Écriture et suppression de fichiers, hors boucle d'événements."""

    async def _save(
        self,
        request: web.Request,
        field: str,
        allowed: dict[str, str],
        max_size: int,
        subdir: str = "",
        magic: bytes | None = None,
    ) -> tuple[dict[str, Any] | None, web.Response | None]:
        data = await request.post()
        file = data.get(field)
        if not isinstance(file, web.FileField):
            return None, self.json({"error": "No file received."}, status_code=400)

        extension = allowed.get(file.content_type)
        if extension is None:
            return None, self.json(
                {"error": f"Unsupported file type: {file.content_type}"},
                status_code=400,
            )

        # Hors de la boucle : une maquette pèse jusqu'à 50 Mo.
        payload = await self.hass.async_add_executor_job(file.file.read, max_size + 1)
        if len(payload) > max_size:
            return None, self.json({"error": "File too large."}, status_code=413)
        if magic is not None and not payload.startswith(magic):
            return None, self.json({"error": "Not a .glb file."}, status_code=400)
        used = sum(f.get("size", 0) for kind in UPLOAD_KINDS for f in self.store.get(kind, []))
        if used + self.store.pending_upload_bytes + len(payload) > MAX_TOTAL_BYTES:
            limit = MAX_TOTAL_BYTES // (1024 * 1024)
            return None, self.json(
                {
                    "error": "Storage quota exceeded.",
                    "message": f"Delete existing images first — the {limit} MB limit is reached.",
                },
                status_code=507,
            )

        filename = f"{uuid.uuid4()}{extension}"
        directory = _uploads_path(self.hass) / subdir

        def _write() -> None:
            directory.mkdir(parents=True, exist_ok=True)
            (directory / filename).write_bytes(payload)

        # Place réservée pendant l'écriture : sinon deux envois simultanés voyaient
        # le même espace libre. L'appelant inscrit le fichier sans rendre la main.
        self.store.pending_upload_bytes += len(payload)
        try:
            await self.hass.async_add_executor_job(_write)
        finally:
            self.store.pending_upload_bytes -= len(payload)
        return (
            {
                "filename": filename,
                "originalName": file.filename,
                "mimeType": file.content_type,
                "size": len(payload),
            },
            None,
        )

    async def _delete_file(self, subdir: str, filename: str) -> None:
        path = _uploads_path(self.hass) / subdir / filename

        def _unlink() -> None:
            path.unlink(missing_ok=True)

        await self.hass.async_add_executor_job(_unlink)


class BackgroundUploadView(_UploadBase):
    url = f"{BASE}/uploads/background"
    name = f"api:{DOMAIN}:uploads:background"

    @require_admin
    async def post(self, request: web.Request) -> web.Response:
        meta, error = await self._save(request, "image", IMAGE_TYPES, MAX_IMAGE_SIZE)
        if error is not None:
            return error
        assert meta is not None
        images = [*self.store.get("images", []), meta]
        await self.store.async_set("images", images)
        # Forme conservée entre add-on et carte : le frontend résout `/uploads/…`
        # vers la bonne base au moment de l'affichage.
        return self.json({"url": f"/uploads/{meta['filename']}"}, status_code=201)


class ModelUploadView(_UploadBase):
    """Maquette 3D d'une page plan.

    Rangée avec les images : la suppression passe par `BackgroundFileView`.
    """

    url = f"{BASE}/uploads/model"
    name = f"api:{DOMAIN}:uploads:model"

    @require_admin
    async def post(self, request: web.Request) -> web.Response:
        # Home Assistant plafonne les corps de requête à 16 Mo — comme
        # `image_upload`, on relève la limite pour cette seule vue.
        request._client_max_size = MAX_MODEL_SIZE + 1024 * 1024  # noqa: SLF001
        meta, error = await self._save(
            request, "model", MODEL_TYPES, MAX_MODEL_SIZE, magic=GLB_MAGIC
        )
        if error is not None:
            return error
        assert meta is not None
        await self.store.async_set("images", [*self.store.get("images", []), meta])
        return self.json({"url": f"/uploads/{meta['filename']}"}, status_code=201)


class BackgroundFileView(_UploadBase):
    url = f"{BASE}/uploads/background/{{filename}}"
    name = f"api:{DOMAIN}:uploads:background:file"

    @require_admin
    async def delete(self, request: web.Request, filename: str) -> web.Response:
        safe = _safe_name(filename)
        if safe is None:
            return self.json({"error": "Invalid filename."}, status_code=400)
        images = [i for i in self.store.get("images", []) if i["filename"] != safe]
        if len(images) == len(self.store.get("images", [])):
            return self.json({"error": "Image not found."}, status_code=404)
        await self._delete_file("", safe)
        await self.store.async_set("images", images)
        return self.json({"ok": True})


class IconsView(_UploadBase):
    url = f"{BASE}/uploads/icons"
    name = f"api:{DOMAIN}:uploads:icons"

    async def get(self, request: web.Request) -> web.Response:
        return self.json(
            [
                {**icon, "url": f"/uploads/icons/{icon['filename']}"}
                for icon in self.store.get("icons", [])
            ]
        )

    @require_admin
    async def post(self, request: web.Request) -> web.Response:
        meta, error = await self._save(
            request, "icon", ICON_TYPES, MAX_ICON_SIZE, subdir="icons"
        )
        if error is not None:
            return error
        assert meta is not None
        await self.store.async_set("icons", [meta, *self.store.get("icons", [])])
        return self.json(
            {
                "url": f"/uploads/icons/{meta['filename']}",
                "filename": meta["filename"],
                "originalName": meta["originalName"],
            },
            status_code=201,
        )


class IconFileView(_UploadBase):
    url = f"{BASE}/uploads/icons/{{filename}}"
    name = f"api:{DOMAIN}:uploads:icons:file"

    @require_admin
    async def delete(self, request: web.Request, filename: str) -> web.Response:
        safe = _safe_name(filename)
        if safe is None:
            return self.json({"error": "Invalid filename."}, status_code=400)
        icons = [i for i in self.store.get("icons", []) if i["filename"] != safe]
        if len(icons) == len(self.store.get("icons", [])):
            return self.json({"error": "Icon not found."}, status_code=404)
        await self._delete_file("icons", safe)
        await self.store.async_set("icons", icons)
        return self.json({"ok": True})


def async_register_views(hass: HomeAssistant, store: DashboardStore) -> None:
    """Enregistre toutes les vues.

    Les fichiers eux-mêmes ne passent pas par ici : ils sont servis en statique
    (voir `FILES_URL`). Une vue HA est authentifiée pour toutes ses méthodes —
    la rendre publique pour qu'un `<img>` puisse lire une icône ouvrirait aussi
    sa suppression.
    """
    for view in (
        ConfigView,
        ConfigHistoryView,
        ConfigRestoreView,
        ProfilesView,
        ProfileView,
        SettingsView,
        SettingsBroadcastView,
        TranslationsView,
        BackgroundUploadView,
        ModelUploadView,
        BackgroundFileView,
        IconsView,
        IconFileView,
    ):
        hass.http.register_view(view(hass, store))
    # La file complète de Music Assistant, par la connexion de son intégration HA.
    async_register_music_views(hass)
