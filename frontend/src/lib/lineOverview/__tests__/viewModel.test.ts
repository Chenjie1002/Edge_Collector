import { describe, expect, it } from "vitest";
import type { AcceptedStationEventItem } from "../../acceptedStationEvents/schema";
import type { LineOverviewFetchResult } from "../apiClient";
import { buildOverviewTimeRange, parseOverviewSearchParams } from "../query";
import { CONTINUOUS_OUTPUT_THRESHOLD_SECONDS, toLineOverviewViewModel } from "../viewModel";

const line = {
  lineId: "LINE_001",
  name: "Demo Assembly Line Runtime",
  stations: [
    { stationId: "WS01", name: "Screw Station", stationOrder: 1 },
    { stationId: "WS02", name: "EOL Test Station", stationOrder: 2 },
    { stationId: "WS03", name: "Label Station", stationOrder: 3 }
  ]
} as const;

function makeFact(overrides: Partial<AcceptedStationEventItem>): AcceptedStationEventItem {
  return {
    line_id: "LINE_001",
    plc_id: "PLC_001",
    station_id: "WS01",
    station_type: "screw",
    profile_id: "normal",
    config_hash: "sha256:cfg",
    config_version: "2026.06.26-slice-a",
    event_type: "station_result",
    production_result: "ok",
    unit_id: "UNIT-001",
    dmc: "DMC-001",
    cycle_counter: 10,
    source_event_id: "PLC_001:WS01:10",
    event_ts: "2026-12-09T04:03:06Z",
    accepted_at: "2026-12-09T04:03:07Z",
    fact_key: "sha256:fact-10",
    content_fingerprint: "sha256:fp-10",
    nok_code: null,
    nok_origin: null,
    nok_detail_code: null,
    nok_detail_source_event_id: null,
    nok_detail_evidence_fact_key: null,
    ...overrides
  };
}

describe("line overview query and view model", () => {
  it("defaults window to 8h and rejects unsupported params or invalid windows", () => {
    expect(parseOverviewSearchParams({})).toEqual({
      ok: true,
      query: { lineId: undefined, windowKey: "8h", windowHours: 8 }
    });
    expect(parseOverviewSearchParams({ window: "1h", line_id: "LINE_001" })).toEqual({
      ok: true,
      query: { lineId: "LINE_001", windowKey: "1h", windowHours: 1 }
    });
    expect(parseOverviewSearchParams({ window: "7d" }).ok).toBe(false);
    expect(parseOverviewSearchParams({ foo: "bar" }).ok).toBe(false);
    expect(parseOverviewSearchParams({ window: ["1h", "8h"] }).ok).toBe(false);
  });

  it("classifies continuous output from latest event_ts with explicit basis and reconciles 3 stations + recent NOKs", () => {
    const observedAt = new Date("2026-12-09T04:03:30Z"); // 24s after 04:03:06Z (12:03:06+08:00)
    const timeRange = buildOverviewTimeRange(observedAt, "8h");

    const result: LineOverviewFetchResult = {
      line,
      timeRange,
      stationQuality: {
        WS01: {
          ok: true,
          dto: {
            scope: { line_id: "LINE_001", station_id: "WS01", start_time: "2026-12-08T20:03:31Z", end_time: "2026-12-09T04:03:31Z" },
            counts: { ok: 96, nok: 2, denominator: 98 },
            quality_rate: 96 / 98,
            nok_code_distribution: { "10001": 2 },
            data_sufficiency: "SUPPORTED"
          }
        },
        WS02: {
          ok: true,
          dto: {
            scope: { line_id: "LINE_001", station_id: "WS02", start_time: "2026-12-08T20:03:31Z", end_time: "2026-12-09T04:03:31Z" },
            counts: { ok: 95, nok: 1, denominator: 96 },
            quality_rate: 95 / 96,
            nok_code_distribution: { "20001": 1 },
            data_sufficiency: "SUPPORTED"
          }
        },
        WS03: {
          ok: true,
          dto: {
            scope: { line_id: "LINE_001", station_id: "WS03", start_time: "2026-12-08T20:03:31Z", end_time: "2026-12-09T04:03:31Z" },
            counts: { ok: 93, nok: 1, denominator: 94 },
            quality_rate: 93 / 94,
            nok_code_distribution: { "30001": 1 },
            data_sufficiency: "SUPPORTED"
          }
        }
      },
      events: {
        ok: true,
        truncated: false,
        tailTruncated: false,
        pagesFetched: 1,
        tailItems: [],
        items: [
          makeFact({
            station_id: "WS01",
            production_result: "nok",
            nok_code: 10001,
            nok_origin: "station_result",
            event_ts: "2026-12-09T03:50:00Z",
            accepted_at: "2026-12-09T03:50:01Z",
            fact_key: "sha256:ws01-nok-1",
            source_event_id: "PLC_001:WS01:90"
          }),
          makeFact({
            station_id: "WS01",
            event_type: "station_nok",
            production_result: null,
            nok_code: 10001,
            nok_origin: "station_nok",
            nok_detail_code: 10001,
            nok_detail_source_event_id: "PLC_001:WS01:90",
            nok_detail_evidence_fact_key: "sha256:ws01-nok-1",
            event_ts: "2026-12-09T03:50:00Z",
            accepted_at: "2026-12-09T03:50:01Z",
            fact_key: "sha256:ws01-nok-detail-1",
            source_event_id: "PLC_001:WS01:90-nok"
          }),
          makeFact({
            station_id: "WS02",
            production_result: "skip",
            event_ts: "2026-12-09T03:55:00Z",
            accepted_at: "2026-12-09T03:55:01Z",
            fact_key: "sha256:ws02-skip-1"
          }),
          makeFact({
            station_id: "WS03",
            production_result: "skip",
            event_ts: "2026-12-09T03:56:00Z",
            accepted_at: "2026-12-09T03:56:01Z",
            fact_key: "sha256:ws03-skip-1"
          }),
          makeFact({
            station_id: "WS03",
            production_result: "skip",
            event_ts: "2026-12-09T03:57:00Z",
            accepted_at: "2026-12-09T03:57:01Z",
            fact_key: "sha256:ws03-skip-2"
          }),
          makeFact({
            station_id: "WS03",
            production_result: "nok",
            nok_code: 30001,
            nok_origin: "station_result",
            event_ts: "2026-12-09T04:03:06Z",
            accepted_at: "2026-12-09T04:03:07Z",
            fact_key: "sha256:ws03-nok-1",
            source_event_id: "PLC_001:WS03:96"
          })
        ]
      }
    };

    const vm = toLineOverviewViewModel(result);

    expect(vm.freshness.status).toBe("producing");
    expect(vm.freshness.latestEventTsText).toBe("2026-12-09 12:03:06 +08:00");
    expect(vm.freshness.ageText).toBe("24s 前");
    expect(vm.freshness.basisText).toContain(`≤ ${CONTINUOUS_OUTPUT_THRESHOLD_SECONDS}s`);
    expect(vm.freshness.basisText).toContain("不代表设备/PLC 运行状态");

    expect(vm.stations.map((s) => [s.stationId, s.okCount, s.nokCount, s.skipCount, s.stationResultTotal])).toEqual([
      ["WS01", 96, 2, 0, 98],
      ["WS02", 95, 1, 1, 97],
      ["WS03", 93, 1, 2, 96]
    ]);
    expect(vm.totals.qualityOkTotal).toBe(284);
    expect(vm.totals.qualityNokTotal).toBe(4);
    expect(vm.totals.skipTotal).toBe(3);

    // Recent NOKs ordered newest first, no double-counting of station_nok detail companion
    expect(vm.recentNoks).toHaveLength(2);
    expect(vm.recentNoks[0]?.factKey).toBe("sha256:ws03-nok-1");
    expect(vm.recentNoks[1]?.factKey).toBe("sha256:ws01-nok-1");
    expect(vm.recentNoks[1]?.nokDetailCodeText).toBe("10001");

    // OEE explicitly marked UNSUPPORTED without fabricated numeric value
    expect(vm.oeeAuthority.status).toBe("UNSUPPORTED");
    expect(vm.oeeAuthority.label).toContain("不可用");
  });

  it("marks freshness as stale when latest event_ts exceeds threshold", () => {
    const observedAt = new Date("2026-12-09T04:10:00Z"); // > 120s after 04:03:06Z
    const timeRange = buildOverviewTimeRange(observedAt, "1h");

    const vm = toLineOverviewViewModel({
      line,
      timeRange,
      stationQuality: {
        WS01: { ok: false, kind: "unavailable", message: "Quality source unavailable." },
        WS02: { ok: false, kind: "unavailable", message: "Quality source unavailable." },
        WS03: { ok: false, kind: "unavailable", message: "Quality source unavailable." }
      },
      events: {
        ok: true,
        truncated: false,
        tailTruncated: false,
        pagesFetched: 1,
        tailItems: [],
        items: [makeFact({ event_ts: "2026-12-09T04:03:06Z", accepted_at: "2026-12-09T04:03:07Z" })]
      }
    });

    expect(vm.freshness.status).toBe("stale");
    expect(vm.freshness.basisText).toContain("超过 120s 阈值");
  });
});
