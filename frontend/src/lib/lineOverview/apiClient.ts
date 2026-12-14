import { fetchAcceptedStationEvents } from "../acceptedStationEvents/apiClient";
import type { TrustedAcceptedEventsApiOrigin } from "../acceptedStationEvents/apiOrigin";
import type { AcceptedStationEventItem } from "../acceptedStationEvents/schema";
import { buildQualityQuery } from "../stationSummary/query";
import type { ScopeLine } from "../stationSummary/scopeCatalog";
import { parseQualityResponseJson, type QualityResponse } from "../stationSummary/schema";
import { formatPlantOffsetIso, type OverviewTimeRange } from "./query";

export type OverviewStationQualityResult =
  | { ok: true; dto: QualityResponse }
  | { ok: false; kind: "invalid-query" | "unavailable" | "malformed" | "error"; message: string };

export type OverviewEventsResult =
  | {
      ok: true;
      items: AcceptedStationEventItem[];
      tailItems: AcceptedStationEventItem[];
      truncated: boolean;
      tailTruncated: boolean;
      pagesFetched: number;
    }
  | { ok: false; kind: "invalid-query" | "unavailable" | "error"; message: string };

export type LineOverviewFetchResult = {
  line: ScopeLine;
  timeRange: OverviewTimeRange;
  stationQuality: Readonly<Record<string, OverviewStationQualityResult>>;
  events: OverviewEventsResult;
};

export const OVERVIEW_EVENT_PAGE_LIMIT = 500;
export const OVERVIEW_MAX_EVENT_PAGES = 30;
export const OVERVIEW_TAIL_MAX_PAGES = 10;

function sameInstant(left: string, right: string): boolean {
  return Date.parse(left) === Date.parse(right);
}

async function fetchSingleStationQuality(
  lineId: string,
  stationId: string,
  startTime: string,
  endTime: string,
  trustedApiOrigin: TrustedAcceptedEventsApiOrigin,
  fetchImpl: typeof fetch
): Promise<OverviewStationQualityResult> {
  try {
    const endpoint = new URL("/api/v2/production/quality", trustedApiOrigin);
    endpoint.search = buildQualityQuery({ lineId, stationId, startTime, endTime }).toString();
    const response = await fetchImpl(endpoint, {
      method: "GET",
      cache: "no-store",
      credentials: "omit",
      redirect: "error"
    });
    if (!response.ok) {
      if (response.status >= 400 && response.status < 500) {
        return { ok: false, kind: "invalid-query", message: `Quality query rejected (${response.status}).` };
      }
      if (response.status === 503) {
        return { ok: false, kind: "unavailable", message: "Quality source unavailable." };
      }
      return { ok: false, kind: "error", message: `Quality request failed (${response.status}).` };
    }

    const dto = parseQualityResponseJson(await response.text());
    if (
      dto.scope.line_id !== lineId ||
      dto.scope.station_id !== stationId ||
      !sameInstant(dto.scope.start_time, startTime) ||
      !sameInstant(dto.scope.end_time, endTime)
    ) {
      return { ok: false, kind: "malformed", message: "Quality response scope mismatch." };
    }
    return { ok: true, dto };
  } catch (error) {
    if (error instanceof Error && /invalid|forbidden|missing|Quality|malformed/.test(error.message)) {
      return { ok: false, kind: "malformed", message: "Quality response was malformed." };
    }
    return { ok: false, kind: "error", message: "Quality request failed." };
  }
}

async function fetchPaginatedAcceptedEvents(
  lineId: string,
  startTime: string,
  endTime: string,
  trustedApiOrigin: TrustedAcceptedEventsApiOrigin,
  maxPages: number,
  fetchImpl: typeof fetch
): Promise<
  | { ok: true; items: AcceptedStationEventItem[]; truncated: boolean; pagesFetched: number }
  | { ok: false; kind: "invalid-query" | "unavailable" | "error"; message: string }
> {
  const items: AcceptedStationEventItem[] = [];
  let cursor: string | undefined;
  let pagesFetched = 0;

  while (pagesFetched < maxPages) {
    const pageResult = await fetchAcceptedStationEvents(
      {
        lineId,
        startTime,
        endTime,
        limit: OVERVIEW_EVENT_PAGE_LIMIT,
        cursor
      },
      trustedApiOrigin,
      fetchImpl
    );

    if (!pageResult.ok) {
      return pageResult;
    }

    pagesFetched += 1;
    items.push(...pageResult.envelope.items);
    const nextCursor = pageResult.envelope.page.next_cursor;
    if (!nextCursor) {
      return { ok: true, items, truncated: false, pagesFetched };
    }
    cursor = nextCursor;
  }

  return { ok: true, items, truncated: true, pagesFetched };
}

async function fetchBoundedEventsWithTail(
  lineId: string,
  timeRange: OverviewTimeRange,
  trustedApiOrigin: TrustedAcceptedEventsApiOrigin,
  fetchImpl: typeof fetch
): Promise<OverviewEventsResult> {
  const primary = await fetchPaginatedAcceptedEvents(
    lineId,
    timeRange.startTime,
    timeRange.endTime,
    trustedApiOrigin,
    OVERVIEW_MAX_EVENT_PAGES,
    fetchImpl
  );

  if (!primary.ok) {
    return primary;
  }

  if (!primary.truncated) {
    return {
      ok: true,
      items: primary.items,
      tailItems: [],
      truncated: false,
      tailTruncated: false,
      pagesFetched: primary.pagesFetched
    };
  }

  // Accepted events API orders ASC; when the main window hits the page cap,
  // probe recent tail slices near endTime so latest event_ts and recent NOKs remain fresh.
  const windowStartMs = Date.parse(timeRange.startTime);
  const windowEndMs = Date.parse(timeRange.endTime);
  const probeDurationsMs = [60 * 60 * 1000, 15 * 60 * 1000];
  let tailItems: AcceptedStationEventItem[] = [];
  let tailTruncated = true;
  let totalPages = primary.pagesFetched;

  for (const durationMs of probeDurationsMs) {
    const probeStartMs = Math.max(windowStartMs, windowEndMs - durationMs);
    if (probeStartMs >= windowEndMs) continue;
    const probe = await fetchPaginatedAcceptedEvents(
      lineId,
      formatPlantOffsetIso(probeStartMs),
      timeRange.endTime,
      trustedApiOrigin,
      OVERVIEW_TAIL_MAX_PAGES,
      fetchImpl
    );
    if (!probe.ok) {
      break;
    }
    totalPages += probe.pagesFetched;
    tailItems = probe.items;
    tailTruncated = probe.truncated;
    if (!probe.truncated) {
      break;
    }
  }

  return {
    ok: true,
    items: primary.items,
    tailItems,
    truncated: true,
    tailTruncated,
    pagesFetched: totalPages
  };
}

export async function fetchLineOverviewData(
  line: ScopeLine,
  timeRange: OverviewTimeRange,
  trustedApiOrigin: TrustedAcceptedEventsApiOrigin,
  fetchImpl: typeof fetch = fetch
): Promise<LineOverviewFetchResult> {
  const qualityEntriesPromise = Promise.all(
    line.stations.map(async (station) => {
      const result = await fetchSingleStationQuality(
        line.lineId,
        station.stationId,
        timeRange.startTime,
        timeRange.endTime,
        trustedApiOrigin,
        fetchImpl
      );
      return [station.stationId, result] as const;
    })
  );

  const eventsPromise = fetchBoundedEventsWithTail(line.lineId, timeRange, trustedApiOrigin, fetchImpl);

  const [qualityEntries, events] = await Promise.all([qualityEntriesPromise, eventsPromise]);
  const stationQuality: Record<string, OverviewStationQualityResult> = {};
  for (const [stationId, result] of qualityEntries) {
    stationQuality[stationId] = result;
  }

  return {
    line,
    timeRange,
    stationQuality,
    events
  };
}
