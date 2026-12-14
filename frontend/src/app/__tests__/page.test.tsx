import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LineOverviewPage from "../page";
import {
  resolveTrustedAcceptedEventsApiOrigin,
  type TrustedAcceptedEventsApiOrigin
} from "../../lib/acceptedStationEvents/apiOrigin";
import { fetchLineOverviewData } from "../../lib/lineOverview/apiClient";
import { fetchTrustedScopeCatalog } from "../../lib/stationSummary/scopeCatalog";

vi.mock("../../lib/acceptedStationEvents/apiOrigin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/acceptedStationEvents/apiOrigin")>();
  return { ...actual, resolveTrustedAcceptedEventsApiOrigin: vi.fn() };
});

vi.mock("../../lib/stationSummary/scopeCatalog", () => ({
  fetchTrustedScopeCatalog: vi.fn()
}));

vi.mock("../../lib/lineOverview/apiClient", () => ({
  fetchLineOverviewData: vi.fn()
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const trustedOrigin = "http://api:8000" as TrustedAcceptedEventsApiOrigin;

const catalog = {
  contractVersion: "production-scope-options/v1",
  timezone: "Asia/Shanghai",
  utcOffset: "+08:00",
  lines: [
    {
      lineId: "LINE_001",
      name: "Demo Assembly Line Runtime",
      stations: [
        { stationId: "WS01", name: "Screw Station", stationOrder: 1 },
        { stationId: "WS02", name: "EOL Test Station", stationOrder: 2 },
        { stationId: "WS03", name: "Label Station", stationOrder: 3 }
      ]
    }
  ]
} as const;

describe("root line overview page (/)", () => {
  it("fails closed on invalid query params before resolving origin or fetching", async () => {
    render(await LineOverviewPage({ searchParams: { window: "99d" } }));

    expect(screen.getByRole("alert").textContent).toContain("INVALID_QUERY");
    expect(resolveTrustedAcceptedEventsApiOrigin).not.toHaveBeenCalled();
    expect(fetchTrustedScopeCatalog).not.toHaveBeenCalled();
    expect(fetchLineOverviewData).not.toHaveBeenCalled();
  });

  it("renders fail-closed error when trusted API origin is not configured", async () => {
    vi.mocked(resolveTrustedAcceptedEventsApiOrigin).mockReturnValue({
      ok: false,
      code: "ORIGIN_MISSING",
      message: "Accepted events service is not configured."
    });

    render(await LineOverviewPage({ searchParams: {} }));

    expect(screen.getByRole("alert").textContent).toContain("Data source not configured");
    expect(fetchTrustedScopeCatalog).not.toHaveBeenCalled();
    expect(fetchLineOverviewData).not.toHaveBeenCalled();
  });

  it("renders line overview with 3 stations, freshness basis, recent NOK, and UNSUPPORTED OEE", async () => {
    vi.mocked(resolveTrustedAcceptedEventsApiOrigin).mockReturnValue({ ok: true, origin: trustedOrigin });
    vi.mocked(fetchTrustedScopeCatalog).mockResolvedValue({ ok: true, catalog });
    vi.mocked(fetchLineOverviewData).mockResolvedValue({
      line: catalog.lines[0],
      timeRange: {
        windowKey: "8h",
        windowHours: 8,
        startTime: "2026-12-09T04:03:31+08:00",
        endTime: "2026-12-09T12:03:31+08:00",
        observedAtMs: Date.parse("2026-12-09T04:03:30Z")
      },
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
          {
            line_id: "LINE_001",
            plc_id: "PLC_001",
            station_id: "WS03",
            station_type: "labeling",
            profile_id: "normal",
            config_hash: "sha256:cfg",
            config_version: "2026.06.26-slice-a",
            event_type: "station_result",
            production_result: "nok",
            unit_id: "UNIT-096",
            dmc: "DMC-096",
            cycle_counter: 96,
            source_event_id: "PLC_001:WS03:96",
            event_ts: "2026-12-09T04:03:06Z",
            accepted_at: "2026-12-09T04:03:07Z",
            fact_key: "sha256:ws03-nok-96",
            content_fingerprint: "sha256:fp-96",
            nok_code: 30001,
            nok_origin: "station_result",
            nok_detail_code: null,
            nok_detail_source_event_id: null,
            nok_detail_evidence_fact_key: null
          }
        ]
      }
    });

    render(await LineOverviewPage({ searchParams: {} }));

    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("产线总览");
    expect(screen.getByLabelText("Continuous production status").textContent).toContain("持续产出中");
    expect(screen.getByLabelText("OEE and data authority boundary").textContent).toContain("UNSUPPORTED");
    expect(screen.getByLabelText("Station output and quality").textContent).toContain("WS01");
    expect(screen.getByLabelText("Station output and quality").textContent).toContain("WS02");
    expect(screen.getByLabelText("Station output and quality").textContent).toContain("WS03");
    expect(screen.getByLabelText("Recent NOK events").textContent).toContain("PLC_001:WS03:96");
  });
});
