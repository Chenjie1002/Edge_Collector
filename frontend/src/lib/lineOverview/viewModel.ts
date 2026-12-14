import type { AcceptedStationEventItem } from "../acceptedStationEvents/schema";
import type { QualityDataSufficiency } from "../stationSummary/schema";
import type { LineOverviewFetchResult } from "./apiClient";
import { formatPlantDisplayTimestamp, type OverviewWindowKey } from "./query";

export const CONTINUOUS_OUTPUT_THRESHOLD_SECONDS = 120;
export const RECENT_NOK_LIMIT = 10;

export type FreshnessStatus = "producing" | "stale" | "no-data" | "unavailable";

export type LineFreshnessViewModel = Readonly<{
  status: FreshnessStatus;
  badgeText: string;
  headline: string;
  basisText: string;
  latestEventTsText: string;
  latestAcceptedAtText: string;
  latestStationId: string | null;
  latestEventType: string | null;
  ageText: string;
  thresholdSeconds: number;
}>;

export type StationOverviewCardViewModel = Readonly<{
  stationId: string;
  stationName: string;
  stationOrder: number;
  qualityStatus: QualityDataSufficiency | "UNAVAILABLE" | "ERROR";
  okCount: number | null;
  nokCount: number | null;
  denominator: number | null;
  skipCount: number | null;
  notApplicableCount: number | null;
  stationResultTotal: number | null;
  skipCountsComplete: boolean;
  qualityRateText: string;
  nokCodeSummary: string;
  latestEventTsText: string;
  stationSummaryHref: string;
  qualityMessage?: string;
}>;

export type RecentNokViewModel = Readonly<{
  factKey: string;
  stationId: string;
  eventTsText: string;
  acceptedAtText: string;
  nokCodeText: string;
  nokDetailCodeText: string | null;
  nokOriginText: string;
  unitIdText: string;
  dmcText: string;
  cycleCounter: number;
  sourceEventId: string;
}>;

export type LineOverviewViewModel = Readonly<{
  lineId: string;
  lineName: string;
  windowKey: OverviewWindowKey;
  windowHours: 1 | 8 | 24;
  windowStartText: string;
  windowEndText: string;
  observedAtText: string;
  freshness: LineFreshnessViewModel;
  stations: readonly StationOverviewCardViewModel[];
  recentNoks: readonly RecentNokViewModel[];
  totals: Readonly<{
    qualityOkTotal: number | null;
    qualityNokTotal: number | null;
    qualityDenominatorTotal: number | null;
    skipTotal: number | null;
    stationResultTotal: number | null;
    acceptedFactsScanned: number;
    eventScanTruncated: boolean;
    eventsErrorMessage?: string;
  }>;
  oeeAuthority: Readonly<{
    status: "UNSUPPORTED";
    label: string;
    detail: string;
  }>;
  acceptedEventsHref: string;
}>;

function formatPercentage(value: number | null): string {
  if (value === null) return "无可用比率";
  const pct = (value * 100).toFixed(2).replace(/\.?(0+)$/, "");
  return `${pct}%`;
}

function formatAgeSeconds(ageSeconds: number): string {
  if (ageSeconds < 60) return `${ageSeconds}s`;
  const minutes = Math.floor(ageSeconds / 60);
  const seconds = ageSeconds % 60;
  if (minutes < 60) return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`;
}

function compareEventsAsc(left: AcceptedStationEventItem, right: AcceptedStationEventItem): number {
  const leftEventMs = Date.parse(left.event_ts);
  const rightEventMs = Date.parse(right.event_ts);
  if (leftEventMs !== rightEventMs) return leftEventMs - rightEventMs;
  const leftAccMs = Date.parse(left.accepted_at);
  const rightAccMs = Date.parse(right.accepted_at);
  if (leftAccMs !== rightAccMs) return leftAccMs - rightAccMs;
  return left.fact_key.localeCompare(right.fact_key);
}

function deduplicateEvents(
  primary: readonly AcceptedStationEventItem[],
  tail: readonly AcceptedStationEventItem[]
): AcceptedStationEventItem[] {
  const seen = new Map<string, AcceptedStationEventItem>();
  for (const item of primary) {
    seen.set(item.fact_key, item);
  }
  for (const item of tail) {
    seen.set(item.fact_key, item);
  }
  return Array.from(seen.values());
}

function buildFreshness(
  eventsResult: LineOverviewFetchResult["events"],
  allItems: readonly AcceptedStationEventItem[],
  observedAtMs: number
): LineFreshnessViewModel {
  if (!eventsResult.ok) {
    return {
      status: "unavailable",
      badgeText: "事件流不可用",
      headline: "无法判断持续产出",
      basisText: `accepted-station-events 查询失败（${eventsResult.message}）；不推断设备运行状态。`,
      latestEventTsText: "—",
      latestAcceptedAtText: "—",
      latestStationId: null,
      latestEventType: null,
      ageText: "—",
      thresholdSeconds: CONTINUOUS_OUTPUT_THRESHOLD_SECONDS
    };
  }

  if (allItems.length === 0) {
    return {
      status: "no-data",
      badgeText: "窗口内无已入库事实",
      headline: "当前窗口无已入库产出记录",
      basisText: "依据：当前时间窗口内 production_accepted_station_event_fact 返回 0 条记录；仅反映已入库事实，不代表 PLC/设备运行状态。",
      latestEventTsText: "—",
      latestAcceptedAtText: "—",
      latestStationId: null,
      latestEventType: null,
      ageText: "—",
      thresholdSeconds: CONTINUOUS_OUTPUT_THRESHOLD_SECONDS
    };
  }

  let latest = allItems[0];
  for (let i = 1; i < allItems.length; i += 1) {
    if (compareEventsAsc(latest, allItems[i]) < 0) {
      latest = allItems[i];
    }
  }

  const latestEventMs = Date.parse(latest.event_ts);
  const ageSeconds = Number.isFinite(latestEventMs)
    ? Math.max(0, Math.floor((observedAtMs - latestEventMs) / 1000))
    : Number.POSITIVE_INFINITY;
  const latestEventTsText = formatPlantDisplayTimestamp(latest.event_ts);
  const latestAcceptedAtText = formatPlantDisplayTimestamp(latest.accepted_at);
  const ageText = Number.isFinite(ageSeconds) ? `${formatAgeSeconds(ageSeconds)} 前` : "—";
  const isProducing = ageSeconds <= CONTINUOUS_OUTPUT_THRESHOLD_SECONDS;

  if (isProducing) {
    return {
      status: "producing",
      badgeText: "持续产出中",
      headline: "整线持续有已入库产出",
      basisText: `依据：已入库 accepted facts 最近 event_ts 为 ${latestEventTsText}（距观察时刻 ${ageText}，≤ ${CONTINUOUS_OUTPUT_THRESHOLD_SECONDS}s 阈值；最新事实 ${latest.station_id} / ${latest.event_type}）。仅反映已入库事实新鲜度，不代表设备/PLC 运行状态。`,
      latestEventTsText,
      latestAcceptedAtText,
      latestStationId: latest.station_id,
      latestEventType: latest.event_type,
      ageText,
      thresholdSeconds: CONTINUOUS_OUTPUT_THRESHOLD_SECONDS
    };
  }

  return {
    status: "stale",
    badgeText: "近期无新入库产出",
    headline: `最近入库事实已超过 ${CONTINUOUS_OUTPUT_THRESHOLD_SECONDS}s`,
    basisText: `依据：已入库 accepted facts 最近 event_ts 为 ${latestEventTsText}（距观察时刻 ${ageText}，超过 ${CONTINUOUS_OUTPUT_THRESHOLD_SECONDS}s 阈值；最新事实 ${latest.station_id} / ${latest.event_type}）。仅反映入库事实时间差，不代表设备停机或运行状态。`,
    latestEventTsText,
    latestAcceptedAtText,
    latestStationId: latest.station_id,
    latestEventType: latest.event_type,
    ageText,
    thresholdSeconds: CONTINUOUS_OUTPUT_THRESHOLD_SECONDS
  };
}

function buildStationSummaryHref(lineId: string, stationId: string, startTime: string, endTime: string): string {
  const params = new URLSearchParams({
    line_id: lineId,
    station_id: stationId,
    start_time: startTime,
    end_time: endTime
  });
  return `/station-summary?${params.toString()}`;
}

function buildAcceptedEventsHref(lineId: string, startTime: string, endTime: string): string {
  const params = new URLSearchParams({
    line_id: lineId,
    start_time: startTime,
    end_time: endTime,
    limit: "50"
  });
  return `/accepted-events?${params.toString()}`;
}

export function toLineOverviewViewModel(result: LineOverviewFetchResult): LineOverviewViewModel {
  const { line, timeRange, stationQuality, events } = result;
  const allItems = events.ok ? deduplicateEvents(events.items, events.tailItems) : [];
  const skipCountsComplete = events.ok && !events.truncated;

  // Per-station event breakdown from accepted-station-events
  const skipByStation = new Map<string, number>();
  const notApplicableByStation = new Map<string, number>();
  const latestByStation = new Map<string, AcceptedStationEventItem>();
  const nokDetailByOutcomeFactKey = new Map<string, number>();

  for (const item of allItems) {
    const existingLatest = latestByStation.get(item.station_id);
    if (!existingLatest || compareEventsAsc(existingLatest, item) < 0) {
      latestByStation.set(item.station_id, item);
    }
    if (item.event_type === "station_result") {
      if (item.production_result === "skip") {
        skipByStation.set(item.station_id, (skipByStation.get(item.station_id) ?? 0) + 1);
      } else if (item.production_result === "not_applicable") {
        notApplicableByStation.set(item.station_id, (notApplicableByStation.get(item.station_id) ?? 0) + 1);
      }
    } else if (
      item.event_type === "station_nok" &&
      item.nok_detail_evidence_fact_key !== null &&
      item.nok_detail_code !== null
    ) {
      nokDetailByOutcomeFactKey.set(item.nok_detail_evidence_fact_key, item.nok_detail_code);
    }
  }

  let qualityOkTotal: number | null = 0;
  let qualityNokTotal: number | null = 0;
  let qualityDenominatorTotal: number | null = 0;
  let skipTotal: number | null = events.ok ? 0 : null;
  let stationResultTotal: number | null = events.ok ? 0 : null;

  const stations: StationOverviewCardViewModel[] = line.stations.map((station) => {
    const qualityRes = stationQuality[station.stationId];
    const latestStationEvent = latestByStation.get(station.stationId);
    const skipCount = events.ok ? (skipByStation.get(station.stationId) ?? 0) : null;
    const notApplicableCount = events.ok ? (notApplicableByStation.get(station.stationId) ?? 0) : null;

    if (skipTotal !== null && skipCount !== null) {
      skipTotal += skipCount;
    }

    if (!qualityRes || !qualityRes.ok) {
      qualityOkTotal = null;
      qualityNokTotal = null;
      qualityDenominatorTotal = null;
      stationResultTotal = null;
      return {
        stationId: station.stationId,
        stationName: station.name,
        stationOrder: station.stationOrder,
        qualityStatus: qualityRes && qualityRes.kind === "unavailable" ? "UNAVAILABLE" : "ERROR",
        okCount: null,
        nokCount: null,
        denominator: null,
        skipCount,
        notApplicableCount,
        stationResultTotal: null,
        skipCountsComplete,
        qualityRateText: "不可用",
        nokCodeSummary: "—",
        latestEventTsText: latestStationEvent ? formatPlantDisplayTimestamp(latestStationEvent.event_ts) : "—",
        stationSummaryHref: buildStationSummaryHref(line.lineId, station.stationId, timeRange.startTime, timeRange.endTime),
        qualityMessage: qualityRes ? qualityRes.message : "Quality route result missing."
      };
    }

    const dto = qualityRes.dto;
    if (qualityOkTotal !== null) qualityOkTotal += dto.counts.ok;
    if (qualityNokTotal !== null) qualityNokTotal += dto.counts.nok;
    if (qualityDenominatorTotal !== null) qualityDenominatorTotal += dto.counts.denominator;

    const totalForStation =
      skipCountsComplete && skipCount !== null && notApplicableCount !== null
        ? dto.counts.denominator + skipCount + notApplicableCount
        : null;
    if (stationResultTotal !== null) {
      stationResultTotal = totalForStation !== null ? stationResultTotal + totalForStation : null;
    }

    const nokEntries = Object.entries(dto.nok_code_distribution);
    const nokCodeSummary =
      nokEntries.length > 0 ? nokEntries.map(([code, count]) => `${code}: ${count}`).join(" / ") : "无";

    return {
      stationId: station.stationId,
      stationName: station.name,
      stationOrder: station.stationOrder,
      qualityStatus: dto.data_sufficiency,
      okCount: dto.counts.ok,
      nokCount: dto.counts.nok,
      denominator: dto.counts.denominator,
      skipCount,
      notApplicableCount,
      stationResultTotal: totalForStation,
      skipCountsComplete,
      qualityRateText: dto.counts.denominator > 0 ? formatPercentage(dto.quality_rate) : "无合格率分母",
      nokCodeSummary,
      latestEventTsText: latestStationEvent ? formatPlantDisplayTimestamp(latestStationEvent.event_ts) : "—",
      stationSummaryHref: buildStationSummaryHref(line.lineId, station.stationId, timeRange.startTime, timeRange.endTime),
      qualityMessage: dto.data_sufficiency === "UNAVAILABLE" ? "当前窗口无 OK/NOK 分母" : undefined
    };
  });

  // Recent NOK outcomes: station_result rows with production_result === "nok", newest first.
  const recentNoks: RecentNokViewModel[] = allItems
    .filter((item) => item.event_type === "station_result" && item.production_result === "nok")
    .sort((left, right) => compareEventsAsc(right, left))
    .slice(0, RECENT_NOK_LIMIT)
    .map((item) => {
      const detailCode = nokDetailByOutcomeFactKey.get(item.fact_key);
      return {
        factKey: item.fact_key,
        stationId: item.station_id,
        eventTsText: formatPlantDisplayTimestamp(item.event_ts),
        acceptedAtText: formatPlantDisplayTimestamp(item.accepted_at),
        nokCodeText: item.nok_code !== null ? String(item.nok_code) : "—",
        nokDetailCodeText: detailCode !== undefined ? String(detailCode) : null,
        nokOriginText: item.nok_origin ?? "—",
        unitIdText: item.unit_id === null ? "—" : item.unit_id === "" ? "Empty string" : item.unit_id,
        dmcText: item.dmc === null ? "—" : item.dmc === "" ? "Empty string" : item.dmc,
        cycleCounter: item.cycle_counter,
        sourceEventId: item.source_event_id
      };
    });

  return {
    lineId: line.lineId,
    lineName: line.name,
    windowKey: timeRange.windowKey,
    windowHours: timeRange.windowHours,
    windowStartText: formatPlantDisplayTimestamp(timeRange.startTime),
    windowEndText: formatPlantDisplayTimestamp(timeRange.endTime),
    observedAtText: formatPlantDisplayTimestamp(new Date(timeRange.observedAtMs).toISOString()),
    freshness: buildFreshness(events, allItems, timeRange.observedAtMs),
    stations,
    recentNoks,
    totals: {
      qualityOkTotal,
      qualityNokTotal,
      qualityDenominatorTotal,
      skipTotal,
      stationResultTotal,
      acceptedFactsScanned: allItems.length,
      eventScanTruncated: events.ok ? events.truncated : false,
      eventsErrorMessage: events.ok ? undefined : events.message
    },
    oeeAuthority: {
      status: "UNSUPPORTED",
      label: "OEE / Performance / Availability：不可用 (UNSUPPORTED)",
      detail: "当前仅以 production_accepted_station_event_fact 为事实源，无 OEE / Performance / Availability 数值权威，不提供计算值。"
    },
    acceptedEventsHref: buildAcceptedEventsHref(line.lineId, timeRange.startTime, timeRange.endTime)
  };
}
