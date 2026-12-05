from pathlib import Path

import yaml


ROOT = Path(__file__).resolve().parents[1]


def _compose() -> dict:
    return yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))


def _default_services(compose: dict) -> set[str]:
    default = set()
    for name, service in compose["services"].items():
        profiles = service.get("profiles") or []
        if not profiles:
            default.add(name)
    return default


def test_simulator_is_legacy_profile_only() -> None:
    compose = _compose()
    assert compose["services"]["simulator"]["profiles"] == ["legacy"]
    assert "simulator" not in _default_services(compose)
    assert "s7-plc-sim" in _default_services(compose)
    assert "postgres" in _default_services(compose)


def test_s7_plc_sim_does_not_depend_on_simulator() -> None:
    compose = _compose()
    depends_on = compose["services"]["s7-plc-sim"]["depends_on"]
    assert "simulator" not in depends_on
    assert "postgres" in depends_on


def test_s7_plc_sim_legacy_db100_sync_defaults_off() -> None:
    compose = _compose()
    env = compose["services"]["s7-plc-sim"]["environment"]
    assert env["LEGACY_DB100_SYNC"] == "${LEGACY_DB100_SYNC:-false}"
    assert env["SIMULATOR_URL"] == "http://simulator:8100"
    assert env["VPLC_CONTROL_PORT"] == "8200"


def test_item_three_and_four_services_remain_default() -> None:
    compose = _compose()
    default_services = _default_services(compose)
    for name in ("grafana", "prometheus", "node-exporter", "sync-worker"):
        assert name in default_services
        assert not compose["services"][name].get("profiles")
