"""Relais WebSocket des événements du dashboard."""

from __future__ import annotations

import pytest

from custom_components.ha_react_dashboard.const import DOMAIN


@pytest.fixture
async def client(hass, entry, hass_ws_client, hass_read_only_access_token):
    """Connexion WebSocket d'un compte non administrateur."""
    return await hass_ws_client(hass, hass_read_only_access_token)


@pytest.mark.parametrize(
    ("event_type", "data"),
    [
        ("ha_dashboard_toast", {"title": "Courrier"}),
        ("ha_dashboard_doorbell", {"camera": "sonnette"}),
    ],
)
async def test_non_admin_receives_dashboard_events(hass, client, event_type, data):
    await client.send_json_auto_id(
        {"type": f"{DOMAIN}/subscribe", "event_type": event_type}
    )
    assert (await client.receive_json())["success"]

    hass.bus.async_fire(event_type, data)
    message = await client.receive_json()

    assert message["type"] == "event"
    assert message["event"] == {"data": data}


async def test_other_events_are_refused(client):
    await client.send_json_auto_id(
        {"type": f"{DOMAIN}/subscribe", "event_type": "call_service"}
    )
    response = await client.receive_json()

    assert not response["success"]
    assert response["error"]["code"] == "invalid_format"
