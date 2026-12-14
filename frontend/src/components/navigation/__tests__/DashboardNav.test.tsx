import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentPropsWithoutRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardNav } from "../DashboardNav";

const mockUsePathname = vi.fn<() => string>();
const mockUseSearchParams = vi.fn<() => URLSearchParams>();

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: ComponentPropsWithoutRef<"a"> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  )
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
  useSearchParams: () => mockUseSearchParams()
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  mockUsePathname.mockReset();
  mockUseSearchParams.mockReset();
});

describe("DashboardNav", () => {
  it("renders default Accepted events href with line_id=LINE_001, 8h Asia/Shanghai window, and limit=50", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T14:22:47.400Z")); // 2026-12-10T22:22:47.400+08:00
    mockUsePathname.mockReturnValue("/station-summary");
    mockUseSearchParams.mockReturnValue(new URLSearchParams());

    render(<DashboardNav />);

    const nav = screen.getByRole("navigation", { name: "Dashboard navigation" });
    const links = Array.from(nav.querySelectorAll("a"));
    expect(links).toHaveLength(3);
    expect(links[0]?.getAttribute("href")).toBe("/");
    expect(links[1]?.getAttribute("href")).toBe("/station-summary");

    const acceptedHref = links[2]?.getAttribute("href") ?? "";
    const parsed = new URL(acceptedHref, "http://127.0.0.1:3001");
    expect(parsed.pathname).toBe("/accepted-events");
    expect(parsed.searchParams.get("line_id")).toBe("LINE_001");
    expect(parsed.searchParams.get("start_time")).toBe("2026-12-10T14:22:48+08:00");
    expect(parsed.searchParams.get("end_time")).toBe("2026-12-10T22:22:48+08:00");
    expect(parsed.searchParams.get("limit")).toBe("50");

    expect(links[0]?.getAttribute("aria-current")).toBeNull();
    expect(links[1]?.getAttribute("aria-current")).toBe("page");
    expect(links[2]?.getAttribute("aria-current")).toBeNull();
  });

  it("reuses line_id, start_time, and end_time from the current page URL", () => {
    mockUsePathname.mockReturnValue("/station-summary");
    mockUseSearchParams.mockReturnValue(
      new URLSearchParams({
        line_id: "LINE_002",
        station_id: "WS01",
        start_time: "2026-12-10T08:00:00+08:00",
        end_time: "2026-12-10T16:00:00+08:00"
      })
    );

    render(<DashboardNav />);

    const nav = screen.getByRole("navigation", { name: "Dashboard navigation" });
    const links = Array.from(nav.querySelectorAll("a"));
    const parsed = new URL(links[2]?.getAttribute("href") ?? "", "http://127.0.0.1:3001");
    expect(parsed.pathname).toBe("/accepted-events");
    expect(parsed.searchParams.get("line_id")).toBe("LINE_002");
    expect(parsed.searchParams.get("start_time")).toBe("2026-12-10T08:00:00+08:00");
    expect(parsed.searchParams.get("end_time")).toBe("2026-12-10T16:00:00+08:00");
    expect(parsed.searchParams.get("limit")).toBe("50");
  });

  it("uses the overview window=1h|8h|24h param when on / and marks /accepted-events active regardless of query string", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T14:22:47.100Z"));
    mockUsePathname.mockReturnValue("/");
    mockUseSearchParams.mockReturnValue(new URLSearchParams({ line_id: "LINE_001", window: "1h" }));

    const { rerender } = render(<DashboardNav />);

    const nav = screen.getByRole("navigation", { name: "Dashboard navigation" });
    const links = Array.from(nav.querySelectorAll("a"));
    const parsed = new URL(links[2]?.getAttribute("href") ?? "", "http://127.0.0.1:3001");
    expect(parsed.searchParams.get("line_id")).toBe("LINE_001");
    expect(parsed.searchParams.get("start_time")).toBe("2026-12-10T21:22:48+08:00");
    expect(parsed.searchParams.get("end_time")).toBe("2026-12-10T22:22:48+08:00");
    expect(parsed.searchParams.get("limit")).toBe("50");

    mockUsePathname.mockReturnValue("/accepted-events");
    rerender(<DashboardNav />);
    const updatedLinks = Array.from(screen.getByRole("navigation", { name: "Dashboard navigation" }).querySelectorAll("a"));
    expect(updatedLinks[2]?.getAttribute("aria-current")).toBe("page");
  });
});
