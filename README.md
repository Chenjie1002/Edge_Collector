# Edge MES Demo

Offline Raspberry Pi edge MES demo for one simulated production line.

## Services

- `postgres`: local PostgreSQL storage
- `simulator`: optional legacy business-level simulator that fills DB100; start with Compose profile `legacy` and `LEGACY_DB100_SYNC=true`
- `s7-plc-sim`: three-station Snap7 V-PLC with strict ACK and runtime profiles
- `collector`: polling collector, event detector, outbox writer
- `api`: FastAPI query service
- `dashboard`: Next.js product dashboard; this is the default Demo entry at `:3001`
- `grafana`, `prometheus`, `node-exporter`: optional Grafana ops dashboards and host monitoring; start with Compose profile `observability`. Grafana is not the default Demo entry, and its panels are not migrated into Next.js.
- `sync-worker`: optional Oracle sync mock worker; start with Compose profile `sync`. Real Oracle sync remains out of scope. The mock worker and outbox stay in the repo; default Compose simply does not start the worker.

## Run

```bash
cp .env.example .env
docker compose up -d --build
```

Default Compose starts PostgreSQL, the V-PLC (`s7-plc-sim`), collector, FastAPI,
and the Next.js dashboard. It does not start `simulator`, Grafana, Prometheus,
node-exporter, or `sync-worker`.

Main Demo entry (Next.js):

```text
http://<host>:3001
```

API:

```text
http://<host>:8000/health
```

The Demo API main path is the v2 routes consumed by the Next.js dashboard
(`/api/v2/production/...` and `/api/v2/process-metrics`). Older `/kpi`,
`/machines`, `/events`, `/sync`, and `/trace` routes stay mounted for
compatibility with manual debugging, old bookmarks, and remaining callers;
they are deprecated and are not the Demo main path. With the legacy snapshot
loop off (the default), `/kpi`, `/machines/{id}/current`, and `/events` no
longer receive new snapshot data.

V-PLC control:

```text
http://<host>:8200/vplc
```

### Optional Compose profiles

Default Compose does not start `simulator`. To restore the legacy DB100 fill path (for use with `LEGACY_SNAPSHOT_LOOP`):

```bash
LEGACY_DB100_SYNC=true docker compose --profile legacy up -d --build
```

To start optional Grafana ops dashboards and host monitoring (`grafana` on `:3000`, `prometheus`, `node-exporter`):

```bash
docker compose --profile observability up -d --build
```

Grafana (optional, not the default Demo entry):

```text
http://<host>:3000
```

To start the mock Oracle sync worker (the cycle path may still write an outbox; this profile only starts the mock consumer, and does not mean Oracle sync has been removed or completed):

```bash
docker compose --profile sync up -d --build
```

Profiles can be combined, for example:

```bash
docker compose --profile observability --profile sync up -d --build
```

Grafana and PostgreSQL credentials are configured through `.env`. The values in
`.env.example` are public Demo defaults and local-Demo-only fallbacks, not
production secrets. Use them only for a local Demo. Replace them before starting
a shared or exposed environment, and do not commit the resulting `.env`.

The default `normal` profile uses the controlled station baseline in
`config/vplc.yaml` and locks runtime cycle-time edits. For an explicitly accelerated
demo:

```bash
VPLC_PROFILE=fast docker compose up -d --build s7-plc-sim
```

## Documentation

- `docs/DOC_INDEX.md`: canonical document map and three-thread collaboration order
- `docs/current_status.md`: current implementation status
- `docs/protocol.md`: protocol implemented by the demo
- `docs/contracts/vplc_runtime_parameters.md`: V-PLC profile, parameter audit, snapshot, and NOK simulation contract
- `docs/plc_edge_integration_guide.md`: reusable field guide for S7-300, S7-1200, and S7-1500 integration
- `docs/edge_expansion_plan.md`: planned SCADA/MES extensions
- `docs/releases/phase1_pass_release_note.md`: frozen Phase-1 PASS release summary

Current development scope is the single-machine offline Demo. Oracle integration
is not part of the current phase; `sync-worker` remains mock-only and starts only
with Compose profile `sync`.

## Development Roadmap and Thread Model

This project is managed as a staged, non-invasive Edge MES demo. PLC remains the
control brain; Edge collects, validates, stores and visualizes data, but does not
replace PLC control logic or decide production flow.

### Phases

| Phase | Goal | Progress model | Current status |
| --- | --- | --- | --- |
| Phase 1: closed-loop demo | Prove the end-to-end V-PLC -> Collector -> PostgreSQL -> FastAPI -> Grafana / Traceability loop on a Raspberry Pi. | Build one stable single-line demo, validate strict ACK behavior, preserve legacy snapshot compatibility and freeze the PASS baseline. | PASS; tag `phase1-pass-20260619`. |
| Phase 2 Sprint 1: flexible line configuration | Make line, station and mapping configuration explicit and bounded. | Freeze architecture, implement configuration loader/validator/resolver, then pass focused review and exact allowlist commit gates. | PASS. |
| Phase 2 Sprint 2: generic station event model | Define normalized station events, lifecycle derivation, lineage, duplicate/conflict handling and production result boundaries. | Contract-first implementation with Reliability, Data Quality and Verification review gates before commit/push. | PASS. |
| Phase 2 Sprint 3: collector ingestion adapter | Bridge Collector source payloads into the shared station event model without breaking ACK, storage or production fact authority. | Advance in small slices: offline adapter, mapping hardening, runtime adapter gate, diagnostics, raw boundary tests, decoder authority, runtime raw wiring, then narrow runtime raw decoder repair. | Slice E1 runtime raw decoder repair is closed and committed at `2c73410`; DB/API/Dashboard/V-PLC/storage.py/ACK/deploy surfaces remain unchanged unless separately authorized. |
| Future productization | Expand from demo to stronger runtime operations, dashboard UX, data quality visibility and selected real integration pilots. | Only after explicit PM approval for DB/API/Dashboard/V-PLC/deploy/real PLC work; keep non-invasive PLC boundary. | Not authorized by default. |

### How work progresses

Work is intentionally split into small gates. A typical slice moves through:
planning -> implementation authorization -> implementation/tests -> Reliability
review -> Data Quality review -> Verification/allowlist review -> exact path
stage/commit/push -> docs/status sync. Passing one gate does not authorize the
next gate; PM must explicitly approve implementation, staging, commit, push,
deploy, rollback, runtime wiring and any schema or API surface change.

### Project Threads

| Thread | Responsibility |
| --- | --- |
| PM | Owns scope, authorization, gate ordering, allowlists, commit/push/tag/deploy decisions and cross-Thread handoff quality. |
| Architecture / Integration | Owns contracts, boundaries, implementation planning, integration design, docs repair and status sync. |
| Reliability | Reviews runtime safety, ACK/read_done behavior, retry/repair paths, fail-closed behavior and ownership boundaries. |
| Data Quality | Reviews fact authority, lineage, raw/normalized evidence, projection, NOK result/detail and observability naming. |
| Verification | Reviews fixture matrix, negative cases, regression coverage, exact allowlist compliance and final gate evidence. |

The current durable status source is `docs/current_status.md`; the Sprint 3 gate
source is `docs/reports/sprint3_collector_ingestion_adapter_gate_status.md`.
`README.md` is an orientation summary and should not be treated as the live gate
authority when it conflicts with the status documents. E1 closes the narrow
Snap7 runtime raw decoder buffer repair after D3; DB/API/Dashboard/V-PLC,
`storage.py`, ACK/read_done ownership or deploy changes still require separate
PM authorization.

## License

MIT
