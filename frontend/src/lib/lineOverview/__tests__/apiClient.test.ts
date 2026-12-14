import { describe, expect, it, vi } from "vitest";
import type { TrustedAcceptedEventsApiOrigin } from "../../acceptedStationEvents/apiOrigin";
import { fetchLineOverviewData } from "../apiClient";
import { buildOverviewTimeRange } from "../query";

const origin = "http://api:8000" as TrustedAcceptedEventsApiOrigin;

const line = {
  lineId: "LINE_001",
  name: "Demo Assembly Line Runtime",
  stations: [
    { stationId: "WS01", name: "Screw Station", stationOrder: 1 },
    { stationId: "WS02", name: "EOL Test Station", stationOrder: 2 }
  ]
} as const;

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" }
  });
}

describe("fetchLineOverviewData", () => {
  it("fetches per-station quality in parallel and follows accepted-station-events cursors", async () => {
    const timeRange = buildOverviewTimeRange(new Date("2026-12-09T04:03:30Z"), "1h");
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _options?: RequestInit): Promise<Response> => {
      const url = new URL(String(input));
      if (url.pathname === "/api/v2/production/quality") {
        const stationId = url.searchParams.get("station_id") ?? "";
        return jsonResponse({
          scope: {
            line_id: "LINE_001",
            station_id: stationId,
            start_time: new Date(Date.parse(timeRange.startTime)).toISOString().replace(/\.000Z$/, "Z"),
            end_time: new Date(Date.parse(timeRange.endTime)).toISOString().replace(/\.000Z$/, "Z")
          },
          counts: { ok: 10, nok: 1, denominator: 11 },
          quality_rate: 10 / 11,
          nok_code_distribution: { "10001": 1 },
          data_sufficiency: "SUPPORTED"
        });
      }

      if (url.pathname === "/api/v2/production/accepted-station-events") {
        const cursor = url.searchParams.get("cursor");
        if (!cursor) {
          return jsonResponse({
            data: {
              items: [
                {
                  line_id: "LINE_001",
                  plc_id: "PLC_001",
                  station_id: "WS01",
                  station_type: "screw",
                  profile_id: "normal",
                  config_hash: "sha256:cfg",
                  config_version: "2026.06.26-slice-a",
                  event_type: "station_result",
                  production_result: "ok",
                  unit_id: "U-1",
                  dmc: "D-1",
                  cycle_counter: 1,
                  source_event_id: "PLC_001:WS01:1",
                  event_ts: "2026-12-09T04:01:00Z",
                  accepted_at: "2026-12-09T04:01:01Z",
                  fact_key: "sha256:fact-1",
                  content_fingerprint: "sha256:fp-1",
                  nok_code: null,
                  nok_origin: null,
                  nok_detail_code: null,
                  nok_detail_source_event_id: null,
                  nok_detail_evidence_fact_key: null
                }
              ]
            },
            page: { next_cursor: "cursor-page-2", limit: 500 }
          });
        }
        return jsonResponse({
          data: {
            items: [
              {
                line_id: "LINE_001",
                plc_id: "PLC_001",
                station_id: "WS02",
                station_type: "eol_test",
                profile_id: "normal",
                config_hash: "sha256:cfg",
                config_version: "2026.06.26-slice-a",
                event_type: "station_result",
                production_result: "skip",
                unit_id: "U-2",
                dmc: "D-2",
                cycle_counter: 2,
                source_event_id: "PLC_001:WS02:2",
                event_ts: "2026-12-09T04:02:00Z",
                accepted_at: "2026-12-09T04:02:01Z",
                fact_key: "sha256:fact-2",
                content_fingerprint: "sha256:fp-2",
                nok_code: null,
                nok_origin: null,
                nok_detail_code: null,
                nok_detail_source_event_id: null,
                nok_detail_evidence_fact_key: null
              }
            ]
          },
          page: { next_cursor: null, limit: 500 }
        });
      }

      throw new Error(`Unexpected path: ${url.pathname}`);
    });

    const result = await fetchLineOverviewData(line, timeRange, origin, fetchMock);

    expect(result.stationQuality.WS01?.ok).toBe(true);
    expect(result.stationQuality.WS02?.ok).toBe(true);
    expect(result.events.ok).toBe(true);
    if (result.events.ok) {
      expect(result.events.pagesFetched).toBe(2);
      expect(result.events.truncated).toBe(false);
      expect(result.events.items).toHaveLength(2);
    }
  });
});
