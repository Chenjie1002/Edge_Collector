import { LineOverviewView } from "../components/line-overview/LineOverviewView";

export default function Loading() {
  return (
    <LineOverviewView
      state={{
        kind: "loading",
        message: "正在加载产线总览与已入库 accepted facts。",
        priorDataNotice: "加载期间不展示历史缓存数据。"
      }}
    />
  );
}
