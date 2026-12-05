from fastapi import FastAPI

from app.routes import accepted_station_events, events, health, kpi, machines, process_metrics, quality_trace, scope_options, sync, trace

_DEPRECATED_COMPAT_DESCRIPTION = (
    "Deprecated compatibility surface, not the Demo main path. "
    "Kept for manual debugging, old bookmarks, and remaining callers. "
    "The Demo main path is Next.js :3001 plus the /api/v2 routes. "
    "With the legacy snapshot loop off (the default), /kpi, "
    "/machines/{machine_id}/current, and /events no longer receive new snapshot data."
)

app = FastAPI(
    title="Edge MES API",
    openapi_tags=[
        {"name": "kpi", "description": _DEPRECATED_COMPAT_DESCRIPTION},
        {"name": "machines", "description": _DEPRECATED_COMPAT_DESCRIPTION},
        {"name": "events", "description": _DEPRECATED_COMPAT_DESCRIPTION},
        {"name": "sync", "description": _DEPRECATED_COMPAT_DESCRIPTION},
        {"name": "trace", "description": _DEPRECATED_COMPAT_DESCRIPTION},
    ],
)
app.include_router(health.router)
app.include_router(machines.router)
app.include_router(kpi.router)
app.include_router(events.router)
app.include_router(sync.router)
app.include_router(trace.router)
app.include_router(accepted_station_events.router)
app.include_router(quality_trace.router)
app.include_router(process_metrics.router)
app.include_router(scope_options.router)
