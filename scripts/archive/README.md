# Archived leftover scripts

`run_acceptance_sprint.py` and `generate_shift_demo_sql.py` are archived leftovers,
not the current Demo main acceptance or seed path.

`run_acceptance_sprint.py` still talks to V-PLC `:8200`, the deprecated `/trace/api`
surface, and Grafana `:3000`. Grafana checks require `docker compose --profile observability`.
`/trace` was marked deprecated and is not the Demo main path. This script is not an
official v2 / Next.js acceptance suite.

`generate_shift_demo_sql.py` still emits old `LINE_01` shift demo data, including
`production_snapshot` and `sync_outbox`.

Useful current entries remain in `scripts/`: `validate_edge_mapping.py`,
`read_s7_station_sample.py`, and `run_non_db_pytest.py`.
