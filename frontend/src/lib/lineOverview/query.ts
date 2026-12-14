export type OverviewWindowKey = "1h" | "8h" | "24h";

export type OverviewSearchQuery = Readonly<{
  lineId?: string;
  windowKey: OverviewWindowKey;
  windowHours: 1 | 8 | 24;
}>;

export type OverviewSearchValidation =
  | { ok: true; query: OverviewSearchQuery }
  | { ok: false; reason: string };

export type OverviewTimeRange = Readonly<{
  windowKey: OverviewWindowKey;
  windowHours: 1 | 8 | 24;
  startTime: string;
  endTime: string;
  observedAtMs: number;
}>;

export type SearchParamsReader = Readonly<{
  get(name: string): string | null;
}>;

export const DEFAULT_OVERVIEW_LINE_ID = "LINE_001";
export const DEFAULT_ACCEPTED_EVENTS_LIMIT = 50;

type SearchParams = Record<string, string | string[] | undefined>;

const PLANT_OFFSET_MINUTES = 8 * 60;
const PLANT_OFFSET_SUFFIX = "+08:00";
const ALLOWED_PARAMS = new Set(["line_id", "window"]);
const WINDOW_HOURS: Record<OverviewWindowKey, 1 | 8 | 24> = {
  "1h": 1,
  "8h": 8,
  "24h": 24
};

function singleParam(
  params: SearchParams,
  key: string
): { ok: true; value: string | undefined } | { ok: false; reason: string } {
  const value = params[key];
  if (Array.isArray(value)) {
    return { ok: false, reason: `${key} must be provided once` };
  }
  return { ok: true, value };
}

export function parseOverviewSearchParams(params: SearchParams): OverviewSearchValidation {
  const keys = Object.keys(params);
  if (keys.some((key) => !ALLOWED_PARAMS.has(key))) {
    return { ok: false, reason: "Only line_id and window are supported on the overview route." };
  }

  const lineParam = singleParam(params, "line_id");
  if (!lineParam.ok) return lineParam;
  const windowParam = singleParam(params, "window");
  if (!windowParam.ok) return windowParam;

  const rawLineId = lineParam.value?.trim();
  if (lineParam.value !== undefined && !rawLineId) {
    return { ok: false, reason: "line_id must not be blank." };
  }

  const rawWindow = windowParam.value ?? "8h";
  if (rawWindow !== "1h" && rawWindow !== "8h" && rawWindow !== "24h") {
    return { ok: false, reason: "window must be one of 1h, 8h, or 24h." };
  }

  return {
    ok: true,
    query: {
      lineId: rawLineId,
      windowKey: rawWindow,
      windowHours: WINDOW_HOURS[rawWindow]
    }
  };
}

export function formatPlantOffsetIso(timestampMs: number): string {
  const shifted = new Date(timestampMs + PLANT_OFFSET_MINUTES * 60 * 1000);
  return `${shifted.toISOString().slice(0, 19)}${PLANT_OFFSET_SUFFIX}`;
}

export function formatPlantDisplayTimestamp(isoString: string): string {
  const parsedMs = Date.parse(isoString);
  if (!Number.isFinite(parsedMs)) return isoString;
  const shifted = new Date(parsedMs + PLANT_OFFSET_MINUTES * 60 * 1000);
  const iso = shifted.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} +08:00`;
}

export function buildOverviewTimeRange(now: Date, windowKey: OverviewWindowKey): OverviewTimeRange {
  const nowMs = now.getTime();
  const windowHours = WINDOW_HOURS[windowKey];
  // Ceiling to the next whole second so events emitted during the current second satisfy event_ts < end_time.
  const endMs = Math.floor(nowMs / 1000) * 1000 + 1000;
  const startMs = endMs - windowHours * 60 * 60 * 1000;

  return {
    windowKey,
    windowHours,
    startTime: formatPlantOffsetIso(startMs),
    endTime: formatPlantOffsetIso(endMs),
    observedAtMs: nowMs
  };
}

function isOverviewWindowKey(value: string | null | undefined): value is OverviewWindowKey {
  return value === "1h" || value === "8h" || value === "24h";
}

export function buildAcceptedEventsNavHref(
  pathname: string,
  searchParams: SearchParamsReader | null | undefined,
  now: Date = new Date()
): string {
  const rawLineId = searchParams?.get("line_id")?.trim();
  const lineId = rawLineId && rawLineId.length > 0 ? rawLineId : DEFAULT_OVERVIEW_LINE_ID;

  const existingStart = searchParams?.get("start_time")?.trim();
  const existingEnd = searchParams?.get("end_time")?.trim();

  let startTime: string;
  let endTime: string;
  if (existingStart && existingEnd) {
    startTime = existingStart;
    endTime = existingEnd;
  } else {
    const rawWindow = pathname === "/" ? searchParams?.get("window") : null;
    const windowKey: OverviewWindowKey = isOverviewWindowKey(rawWindow) ? rawWindow : "8h";
    const range = buildOverviewTimeRange(now, windowKey);
    startTime = range.startTime;
    endTime = range.endTime;
  }

  const params = new URLSearchParams({
    line_id: lineId,
    start_time: startTime,
    end_time: endTime,
    limit: String(DEFAULT_ACCEPTED_EVENTS_LIMIT)
  });
  return `/accepted-events?${params.toString()}`;
}
