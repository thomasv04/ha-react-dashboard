"""L'API qui remplace le serveur Express de l'add-on."""

from __future__ import annotations

import asyncio
import base64
import os
import time
from pathlib import Path

import aiohttp
import pytest

from custom_components.ha_react_dashboard import api
from custom_components.ha_react_dashboard.api import (
    CONFIG_HISTORY_LIMIT,
    async_prune_orphan_uploads,
)
from custom_components.ha_react_dashboard.const import DOMAIN, UPLOAD_DIR

BASE = f"/api/{DOMAIN}"

# 1×1 pixel, le plus petit PNG valide.
PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


@pytest.fixture
def verify_cleanup():
    """Neutralise la vérification de fin de test du harnais, pour ce module seul.

    Le serveur de test aiohttp laisse sous Windows un thread `_run_safe_shutdown_loop`
    que le harnais refuse ; les autres modules gardent la vérification complète.
    """
    yield


def _upload(field: str, payload: bytes, filename: str, content_type: str):
    form = aiohttp.FormData()
    form.add_field(field, payload, filename=filename, content_type=content_type)
    return form


# ── Authentification ──────────────────────────────────────────────────────────


async def test_api_requires_authentication(hass, entry, hass_client_no_auth):
    """Sans jeton HA, l'API doit se taire — c'est la config de la maison."""
    client = await hass_client_no_auth()
    assert (await client.get(f"{BASE}/config")).status == 401
    assert (await client.get(f"{BASE}/profiles")).status == 401
    assert (await client.get(f"{BASE}/settings/current")).status == 401


# ── Config ────────────────────────────────────────────────────────────────────


async def test_config_is_empty_at_first(hass, entry, hass_client):
    client = await hass_client()
    response = await client.get(f"{BASE}/config")
    assert response.status == 200
    assert await response.json() == {"message": "No config yet", "layout": []}


async def test_config_roundtrip(hass, entry, hass_client):
    client = await hass_client()
    config = {"version": 2, "pages": [{"id": "home"}], "layouts": {}}

    assert (await client.put(f"{BASE}/config", json=config)).status == 200
    assert await (await client.get(f"{BASE}/config")).json() == config


async def test_config_survives_a_restart(hass, entry, hass_client):
    """Le store doit relire ce qu'il a écrit, pas juste le garder en mémoire."""
    client = await hass_client()
    await client.put(f"{BASE}/config", json={"version": 2, "pages": []})

    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()

    assert await (await client.get(f"{BASE}/config")).json() == {
        "version": 2,
        "pages": [],
    }


async def test_config_rejects_a_non_object(hass, entry, hass_client):
    client = await hass_client()
    assert (await client.put(f"{BASE}/config", json=["nope"])).status == 400


async def test_config_revision_increases_and_is_exposed(hass, entry, hass_client):
    client = await hass_client()

    assert (await client.get(f"{BASE}/config")).headers["X-Config-Revision"] == "0"

    first = await client.put(f"{BASE}/config", json={"version": 2, "pages": ["a"]})
    assert (await first.json())["revision"] == 1

    await client.put(f"{BASE}/config", json={"version": 2, "pages": ["b"]})
    assert (await client.get(f"{BASE}/config")).headers["X-Config-Revision"] == "2"


async def test_config_rejects_a_stale_revision(hass, entry, hass_client):
    """Deux tablettes en mode édition ne doivent pas s'écraser en silence."""
    client = await hass_client()
    await client.put(f"{BASE}/config", json={"version": 2, "pages": ["a"]})
    await client.put(f"{BASE}/config", json={"version": 2, "pages": ["b"]})

    conflict = await client.put(
        f"{BASE}/config",
        json={"version": 2, "pages": ["perdu"]},
        headers={"X-Expected-Revision": "1"},
    )
    assert conflict.status == 409
    assert (await conflict.json())["current_revision"] == 2

    # Le point de tout l'exercice : rien n'a été écrasé.
    assert (await (await client.get(f"{BASE}/config")).json())["pages"] == ["b"]


async def test_config_accepts_only_one_of_two_simultaneous_saves(
    hass, entry, hass_client, monkeypatch
):
    """Entre la vérification de la révision et sa mise à jour, rien ne doit passer."""
    client = await hass_client()
    await client.put(f"{BASE}/config", json={"version": 2, "pages": []})

    # Une écriture disque lente rend la main : c'est là que la seconde passait.
    store = hass.data[DOMAIN][entry.entry_id]
    saves = []

    async def slow_save(data):
        saves.append(data)
        await asyncio.sleep(0.05)

    monkeypatch.setattr(store._store, "async_save", slow_save)
    responses = await asyncio.gather(
        *(
            client.put(
                f"{BASE}/config",
                json={"version": 2, "pages": [name]},
                headers={"X-Expected-Revision": "1"},
            )
            for name in ("a", "b")
        )
    )
    assert sorted(r.status for r in responses) == [200, 409]
    assert len(saves) == 1


async def test_config_history_archives_and_restores(hass, entry, hass_client):
    client = await hass_client()
    await client.put(f"{BASE}/config", json={"version": 2, "pages": ["original"]})
    await client.put(f"{BASE}/config", json={"version": 2, "pages": ["cassé"]})

    history = await (await client.get(f"{BASE}/config/history")).json()
    assert len(history) == 1
    # La liste sert à choisir un point de restauration, pas à le charger.
    assert "data" not in history[0]

    restore = await client.post(f"{BASE}/config/history/{history[0]['id']}/restore")
    assert restore.status == 200
    assert (await (await client.get(f"{BASE}/config")).json())["pages"] == ["original"]

    # L'état écrasé par la restauration a lui aussi été archivé.
    history = await (await client.get(f"{BASE}/config/history")).json()
    assert len(history) == 2
    assert history[0]["label"] == "avant restauration"


async def test_config_history_ignores_identical_saves(hass, entry, hass_client):
    client = await hass_client()
    for _ in range(3):
        await client.put(f"{BASE}/config", json={"version": 2, "pages": ["a"]})

    assert await (await client.get(f"{BASE}/config/history")).json() == []


async def test_config_history_is_capped(hass, entry, hass_client):
    client = await hass_client()
    for i in range(CONFIG_HISTORY_LIMIT + 5):
        await client.put(f"{BASE}/config", json={"version": 2, "pages": [f"v{i}"]})

    history = await (await client.get(f"{BASE}/config/history")).json()
    assert len(history) == CONFIG_HISTORY_LIMIT
    # Ce sont les plus récents qui restent, pas les plus anciens.
    assert history[0]["id"] > history[-1]["id"]


async def test_config_restore_rejects_unknown_id(hass, entry, hass_client):
    client = await hass_client()
    assert (await client.post(f"{BASE}/config/history/999/restore")).status == 404


# ── Profils ───────────────────────────────────────────────────────────────────


async def test_profiles_crud(hass, entry, hass_client):
    client = await hass_client()

    created = await (
        await client.post(f"{BASE}/profiles", json={"label": "Salon", "data": {"a": 1}})
    ).json()
    assert created["label"] == "Salon"
    profile_id = created["id"]

    listed = await (await client.get(f"{BASE}/profiles")).json()
    assert len(listed) == 1
    assert listed[0]["label"] == "Salon"
    assert listed[0]["created_at"]
    # La liste ne transporte pas les données : elle sert juste au sélecteur.
    assert "data" not in listed[0]

    full = await (await client.get(f"{BASE}/profiles/{profile_id}")).json()
    assert full["data"] == {"a": 1}

    assert (
        await client.put(f"{BASE}/profiles/{profile_id}", json={"label": "Cuisine"})
    ).status == 200
    updated = await (await client.get(f"{BASE}/profiles/{profile_id}")).json()
    assert updated["label"] == "Cuisine"
    # Une mise à jour partielle ne doit pas effacer les données.
    assert updated["data"] == {"a": 1}

    assert (await client.delete(f"{BASE}/profiles/{profile_id}")).status == 200
    assert await (await client.get(f"{BASE}/profiles")).json() == []


async def test_profiles_missing_fields_and_unknown_id(hass, entry, hass_client):
    client = await hass_client()
    assert (await client.post(f"{BASE}/profiles", json={"label": "x"})).status == 400
    assert (await client.get(f"{BASE}/profiles/nope")).status == 404
    assert (await client.put(f"{BASE}/profiles/nope", json={})).status == 404
    assert (await client.delete(f"{BASE}/profiles/nope")).status == 404


# ── Réglages par appareil ─────────────────────────────────────────────────────


async def test_settings_are_per_device(hass, entry, hass_client):
    client = await hass_client()

    assert await (await client.get(f"{BASE}/settings/current?device_id=tablette")).json() == {
        "message": "No settings",
        "revision": 0,
    }

    saved = await (
        await client.put(
            f"{BASE}/settings/current",
            json={"device_id": "tablette", "data": {"volume": 3}},
        )
    ).json()
    assert saved == {"success": True, "revision": 1}

    read = await (await client.get(f"{BASE}/settings/current?device_id=tablette")).json()
    assert read["data"] == {"volume": 3}
    assert read["revision"] == 1

    # Un autre appareil garde ses propres réglages.
    other = await (await client.get(f"{BASE}/settings/current?device_id=telephone")).json()
    assert other["revision"] == 0


async def test_settings_reject_a_stale_revision(hass, entry, hass_client):
    """Deux tablettes qui écrivent en même temps ne doivent pas s'écraser."""
    client = await hass_client()
    await client.put(
        f"{BASE}/settings/current", json={"device_id": "t", "data": {"v": 1}}
    )

    conflict = await client.put(
        f"{BASE}/settings/current",
        json={"device_id": "t", "data": {"v": 2}, "expected_revision": 0},
    )
    assert conflict.status == 409
    assert (await conflict.json())["current_revision"] == 1

    # Sans révision attendue, on écrase volontairement.
    forced = await client.put(
        f"{BASE}/settings/current", json={"device_id": "t", "data": {"v": 3}}
    )
    assert (await forced.json())["revision"] == 2


async def test_settings_sanitize_the_device_id(hass, entry, hass_client):
    """Un identifiant douteux retombe sur `default` au lieu de créer une clé."""
    client = await hass_client()
    await client.put(
        f"{BASE}/settings/current",
        json={"device_id": "../../etc/passwd", "data": {"v": 1}},
    )
    stored = hass.data[DOMAIN][entry.entry_id].collection("settings")
    assert list(stored) == ["default"]


async def test_settings_reject_invalid_data(hass, entry, hass_client):
    client = await hass_client()
    response = await client.put(f"{BASE}/settings/current", json={"data": "nope"})
    assert response.status == 400


async def test_settings_broadcast_applies_to_every_device(hass, entry, hass_client):
    client = await hass_client()
    for device in ("salon", "cuisine"):
        await client.put(
            f"{BASE}/settings/current", json={"device_id": device, "data": {"theme": "dark"}}
        )

    res = await client.post(f"{BASE}/settings/broadcast", json={"data": {"theme": "ocean"}})
    assert res.status == 200
    assert (await res.json())["devices"] == 2

    for device in ("salon", "cuisine"):
        got = await (await client.get(f"{BASE}/settings/current?device_id={device}")).json()
        assert got["data"] == {"theme": "ocean"}
        # Révision incrémentée : un appareil resté ouvert sera refusé (409) au
        # lieu de réimposer silencieusement ses anciens réglages.
        assert got["revision"] == 2


async def test_settings_broadcast_requires_admin(hass, entry, hass_client, hass_admin_user):
    client = await hass_client()
    await client.put(
        f"{BASE}/settings/current", json={"device_id": "salon", "data": {"theme": "dark"}}
    )

    hass_admin_user.groups = []
    res = await client.post(f"{BASE}/settings/broadcast", json={"data": {"theme": "ocean"}})
    assert res.status == 403

    got = await (await client.get(f"{BASE}/settings/current?device_id=salon")).json()
    assert got["data"] == {"theme": "dark"}


async def test_settings_broadcast_rejects_invalid_data(hass, entry, hass_client):
    client = await hass_client()
    assert (await client.post(f"{BASE}/settings/broadcast", json={"data": "nope"})).status == 400


# ── Traductions ───────────────────────────────────────────────────────────────


async def test_translation_overrides_roundtrip(hass, entry, hass_client):
    client = await hass_client()
    assert await (await client.get(f"{BASE}/translations/overrides")).json() == {
        "overrides": {}
    }

    assert (
        await client.put(
            f"{BASE}/translations/overrides",
            json={"overrides": {"widgets.light.label": "Lumière"}},
        )
    ).status == 200

    assert await (await client.get(f"{BASE}/translations/overrides")).json() == {
        "overrides": {"widgets.light.label": "Lumière"}
    }


async def test_translation_overrides_reject_non_strings(hass, entry, hass_client):
    client = await hass_client()
    response = await client.put(
        f"{BASE}/translations/overrides", json={"overrides": {"a": 12}}
    )
    assert response.status == 400


# ── Téléversements ────────────────────────────────────────────────────────────


async def test_background_upload_and_delete(hass, entry, hass_client):
    client = await hass_client()

    response = await client.post(
        f"{BASE}/uploads/background", data=_upload("image", PNG, "bg.png", "image/png")
    )
    assert response.status == 201
    url = (await response.json())["url"]
    # Forme conservée entre add-on et carte ; le frontend la résout à l'affichage.
    assert url.startswith("/uploads/")

    filename = url.rsplit("/", 1)[-1]
    on_disk = Path(hass.config.path(UPLOAD_DIR, "uploads", filename))
    assert on_disk.is_file()
    assert on_disk.read_bytes() == PNG

    # Servi en statique, sans authentification : un `url()` CSS ne peut pas
    # porter d'en-tête.
    served = await client.get(f"/{DOMAIN}_files/{filename}")
    assert served.status == 200
    assert await served.read() == PNG

    assert (await client.delete(f"{BASE}/uploads/background/{filename}")).status == 200
    assert not on_disk.exists()
    assert (await client.delete(f"{BASE}/uploads/background/{filename}")).status == 404


async def test_upload_refuses_to_go_past_the_quota(hass, entry, hass_client, monkeypatch):
    """Images et icônes partagent le même plafond ; le fichier refusé n'est pas écrit."""
    monkeypatch.setattr(api, "MAX_TOTAL_BYTES", 2 * len(PNG))
    client = await hass_client()

    async def send(kind: str, field: str) -> int:
        data = _upload(field, PNG, "f.png", "image/png")
        return (await client.post(f"{BASE}/uploads/{kind}", data=data)).status

    assert await send("background", "image") == 201
    assert await send("icons", "icon") == 201
    assert await send("background", "image") == 507
    assert len(list(Path(hass.config.path(UPLOAD_DIR, "uploads")).glob("*.png"))) == 1


async def test_simultaneous_uploads_share_the_quota(hass, entry, hass_client, monkeypatch):
    """Le second envoi compte la place du premier, encore en cours d'écriture."""
    monkeypatch.setattr(api, "MAX_TOTAL_BYTES", len(PNG))
    client = await hass_client()
    write_bytes = Path.write_bytes

    async def send(kind, field):
        data = _upload(field, PNG, "f.png", "image/png")
        return (await client.post(f"{BASE}/uploads/{kind}", data=data)).status

    def _full_disk(path, data):
        raise OSError("disque plein")

    # Une écriture ratée rend sa place.
    monkeypatch.setattr(Path, "write_bytes", _full_disk)
    assert await send("background", "image") == 500

    def _slow(path, data):
        time.sleep(0.5)
        return write_bytes(path, data)

    monkeypatch.setattr(Path, "write_bytes", _slow)
    statuses = await asyncio.gather(send("background", "image"), send("icons", "icon"))
    assert sorted(statuses) == [201, 507]


async def test_prune_removes_only_old_unreferenced_files(hass, entry, hass_client):
    client = await hass_client()
    store = hass.data[DOMAIN][entry.entry_id]
    folder = Path(hass.config.path(UPLOAD_DIR, "uploads"))

    async def send(old: bool = True) -> str:
        data = _upload("image", PNG, "f.png", "image/png")
        response = await client.post(f"{BASE}/uploads/background", data=data)
        name = (await response.json())["url"].rsplit("/", 1)[-1]
        if old:
            os.utime(folder / name, (time.time() - 2 * 86400,) * 2)
        return name

    used, archived, in_profile, orphan = [await send() for _ in range(4)]
    recent = await send(old=False)

    # Sans configuration, rien ne dit ce qui sert : tout reste.
    assert await async_prune_orphan_uploads(hass, store) == 0

    await client.put(f"{BASE}/config", json={"version": 2, "image": archived})
    await client.put(f"{BASE}/config", json={"version": 2, "image": used})
    await client.post(
        f"{BASE}/profiles", json={"label": "Soir", "data": {"image": in_profile}}
    )

    assert await async_prune_orphan_uploads(hass, store) == 1
    kept = {used, archived, in_profile, recent}
    assert {f.name for f in folder.glob("*.png")} == kept
    assert {i["filename"] for i in store.get("images")} == kept
    assert orphan not in kept


async def test_background_upload_rejects_other_types(hass, entry, hass_client):
    client = await hass_client()
    response = await client.post(
        f"{BASE}/uploads/background",
        data=_upload("image", b"<svg/>", "x.svg", "image/svg+xml"),
    )
    assert response.status == 400


async def test_background_upload_needs_a_file(hass, entry, hass_client):
    client = await hass_client()
    form = aiohttp.FormData()
    form.add_field("image", "pas un fichier")
    assert (await client.post(f"{BASE}/uploads/background", data=form)).status == 400


# En-tête d'un `.glb` : magie, version 2, longueur totale.
GLB = b"glTF" + (2).to_bytes(4, "little") + (12).to_bytes(4, "little")


async def test_model_upload_is_served_and_deleted_like_an_image(hass, entry, hass_client):
    client = await hass_client()
    response = await client.post(
        f"{BASE}/uploads/model",
        data=_upload("model", GLB, "maison.glb", "application/octet-stream"),
    )
    assert response.status == 201
    url = (await response.json())["url"]
    assert url.startswith("/uploads/") and url.endswith(".glb")

    filename = url.rsplit("/", 1)[-1]
    served = await client.get(f"/{DOMAIN}_files/{filename}")
    assert served.status == 200
    assert await served.read() == GLB

    assert (await client.delete(f"{BASE}/uploads/background/{filename}")).status == 200


async def test_model_upload_goes_past_the_16_mb_request_limit(hass, entry, hass_client):
    """Une maison texturée dépasse vite le plafond par défaut de Home Assistant."""
    client = await hass_client()
    big = GLB + bytes(17 * 1024 * 1024)
    response = await client.post(
        f"{BASE}/uploads/model",
        data=_upload("model", big, "maison.glb", "model/gltf-binary"),
    )
    assert response.status == 201


async def test_model_upload_rejects_what_is_not_a_glb(hass, entry, hass_client):
    client = await hass_client()
    response = await client.post(
        f"{BASE}/uploads/model",
        data=_upload("model", b"<html>", "maison.glb", "application/octet-stream"),
    )
    assert response.status == 400


async def test_icons_upload_list_and_delete(hass, entry, hass_client):
    client = await hass_client()

    response = await client.post(
        f"{BASE}/uploads/icons", data=_upload("icon", PNG, "lampe.png", "image/png")
    )
    assert response.status == 201
    created = await response.json()
    assert created["originalName"] == "lampe.png"
    assert created["url"].startswith("/uploads/icons/")

    listed = await (await client.get(f"{BASE}/uploads/icons")).json()
    assert len(listed) == 1
    assert listed[0]["url"] == created["url"]

    filename = created["filename"]
    served = await client.get(f"/{DOMAIN}_files/icons/{filename}")
    assert served.status == 200

    assert (await client.delete(f"{BASE}/uploads/icons/{filename}")).status == 200
    assert await (await client.get(f"{BASE}/uploads/icons")).json() == []


async def test_icons_reject_svg(hass, entry, hass_client):
    """Un SVG non nettoyé servi en même origine, c'est une XSS."""
    client = await hass_client()
    response = await client.post(
        f"{BASE}/uploads/icons",
        data=_upload("icon", b"<svg onload=alert(1)/>", "x.svg", "image/svg+xml"),
    )
    assert response.status == 400


async def test_upload_delete_rejects_a_path(hass, entry, hass_client):
    """Aucun moyen de sortir du dossier des téléversements."""
    client = await hass_client()
    response = await client.delete(f"{BASE}/uploads/background/..%2F..%2Fsecrets.yaml")
    assert response.status in (400, 404)


# ── Bundle ────────────────────────────────────────────────────────────────────


async def test_bundle_is_served(hass, entry, hass_client):
    """L'entrée JS doit être servie — c'est elle qui enregistre la carte."""
    client = await hass_client()
    response = await client.get(f"/{DOMAIN}_static/ha-react-dashboard.js")
    assert response.status == 200
    body = await response.text()
    assert "ha-react-dashboard-panel" in body


# ── Rôles ─────────────────────────────────────────────────────────────────────
# `HomeAssistantView` authentifie mais ne distingue pas les rôles : sans garde
# explicite, tout utilisateur Home Assistant pouvait réécrire la configuration
# partagée du dashboard.


async def test_shared_writes_require_an_admin(
    hass, entry, hass_client, hass_admin_user
):
    """Un utilisateur non administrateur ne peut pas écrire la config partagée."""
    client = await hass_client()
    hass_admin_user.groups = []  # rétrograde l'utilisateur du client

    assert (await client.put(f"{BASE}/config", json={"version": 2})).status == 403
    assert (await client.post(f"{BASE}/profiles", json={"name": "X"})).status == 403
    assert (
        await client.put(f"{BASE}/translations/overrides", json={})
    ).status == 403


async def test_device_settings_stay_open_to_everyone(
    hass, entry, hass_client, hass_admin_user
):
    """Les réglages d'appareil ne sont pas partagés : ils restent accessibles.

    Les verrouiller empêcherait une tablette murale ou le téléphone d'un proche
    de choisir son propre thème.
    """
    client = await hass_client()
    hass_admin_user.groups = []

    res = await client.put(
        f"{BASE}/settings/current",
        json={"device_id": "salon", "data": {"theme": "dark"}},
    )
    assert res.status == 200


async def test_an_admin_still_writes(hass, entry, hass_client):
    """Le garde ne doit pas bloquer le cas normal."""
    client = await hass_client()
    assert (await client.put(f"{BASE}/config", json={"version": 2})).status == 200
