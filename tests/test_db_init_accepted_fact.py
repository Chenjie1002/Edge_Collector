"""Guard that a fresh default Compose database gets the accepted fact table.

Default Compose mounts only db/init into Postgres initdb. The accepted fact
table used to live only in db/migrations/007, so a new volume missed it and
the accepted-station-events API returned 503.
"""

from __future__ import annotations

import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
COMPOSE = ROOT / "docker-compose.yml"
INIT_SQL = ROOT / "db" / "init" / "006_accepted_station_event_visibility.sql"
MIGRATION_SQL = ROOT / "db" / "migrations" / "007_accepted_station_event_visibility.sql"
FACT_TABLE = "production_accepted_station_event_fact"
INIT_MOUNT = "./db/init:/docker-entrypoint-initdb.d:ro"


class DbInitAcceptedFactTest(unittest.TestCase):
    def test_default_compose_mounts_db_init_for_postgres(self) -> None:
        compose = COMPOSE.read_text(encoding="utf-8")
        self.assertIn(INIT_MOUNT, compose)

    def test_db_init_defines_accepted_station_event_fact(self) -> None:
        self.assertTrue(INIT_SQL.is_file(), f"missing {INIT_SQL.relative_to(ROOT)}")
        sql = INIT_SQL.read_text(encoding="utf-8")
        self.assertIn(f"CREATE TABLE IF NOT EXISTS {FACT_TABLE}", sql)

    def test_db_init_accepted_fact_matches_migration_007(self) -> None:
        self.assertEqual(
            INIT_SQL.read_text(encoding="utf-8"),
            MIGRATION_SQL.read_text(encoding="utf-8"),
        )


if __name__ == "__main__":
    unittest.main()
