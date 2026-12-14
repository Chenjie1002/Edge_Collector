import { LineOverviewView } from "../components/line-overview/LineOverviewView";
import { resolveTrustedAcceptedEventsApiOrigin } from "../lib/acceptedStationEvents/apiOrigin";
import { fetchLineOverviewData } from "../lib/lineOverview/apiClient";
import { buildOverviewTimeRange, parseOverviewSearchParams } from "../lib/lineOverview/query";
import { toLineOverviewViewModel } from "../lib/lineOverview/viewModel";
import { fetchTrustedScopeCatalog } from "../lib/stationSummary/scopeCatalog";

type SearchParams = Record<string, string | string[] | undefined>;

export const dynamic = "force-dynamic";

export default async function LineOverviewPage({
  searchParams
}: {
  searchParams?: SearchParams | Promise<SearchParams>;
}) {
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const queryResult = parseOverviewSearchParams(resolvedSearchParams);
  if (!queryResult.ok) {
    return (
      <LineOverviewView
        state={{
          kind: "invalid-query",
          title: "Invalid overview query",
          message: queryResult.reason
        }}
      />
    );
  }

  const resolution = resolveTrustedAcceptedEventsApiOrigin();
  if (!resolution.ok) {
    return (
      <LineOverviewView
        state={{
          kind: "error",
          title: "Data source not configured",
          message: "The trusted API is not configured. No fallback or fabricated production values are shown."
        }}
      />
    );
  }

  const catalogResult = await fetchTrustedScopeCatalog(resolution.origin);
  if (!catalogResult.ok) {
    return (
      <LineOverviewView
        state={{
          kind: "unavailable",
          title: "Scope catalog unavailable",
          message: "The trusted scope catalog could not be loaded. No fallback or fabricated production values are shown."
        }}
      />
    );
  }

  const requestedLineId = queryResult.query.lineId;
  const selectedLine = requestedLineId
    ? catalogResult.catalog.lines.find((line) => line.lineId === requestedLineId)
    : catalogResult.catalog.lines[0];

  if (!selectedLine) {
    return (
      <LineOverviewView
        state={{
          kind: "invalid-query",
          title: "Unknown line scope",
          message: "line_id must match the trusted scope catalog."
        }}
      />
    );
  }

  const timeRange = buildOverviewTimeRange(new Date(), queryResult.query.windowKey);
  const fetchResult = await fetchLineOverviewData(selectedLine, timeRange, resolution.origin);
  const anyQualityOk = Object.values(fetchResult.stationQuality).some((item) => item.ok);

  if (!fetchResult.events.ok && !anyQualityOk) {
    const allUnavailable =
      fetchResult.events.kind === "unavailable" &&
      Object.values(fetchResult.stationQuality).every((item) => !item.ok && item.kind === "unavailable");
    return (
      <LineOverviewView
        state={{
          kind: allUnavailable ? "unavailable" : "error",
          title: allUnavailable ? "Accepted fact source unavailable" : "Failed to load production overview",
          message: fetchResult.events.message
        }}
      />
    );
  }

  return (
    <LineOverviewView
      state={{
        kind: "ready",
        viewModel: toLineOverviewViewModel(fetchResult)
      }}
    />
  );
}
