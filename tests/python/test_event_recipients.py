"""`users` limite les comptes qui reçoivent un événement du dashboard."""

from __future__ import annotations

from types import SimpleNamespace

from custom_components.ha_react_dashboard.websocket import _is_for


def test_is_for():
    user = SimpleNamespace(id="abc", name="Tablette")
    for users in (None, "", "ABC", ["tablette "]):
        assert _is_for({"users": users}, user), users
    for users in ([], ["Paul"]):
        assert not _is_for({"users": users}, user), users
