from __future__ import annotations

import os
import unittest
from unittest.mock import patch

from app import main as collector_main
from app.config import legacy_snapshot_loop_enabled


class FakeStorage:
    def ensure_machine(self, state) -> None:
        return None

    def insert_snapshot(self, state) -> None:
        return None


class StopSource:
    def read(self):
        raise SystemExit()


class LegacySnapshotLoopTests(unittest.TestCase):
    def test_flag_defaults_to_false(self) -> None:
        env = os.environ.copy()
        env.pop("LEGACY_SNAPSHOT_LOOP", None)
        with patch.dict(os.environ, env, clear=True):
            self.assertFalse(legacy_snapshot_loop_enabled())

    def test_flag_true_only_for_true_token(self) -> None:
        cases = {
            "true": True,
            "TRUE": True,
            "True": True,
            "false": False,
            "0": False,
            "1": False,
            "yes": False,
        }
        for raw, expected in cases.items():
            with self.subTest(raw=raw):
                with patch.dict(os.environ, {"LEGACY_SNAPSHOT_LOOP": raw}, clear=False):
                    self.assertEqual(legacy_snapshot_loop_enabled(), expected)

    def test_default_skips_legacy_source_and_keeps_process_alive(self) -> None:
        events: list[str] = []

        class FakeEventWorker:
            def __init__(self, **_kwargs) -> None:
                events.append("record")

            def run_forever(self) -> None:
                raise AssertionError("run_forever must not run in this test")

        class FakeThread:
            def __init__(self, **_kwargs) -> None:
                events.append("thread_construct")

            def start(self) -> None:
                events.append("thread_start")

        def unexpected_source(*_args, **_kwargs):
            raise AssertionError("default path must not construct the legacy snapshot source")

        def unexpected_storage(*_args, **_kwargs):
            raise AssertionError("default path must not construct legacy snapshot storage")

        def stop_idle(_seconds: float) -> None:
            events.append("idle")
            raise SystemExit()

        with patch.object(collector_main, "load_config", return_value={"collector": {}}), patch.object(
            collector_main, "event_collector_enabled", return_value=True
        ), patch.object(
            collector_main, "legacy_snapshot_loop_enabled", return_value=False
        ), patch.object(collector_main, "EventCollectorWorker", FakeEventWorker), patch.object(
            collector_main, "threading"
        ) as threading_module, patch.object(
            collector_main, "SimulatorSource", side_effect=unexpected_source
        ), patch.object(
            collector_main, "Snap7Source", side_effect=unexpected_source
        ), patch.object(collector_main, "Storage", side_effect=unexpected_storage), patch.object(
            collector_main, "EventDetector", side_effect=unexpected_storage
        ), patch.object(collector_main, "database_url", return_value="unused"), patch.object(
            collector_main, "snap7_host", return_value="unused"
        ), patch.object(collector_main, "snap7_port", return_value=1102), patch.object(
            collector_main, "time"
        ) as time_module, patch.object(collector_main.logger, "info"):
            threading_module.Thread = FakeThread
            time_module.sleep = stop_idle
            with self.assertRaises(SystemExit):
                collector_main.main()

        self.assertEqual(["record", "thread_construct", "thread_start", "idle"], events)

    def test_enabled_loop_still_reads_legacy_source(self) -> None:
        events: list[str] = []

        def storage_factory(_dsn: str) -> FakeStorage:
            events.append("legacy_storage_construct")
            return FakeStorage()

        class RecordingSource:
            def read(self):
                events.append("legacy_read")
                raise SystemExit()

        with patch.object(collector_main, "load_config", return_value={"collector": {}}), patch.object(
            collector_main, "event_collector_enabled", return_value=False
        ), patch.object(
            collector_main, "legacy_snapshot_loop_enabled", return_value=True
        ), patch.object(collector_main, "SimulatorSource", return_value=RecordingSource()), patch.object(
            collector_main, "Storage", side_effect=storage_factory
        ), patch.object(collector_main, "EventDetector", return_value=object()), patch.object(
            collector_main, "database_url", return_value="unused"
        ), patch.object(collector_main.logger, "info"):
            with self.assertRaises(SystemExit):
                collector_main.main()

        self.assertEqual(["legacy_storage_construct", "legacy_read"], events)

    def test_both_disabled_warns_and_does_not_construct_worker_or_source(self) -> None:
        events: list[str] = []
        warnings: list[str] = []

        class UnexpectedEventWorker:
            def __init__(self, **_kwargs) -> None:
                raise AssertionError("disabled collector must not construct worker")

        def unexpected_source(*_args, **_kwargs):
            raise AssertionError("both-off path must not construct the legacy snapshot source")

        def stop_idle(_seconds: float) -> None:
            events.append("idle")
            raise SystemExit()

        def capture_warning(message, *args, **_kwargs) -> None:
            warnings.append(message % args if args else message)

        with patch.object(collector_main, "load_config", return_value={"collector": {}}), patch.object(
            collector_main, "event_collector_enabled", return_value=False
        ), patch.object(
            collector_main, "legacy_snapshot_loop_enabled", return_value=False
        ), patch.object(collector_main, "EventCollectorWorker", UnexpectedEventWorker), patch.object(
            collector_main, "SimulatorSource", side_effect=unexpected_source
        ), patch.object(collector_main, "Snap7Source", side_effect=unexpected_source), patch.object(
            collector_main, "Storage", side_effect=unexpected_source
        ), patch.object(collector_main, "time") as time_module, patch.object(
            collector_main.logger, "warning", side_effect=capture_warning
        ), patch.object(collector_main.logger, "info"):
            time_module.sleep = stop_idle
            with self.assertRaises(SystemExit):
                collector_main.main()

        self.assertEqual(["idle"], events)
        self.assertTrue(
            any(
                "EVENT_COLLECTOR_ENABLED and LEGACY_SNAPSHOT_LOOP are both false" in message
                for message in warnings
            )
        )


if __name__ == "__main__":
    unittest.main()
