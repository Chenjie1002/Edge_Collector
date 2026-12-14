"use client";

import { LineOverviewView } from "../components/line-overview/LineOverviewView";

export default function Error() {
  return (
    <LineOverviewView
      state={{
        kind: "error",
        title: "产线总览渲染失败",
        message: "Production line overview could not be rendered."
      }}
    />
  );
}
