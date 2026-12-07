"""Relais WebSocket des événements du dashboard.

HA réserve `subscribe_events` sur un événement personnalisé aux administrateurs.
Cette commande ouvre les trois événements du dashboard — et eux seuls — à tout
utilisateur connecté. Un événement qui désigne ses destinataires (`users`)
n'est pas envoyé aux autres comptes.
"""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import Event, HomeAssistant, callback

from .const import DOMAIN

# Mêmes noms que `HA_EVENT_TYPES` (`src/lib/ha-events.ts`).
EVENT_TYPES = (
    "ha_dashboard_toast",
    "ha_dashboard_notification",
    "ha_dashboard_modal",
    "ha_dashboard_doorbell",
)


def _is_for(data: dict[str, Any], user: Any) -> bool:
    """Même règle que `isForUser` (`src/lib/ha-events.ts`)."""
    users = data.get("users")
    if users is None or users == "":
        return True
    if not isinstance(users, (list, tuple)):
        users = [users]
    mine = {value.strip().lower() for value in (user.id, user.name) if value}
    return any(str(entry).strip().lower() in mine for entry in users)


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/subscribe",
        vol.Required("event_type"): vol.In(EVENT_TYPES),
    }
)
@callback
def ws_subscribe(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Relaie un des événements du dashboard à la connexion qui le demande."""

    @callback
    def forward(event: Event) -> None:
        if not _is_for(event.data, connection.user):
            return
        connection.send_message(
            websocket_api.event_message(msg["id"], {"data": event.data})
        )

    connection.subscriptions[msg["id"]] = hass.bus.async_listen(
        msg["event_type"], forward
    )
    connection.send_result(msg["id"])


@callback
def async_register_commands(hass: HomeAssistant) -> None:
    """Déclare les commandes WebSocket de l'intégration."""
    websocket_api.async_register_command(hass, ws_subscribe)
