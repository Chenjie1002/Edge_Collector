import type { LineOverviewViewModel } from "../../lib/lineOverview/viewModel";
import type { OverviewWindowKey } from "../../lib/lineOverview/query";

export type LineOverviewPageState =
  | { kind: "loading"; message: string; priorDataNotice?: string }
  | { kind: "invalid-query"; message: string; title?: string }
  | { kind: "unavailable"; message: string; title?: string }
  | { kind: "error"; message: string; title?: string }
  | { kind: "ready"; viewModel: LineOverviewViewModel };

const WINDOW_CHOICES: readonly { key: OverviewWindowKey; label: string }[] = [
  { key: "1h", label: "最近 1h" },
  { key: "8h", label: "最近 8h" },
  { key: "24h", label: "最近 24h" }
];

function stateCode(kind: Exclude<LineOverviewPageState["kind"], "ready">): string {
  if (kind === "loading") return "LOADING";
  if (kind === "invalid-query") return "INVALID_QUERY";
  if (kind === "unavailable") return "UNAVAILABLE";
  return "ERROR";
}

function windowHref(lineId: string, windowKey: OverviewWindowKey): string {
  const params = new URLSearchParams({ line_id: lineId, window: windowKey });
  return `/?${params.toString()}`;
}

function formatCount(value: number | null, suffix = ""): string {
  if (value === null) return "—";
  return `${value}${suffix}`;
}

export function LineOverviewView({ state }: { state: LineOverviewPageState }) {
  if (state.kind !== "ready") {
    const isStatus = state.kind === "loading";
    return (
      <main className="dashboard-shell line-overview-shell">
        <header className="line-overview-header">
          <div>
            <p className="station-summary-eyebrow">Production Line Overview · Read-only</p>
            <h1>产线总览</h1>
            <p>基于已入库 accepted facts（production_accepted_station_event_fact）与现有 v2 API 展示产线实时产出与质量。</p>
          </div>
        </header>
        <section
          className={`state-message station-summary-state-message state-${state.kind}`}
          role={isStatus ? "status" : "alert"}
        >
          <p className="station-summary-state-code">{stateCode(state.kind)}</p>
          <h2>{state.kind !== "loading" && state.title ? state.title : stateCode(state.kind)}</h2>
          <p>{state.message}</p>
          {state.kind === "loading" && state.priorDataNotice ? <p>{state.priorDataNotice}</p> : null}
        </section>
      </main>
    );
  }

  const vm = state.viewModel;

  return (
    <main className="dashboard-shell line-overview-shell">
      <header className="line-overview-header">
        <div className="line-overview-title-block">
          <p className="station-summary-eyebrow">Production Line Overview · Read-only accepted facts</p>
          <h1>
            产线总览 · {vm.lineName} ({vm.lineId})
          </h1>
          <p className="line-overview-window-meta">
            查询窗口：{vm.windowStartText} → {vm.windowEndText}（Asia/Shanghai，[from, to)） · 观察时刻：{vm.observedAtText}
          </p>
        </div>
        <div className="line-overview-actions" aria-label="Overview window controls">
          <div className="line-overview-window-tabs" role="group" aria-label="Time window presets">
            {WINDOW_CHOICES.map((choice) => {
              const active = vm.windowKey === choice.key;
              return (
                <a
                  key={choice.key}
                  href={windowHref(vm.lineId, choice.key)}
                  className={active ? "overview-pill-link is-active" : "overview-pill-link"}
                  aria-current={active ? "true" : undefined}
                >
                  {choice.label}
                </a>
              );
            })}
          </div>
          <a href={windowHref(vm.lineId, vm.windowKey)} className="overview-action-link">
            刷新数据
          </a>
          <a href={vm.acceptedEventsHref} className="overview-action-link is-primary">
            查看本窗口 Accepted events →
          </a>
        </div>
      </header>

      <section className="line-overview-hero" aria-label="Line production overview status">
        <article
          className={`overview-hero-card freshness-card freshness-${vm.freshness.status}`}
          aria-label="Continuous production status"
        >
          <div className="overview-card-top">
            <span className="overview-card-kicker">整线持续产出判断</span>
            <span className={`overview-status-badge badge-${vm.freshness.status}`}>{vm.freshness.badgeText}</span>
          </div>
          <strong className="overview-hero-headline">{vm.freshness.headline}</strong>
          <div className="overview-freshness-meta">
            <div>
              <span>最近 event_ts</span>
              <strong>{vm.freshness.latestEventTsText}</strong>
            </div>
            <div>
              <span>距观察时刻</span>
              <strong>{vm.freshness.ageText}</strong>
            </div>
            <div>
              <span>最新事实工站 / 类型</span>
              <strong>
                {vm.freshness.latestStationId && vm.freshness.latestEventType
                  ? `${vm.freshness.latestStationId} · ${vm.freshness.latestEventType}`
                  : "—"}
              </strong>
            </div>
            <div>
              <span>最近 accepted_at</span>
              <strong>{vm.freshness.latestAcceptedAtText}</strong>
            </div>
          </div>
          <p className="overview-basis-note">{vm.freshness.basisText}</p>
        </article>

        <article className="overview-hero-card" aria-label="Window accepted facts summary">
          <div className="overview-card-top">
            <span className="overview-card-kicker">窗口工站结果汇总</span>
            <span className="overview-status-badge badge-neutral">最近 {vm.windowHours}h</span>
          </div>
          <dl className="overview-compact-dl">
            <dt>三工站 OK 合计</dt>
            <dd>{formatCount(vm.totals.qualityOkTotal)}</dd>
            <dt>三工站 NOK 合计</dt>
            <dd>{formatCount(vm.totals.qualityNokTotal)}</dd>
            <dt>三工站 SKIP 合计</dt>
            <dd>
              {vm.totals.skipTotal !== null
                ? vm.totals.eventScanTruncated
                  ? `${vm.totals.skipTotal}+（局部扫描）`
                  : String(vm.totals.skipTotal)
                : "—"}
            </dd>
            <dt>已扫描 accepted facts</dt>
            <dd>
              {vm.totals.eventsErrorMessage
                ? "事件流不可用"
                : vm.totals.eventScanTruncated
                  ? `${vm.totals.acceptedFactsScanned}（达上限，已补查尾部）`
                  : String(vm.totals.acceptedFactsScanned)}
            </dd>
          </dl>
          <p className="overview-subtle-note">注：以上为各工站 station_result 事件计数汇总，不等同于整线完工产品件数。</p>
        </article>

        <article className="overview-hero-card authority-card" aria-label="OEE and data authority boundary">
          <div className="overview-card-top">
            <span className="overview-card-kicker">指标权威边界</span>
            <span className="overview-status-badge badge-unsupported">{vm.oeeAuthority.status}</span>
          </div>
          <strong className="overview-authority-title">{vm.oeeAuthority.label}</strong>
          <p className="overview-subtle-note">{vm.oeeAuthority.detail}</p>
          <p className="overview-subtle-note">
            可用事实源：<code>production_accepted_station_event_fact</code>（v2 <code>scope-options</code> / <code>quality</code> /{" "}
            <code>accepted-station-events</code>）。
          </p>
        </article>
      </section>

      <section className="overview-section" aria-label="Station output and quality">
        <div className="overview-section-head">
          <div>
            <h2>工站产量与合格情况（{vm.stations.map((s) => s.stationId).join(" / ")}）</h2>
            <p>OK / NOK 与合格率来自可信 Quality 接口；SKIP 等其余 production_result 来自已入库 station_result 事实。</p>
          </div>
        </div>
        <div className="overview-station-grid">
          {vm.stations.map((station) => (
            <article key={station.stationId} className="overview-station-card" data-station-id={station.stationId}>
              <div className="overview-station-head">
                <div>
                  <span className="overview-station-id">{station.stationId}</span>
                  <h3>{station.stationName}</h3>
                </div>
                <span className={`overview-status-badge badge-quality-${station.qualityStatus.toLowerCase()}`}>
                  {station.qualityStatus}
                </span>
              </div>

              <div className="overview-station-rate">
                <span>合格率 (OK / (OK + NOK))</span>
                <strong>{station.qualityRateText}</strong>
              </div>

              <div className="overview-station-counts">
                <div className="count-cell is-ok">
                  <span>OK</span>
                  <strong>{formatCount(station.okCount)}</strong>
                </div>
                <div className="count-cell is-nok">
                  <span>NOK</span>
                  <strong>{formatCount(station.nokCount)}</strong>
                </div>
                <div className="count-cell is-skip">
                  <span>SKIP</span>
                  <strong>
                    {station.skipCount !== null
                      ? station.skipCountsComplete
                        ? String(station.skipCount)
                        : `${station.skipCount}+`
                      : "—"}
                  </strong>
                </div>
                <div className="count-cell">
                  <span>{station.stationResultTotal !== null ? "结果总计" : "Quality 分母"}</span>
                  <strong>
                    {station.stationResultTotal !== null
                      ? String(station.stationResultTotal)
                      : formatCount(station.denominator)}
                  </strong>
                </div>
              </div>

              {station.notApplicableCount !== null && station.notApplicableCount > 0 ? (
                <p className="overview-subtle-note">
                  not_applicable：{station.notApplicableCount}
                  {station.skipCountsComplete ? "" : "+"}
                </p>
              ) : null}

              <dl className="overview-station-meta">
                <dt>NOK 代码分布</dt>
                <dd>{station.nokCodeSummary}</dd>
                <dt>最近 event_ts</dt>
                <dd>{station.latestEventTsText}</dd>
              </dl>

              {station.qualityMessage ? <p className="overview-warning-note">{station.qualityMessage}</p> : null}

              <div className="overview-station-footer">
                <a href={station.stationSummaryHref} className="overview-inline-link">
                  进入 {station.stationId} Station Summary →
                </a>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="overview-section" aria-label="Recent NOK events">
        <div className="overview-section-head">
          <div>
            <h2>最近 NOK 记录</h2>
            <p>
              按 <code>event_ts</code> 倒序展示最近 {vm.recentNoks.length} 条已入库 <code>station_result = nok</code> 事实。
            </p>
          </div>
          <a href={vm.acceptedEventsHref} className="overview-inline-link">
            在 Accepted events 中查看全部事件 →
          </a>
        </div>

        {vm.totals.eventsErrorMessage ? (
          <div className="state-message station-summary-state-message state-error" role="alert">
            <p className="station-summary-state-code">UNAVAILABLE</p>
            <h3>无法加载最近 NOK 列表</h3>
            <p>{vm.totals.eventsErrorMessage}</p>
          </div>
        ) : vm.recentNoks.length === 0 ? (
          <div className="state-message overview-empty-nok" role="status">
            <p>当前时间窗口内无 NOK 记录（0 条 station_result = nok）。</p>
          </div>
        ) : (
          <div className="overview-table-wrap">
            <table className="accepted-events-table overview-nok-table">
              <caption>Recent NOK station_result facts</caption>
              <thead>
                <tr>
                  <th>Event time (+08:00)</th>
                  <th>Station</th>
                  <th>NOK code</th>
                  <th>Origin</th>
                  <th>Unit ID</th>
                  <th>DMC</th>
                  <th>Cycle</th>
                  <th>Source event ID</th>
                </tr>
              </thead>
              <tbody>
                {vm.recentNoks.map((nok) => (
                  <tr key={nok.factKey} data-fact-key={nok.factKey}>
                    <td>
                      <strong>{nok.eventTsText}</strong>
                      <span>Accepted: {nok.acceptedAtText}</span>
                    </td>
                    <td>
                      <strong>{nok.stationId}</strong>
                    </td>
                    <td>
                      <strong>{nok.nokCodeText}</strong>
                      {nok.nokDetailCodeText ? <span>Detail: {nok.nokDetailCodeText}</span> : null}
                    </td>
                    <td>{nok.nokOriginText}</td>
                    <td>{nok.unitIdText}</td>
                    <td>{nok.dmcText}</td>
                    <td>{nok.cycleCounter}</td>
                    <td title={nok.factKey}>{nok.sourceEventId}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
