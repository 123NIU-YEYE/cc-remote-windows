"""Cold settings are account-scoped native reads, never catalog defaults."""
import asyncio
from types import SimpleNamespace

from cc_remote.wrapper import machine as mm
from cc_remote.wrapper.codex_history import CodexHistoryPage
from tests.test_multisession import _mk_ctx, _mk_machine


def test_official_cold_summary_restores_controls_without_resuming(monkeypatch):
    calls = []

    def settings(sid, max_bytes, **kwargs):
        calls.append((sid, max_bytes, kwargs))
        return {"model": "native-model", "effort": "high",
                "service_tier": None, "approval_policy": "never"}

    class Official:
        async def summary_page(self, _sid, **_kwargs):
            return CodexHistoryPage(events=(), turns=(), has_more=False,
                                    oldest_id=None, newest_id=None)

    async def run():
        machine, _ = _mk_machine()
        machine._codex_history = Official()
        machine._codex_rollout_for_wire = lambda _sid: None
        machine._codex_target = lambda _sid: ("account", "native-thread")
        machine._codex_home = lambda _profile: "account-home"
        history = await machine._build_official_codex_history("wire-thread", before=None, limit=4)
        rows = {row["type"]: row for row in history.events}
        assert rows["model"]["model"] == "native-model"
        assert rows["effort"]["effort"] == "high"
        assert rows["fast"]["tier"] == "default"
        assert rows["perm"]["mode"] == "never"
        assert all(row["sid"] == "wire-thread" for row in history.events)
        assert calls == [("native-thread", machine.cfg.history_source_max_bytes,
                          {"codex_home": "account-home"})]
        calls.clear()
        older = await machine._build_official_codex_history("wire-thread", before="old", limit=4)
        assert older.events == []
        assert calls == []
        assert machine.sessions == {}

    monkeypatch.setattr(mm, "codex_session_settings", settings)
    asyncio.run(run())


def test_resident_controls_override_rollout_and_null_effort_is_default(monkeypatch):
    def forbidden(*_args, **_kwargs):
        raise AssertionError("resident controls must not read a stale rollout")

    async def run():
        machine, _ = _mk_machine()
        ctx = _mk_ctx("resident", "resident")
        ctx.engine = "codex"
        ctx.sdk = SimpleNamespace(model="live-model", effort=None, service_tier="priority",
                                  approval="on-request", permission_profile=None)
        rows = {row["type"]: row for row in await machine._codex_history_controls("resident", ctx)}
        assert rows["model"]["model"] == "live-model"
        assert rows["effort"]["effort"] == mm.MODEL_DEFAULT_EFFORT
        assert rows["fast"]["tier"] == "priority"

    monkeypatch.setattr(mm, "codex_session_settings", forbidden)
    asyncio.run(run())


def test_cold_unknown_controls_remain_unknown(monkeypatch):
    async def run():
        machine, _ = _mk_machine()
        assert await machine._codex_history_controls("cold", None) == []

    monkeypatch.setattr(mm, "codex_session_settings", lambda *_args, **_kwargs: {})
    asyncio.run(run())


def test_native_null_effort_preserves_default_provenance(monkeypatch, tmp_path):
    from cc_remote.wrapper import codex_sessions

    path = tmp_path / "rollout.jsonl"
    path.write_text('{"type":"turn_context","payload":'
                    '{"model":"native-model","effort":null,"service_tier":null}}\n')
    monkeypatch.setattr(codex_sessions, "_rollout_path", lambda *_args, **_kwargs: str(path))
    settings = codex_sessions.codex_session_settings("native")
    assert settings["effort_is_default"] is True
    assert "effort" not in settings  # Never send a display sentinel to turn/start.
    with path.open("a") as stream:
        stream.write('{"type":"turn_context","payload":{"effort":"high"}}\n')
    assert codex_sessions.codex_session_settings("native")["effort"] == "high"
    assert "effort_is_default" not in codex_sessions.codex_session_settings("native")
