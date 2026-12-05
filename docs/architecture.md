# Edge MES Demo 系统架构

更新时间：2026-12-05  
说明：已对齐当前默认 Compose 行为；Grafana 仍在范围内，但不是默认主看板。  
部署目标：Raspberry Pi 5B 8GB，SSD，Docker Compose  
项目目录：`/Users/chenjie/Documents/MES/edge-mes-demo`  
树莓派部署目录：`/opt/edge-mes-demo`

## 1. 系统目标

本项目是一个离线可运行的 Edge MES 数据采集与展示 Demo。当前目标不是替代完整 MES，而是先搭建一套能在树莓派上运行的轻量系统，用于模拟 S7 PLC、采集三工站生产数据、落库、追溯和可视化。

核心能力：

- 模拟 Siemens S7 PLC 通讯，当前通过 Snap7 Server 暴露 DB 块。
- 模拟单条产线、一个 PLC、三个工站：WS01、WS02、WS03。
- Edge Collector 默认由 `EventCollectorWorker` 读取 DB101/102/103 并写入 PostgreSQL；旧 DB100 快照循环保留但默认关闭。
- PostgreSQL 本地存储事件、原始 PLC sample、质量事件、运行状态。
- FastAPI 提供 KPI、追溯、事件查询接口。
- Next.js 看板（`:3001`）是默认 Demo 展示入口。
- Grafana / Prometheus / node-exporter 仍可用于工程监控和主机监控，需 Compose profile `observability` 启动；不是默认主看板，运维指标未迁入 Next.js。
- 预留 mock `sync-worker`，将来由树莓派主动推送到远端 Oracle 服务器；默认 Compose 不启动该 worker，这不是「已删除 Oracle 同步」。
- 后续扩展最多 3 条流水线，并纳入参数管理、MCU 高频文件接入、工业相机媒体接入、归档和权限认证。

## 2. 服务拓扑

默认 Compose 启动 `postgres`、`s7-plc-sim`、`collector`、`api`、`dashboard`。下图中标了 profile 的服务默认不启动。

```mermaid
flowchart LR
  subgraph Pi["Raspberry Pi 5B / Docker Compose"]
    Postgres[("PostgreSQL\nedge_mes")]
    VPLC["S7 V-PLC\nSnap7 :1102\nControl UI :8200"]
    Collector["Edge Collector"]
    API["FastAPI\n:8000"]
    Dashboard["Next.js Dashboard\n:3001 默认入口"]
    Simulator["Business Simulator\n:8100\nprofile legacy"]
    Grafana["Grafana\n:3000\nprofile observability"]
    Prom["Prometheus\n:9090\nprofile observability"]
    NodeExporter["Node Exporter\n:9100\nprofile observability"]
    Sync["Sync Worker\nOracle mock\nprofile sync"]
  end

  Simulator -->|"optional legacy state"| VPLC
  MCU["MCU / 高频采集器\nCSV/JSON per part"] -.->|"future part files"| Collector
  Camera["工业相机\nimage/video"] -.->|"future media files"| API
  AuthDevice["人脸/指纹/令牌外设"] -.->|"future auth events"| API
  Nvidia["Nvidia Edge AI"] -.->|"future inference result"| API
  VPLC -->|"S7 DB101/102/103；DB100 默认关闭"| Collector
  Collector -->|"insert events"| Postgres
  API --> Postgres
  Dashboard --> API
  Grafana -.-> Postgres
  Grafana -.-> Prom
  Prom -.-> NodeExporter
  Sync -.->|"future push"| Oracle[(Oracle Server)]
  API -.->|"future hot archive"| ArchiveServer[(Archive Server)]
  API -.->|"future cold archive"| RemovableDisk[(Removable Disk)]
```

## 3. 容器服务

| Service | Container | Port | 作用 | 默认启动 |
| --- | --- | --- | --- | --- |
| `postgres` | `edge-mes-postgres` | 5432 | 本地业务数据库 | 是 |
| `s7-plc-sim` | `edge-mes-s7-plc-sim` | 1102, 8200 | Snap7 PLC 模拟与 V-PLC 控制台 | 是 |
| `collector` | `edge-mes-collector` | internal | S7 读取与 `EventCollectorWorker` 事件采集；旧快照循环默认关闭 | 是 |
| `api` | `edge-mes-api` | 8000 | REST API、KPI SVG、追溯页面 | 是 |
| `dashboard` | `edge-mes-dashboard` | 3001 | Next.js 产品看板，默认 Demo 入口 | 是 |
| `simulator` | `edge-mes-simulator` | 8100 | 旧业务场景模拟与控制页 | 否，profile `legacy` |
| `grafana` | `edge-mes-grafana` | 3000 | 可选工程监控，不是默认主看板 | 否，profile `observability` |
| `prometheus` | `edge-mes-prometheus` | 9090 | 主机监控数据采集 | 否，profile `observability` |
| `node-exporter` | `edge-mes-node-exporter` | 9100 | 树莓派 CPU/内存/磁盘指标 | 否，profile `observability` |
| `sync-worker` | `edge-mes-sync-worker` | internal | Oracle 同步预留，当前 mock；默认不启动，并非已删除 Oracle 同步 | 否，profile `sync` |

## 4. 数据流

```mermaid
sequenceDiagram
  participant VPLC as S7 V-PLC
  participant Collector as Edge Collector
  participant DB as PostgreSQL
  participant API as FastAPI
  participant Dashboard as Next.js :3001
  participant Grafana as Grafana optional

  VPLC->>VPLC: 生成 WS01/WS02/WS03 WIP 与加工结果
  VPLC->>Collector: DB101/102/103 payload_ready + cycle_valid
  Collector->>VPLC: Snap7 db_read
  Collector->>DB: raw_plc_sample
  Collector->>DB: cycle_event
  Collector->>DB: station_event / production_unit
  Collector->>DB: quality_event
  Collector->>VPLC: DBX6.1 read_done
  Collector->>DB: ack_status = ACK_OK
  API->>DB: trace/query/recent
  Dashboard->>API: 默认 Demo 看板查询
  Grafana-->>DB: 可选工程监控 SQL（需 observability profile）
```

## 5. 数据库分层

### 旧快照链路

旧 dashboard 和旧 simulator 使用的表仍保留，供回滚和兼容已有 Grafana 单线生产总览：

- `machines`
- `production_snapshot`
- `production_events`
- `alarm_events`
- `stop_events`
- `sync_outbox`

当前默认不再写入旧快照表（`LEGACY_SNAPSHOT_LOOP` 默认关闭；`simulator` 需 profile `legacy` 且 `LEGACY_DB100_SYNC=true` 才会灌 DB100）。cycle 路径仍可能写入 outbox；mock `sync-worker` 默认不启动。`config/plc_mapping.yaml` 是旧 DB100 映射，默认不使用，回滚旧快照链路时需要，文件仍原地保留。

### 新事件链路

三工站采集使用：

- `raw_plc_sample`：保存原始 DB bytes 的 hex 和 decoded JSON。
- `cycle_event`：每个工站每个 cycle 一条主事件，保留旧 API/Grafana 兼容字段。
- `station_event`：按 `unit_id` 追加的工站履历。
- `production_unit`：按 `unit_id` 维护的工件当前状态，支持已完成合格、进行中、不合格分组。
- `unit_state_history`：工件状态变化记录。
- `quality_event`：由 cycle_event 派生质量事件。
- `collector_runtime_status`：每个工站的 Collector 连接与采集状态。
- `collector_error_log`：Collector 错误日志预留。
- `data_gap_event`：Ignore Edge / Bypass 数据缺口预留。

## 6. 外部访问入口

默认 Demo 入口：

| URL | 用途 |
| --- | --- |
| `http://10.0.0.217:3001` | Next.js 看板（默认 Demo 入口） |
| `http://10.0.0.217:8000/health` | FastAPI 健康检查 |
| `http://10.0.0.217:8200/vplc` | V-PLC 控制台 |

既有 API 兼容面（已废弃；默认 API 仍挂载，但不是 Demo 主路径，仅兼容手工调试 / 旧书签 / 仍保留的调用）。主入口仍是 Next.js `:3001` + FastAPI v2（`/api/v2/production/...`、`/api/v2/process-metrics`）。默认关闭旧快照循环后，`/kpi`、`/machines/{id}/current`、`/events` 不再有新的快照数据。

| URL | 用途 |
| --- | --- |
| `http://10.0.0.217:8000/kpi` | 旧 KPI，读 `production_snapshot` |
| `http://10.0.0.217:8000/machines` | 旧设备列表与当前快照 |
| `http://10.0.0.217:8000/events` | 旧生产事件，读 `production_events` |
| `http://10.0.0.217:8000/sync` | 旧 outbox 状态查询；cycle 路径仍可能写入 outbox，但 mock worker 默认不启动 |
| `http://10.0.0.217:8000/trace` | 既有三工站追溯页面与旧 `/trace/api`；不是 Demo 主追溯路径 |

可选入口（对应服务需先用 profile 启动）：

| URL | 用途 | 需要的 profile |
| --- | --- | --- |
| `http://10.0.0.217:3000` | Grafana（可选工程监控，不是默认主看板） | `observability` |
| `http://10.0.0.217:3000/d/edge-mes-overview` | 旧单线生产总览 | `observability` |
| `http://10.0.0.217:3000/d/edge-mes-station-traceability` | 三工站追溯与采集监控 | `observability` |
| `http://10.0.0.217:3000/d/raspberry-pi-host-monitor` | 树莓派主机监控 | `observability` |
| `http://10.0.0.217:8100/control` | 旧场景控制台 | `legacy` |

## 7. 当前架构约束

- 当前 Demo 只实现单台设备、单条产线、单个 PLC；长期目标最多 3 条流水线。
- 本地数据库采用 PostgreSQL；远端 Oracle 只作为未来同步目标，不在本地直接使用 Oracle。
- 系统需要离线运行；外部网络不是运行前提。
- 旧 `DB100` 快照链路保留供回滚，但默认关闭，不代表最终 PLC 线级 DB 语义。
- `config/mapping.yaml` 是当前 `EventCollectorWorker` 主映射；`config/plc_mapping.yaml` 是旧 DB100 映射，默认不使用，回滚需要。
- 新三工站 V-PLC 使用 `DB101/102/103`，并已经从旧 simulator 随机停机信号解耦。
- 追溯主关联键是 `unit_id`；`SUB/ASM/NG/序号` 只是查询入口。
- V-PLC 未收到 ACK 前不启动同工站下一件，防止 payload 被覆盖。
- Grafana 适合工程监控和调试，当前默认不启动，需 `--profile observability`；不是默认 Demo 主入口，也不作为最终数字孪生首页的唯一方案。
- Next.js 看板已经是默认 Demo 入口；后续数字孪生、3D、动画首页仍可在此之外扩展。Grafana 运维指标未迁入 Next.js。
- 高频信号由 MCU 或专用采集器采集，Edge 只接收每个零件生成的 CSV/JSON 文件。
- Edge 对 PLC 参数只读取和校验，不主动回写 PLC。
- 工业相机图片/视频只在本地短期缓存，长期存储通过归档策略处理。
- AI 推理和长期大数据分析由 Nvidia 边缘设备或服务器承担，树莓派只接收结果。

## 8. 后续扩展模块

后续扩展计划详见 `docs/edge_expansion_plan.md`。模块边界如下：

| 模块 | 运行位置 | 主要职责 |
| --- | --- | --- |
| 参数管理 | 树莓派 Edge | 读取、校验、快照、changelog |
| MCU 文件接入 | MCU + 树莓派 Edge | MCU 每件生成 CSV/JSON，Edge 解析并关联追溯 |
| 工业相机媒体 | 工业相机 + 树莓派 Edge | 图片/视频元数据、7 天保留、追溯关联 |
| 归档管理 | 树莓派 Edge + 外部介质/服务器 | 移动硬盘冷备份、服务器上传热备份 |
| 权限认证 | 树莓派 Edge + 外设 | 用户、令牌、人脸/指纹适配、操作审计 |
| AI 结果接入 | Nvidia Edge + 树莓派 Edge | AI 设备推理，Edge 记录结果和模型版本 |
