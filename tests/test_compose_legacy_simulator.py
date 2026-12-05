from pathlib import Path

import yaml


ROOT = Path(__file__).resolve().parents[1]

DEFAULT_CORE_SERVICES = {
    "postgres",
    "s7-plc-sim",
    "collector",
    "api",
    "dashboard",
}
OBSERVABILITY_SERVICES = {"grafana", "prometheus", "node-exporter"}
SYNC_SERVICES = {"sync-worker"}
LEGACY_SERVICES = {"simulator"}
OPTIONAL_SERVICES = OBSERVABILITY_SERVICES | SYNC_SERVICES | LEGACY_SERVICES


def _compose() -> dict:
    return yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))


def _services_for_profiles(compose: dict, enabled: set[str] | None = None) -> set[str]:
    enabled = enabled or set()
    names: set[str] = set()
    for name, service in compose["services"].items():
        profiles = set(service.get("profiles") or [])
        if not profiles or profiles & enabled:
            names.add(name)
    return names


def _default_services(compose: dict) -> set[str]:
    return _services_for_profiles(compose)


def _published_ports(service: dict) -> set[str]:
    return set(service.get("ports") or [])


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


def test_default_compose_keeps_core_demo_services_only() -> None:
    compose = _compose()
    default_services = _default_services(compose)
    assert default_services == DEFAULT_CORE_SERVICES
    assert default_services.isdisjoint(OPTIONAL_SERVICES)
    for name in OPTIONAL_SERVICES:
        assert compose["services"][name].get("profiles")


def test_observability_profile_starts_grafana_stack_only() -> None:
    compose = _compose()
    for name in OBSERVABILITY_SERVICES:
        assert compose["services"][name]["profiles"] == ["observability"]
    started = _services_for_profiles(compose, {"observability"})
    assert started == DEFAULT_CORE_SERVICES | OBSERVABILITY_SERVICES
    assert started.isdisjoint(SYNC_SERVICES | LEGACY_SERVICES)


def test_sync_profile_starts_mock_sync_worker_only() -> None:
    compose = _compose()
    assert compose["services"]["sync-worker"]["profiles"] == ["sync"]
    started = _services_for_profiles(compose, {"sync"})
    assert started == DEFAULT_CORE_SERVICES | SYNC_SERVICES
    assert started.isdisjoint(OBSERVABILITY_SERVICES | LEGACY_SERVICES)


def test_legacy_profile_still_starts_simulator() -> None:
    compose = _compose()
    started = _services_for_profiles(compose, {"legacy"})
    assert started == DEFAULT_CORE_SERVICES | LEGACY_SERVICES
    assert started.isdisjoint(OBSERVABILITY_SERVICES | SYNC_SERVICES)


def test_combined_optional_profiles_include_all_optional_services() -> None:
    compose = _compose()
    started = _services_for_profiles(compose, {"observability", "sync", "legacy"})
    assert started == DEFAULT_CORE_SERVICES | OPTIONAL_SERVICES


def test_default_services_do_not_depend_on_optional_services() -> None:
    compose = _compose()
    for name in DEFAULT_CORE_SERVICES:
        depends_on = compose["services"][name].get("depends_on") or {}
        assert set(depends_on).isdisjoint(OPTIONAL_SERVICES)


def test_default_dashboard_and_vplc_ports_unchanged() -> None:
    compose = _compose()
    assert "3001:3000" in _published_ports(compose["services"]["dashboard"])
    assert "1102:1102" in _published_ports(compose["services"]["s7-plc-sim"])
    assert "8200:8200" in _published_ports(compose["services"]["s7-plc-sim"])
    assert "3000:3000" in _published_ports(compose["services"]["grafana"])
