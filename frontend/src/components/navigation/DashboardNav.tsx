"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { buildAcceptedEventsNavHref } from "../../lib/lineOverview/query";

type NavItem = Readonly<{
  routePath: string;
  href: string;
  label: string;
  subLabel: string;
  dynamicHref?: boolean;
}>;

function isRouteActive(pathname: string, routePath: string): boolean {
  if (routePath === "/") return pathname === "/";
  return pathname === routePath || pathname.startsWith(`${routePath}/`);
}

function DashboardNavBar({
  pathname,
  acceptedEventsHref
}: {
  pathname: string;
  acceptedEventsHref: string;
}) {
  const navItems: readonly NavItem[] = [
    { routePath: "/", href: "/", label: "产线总览", subLabel: "Line Overview" },
    { routePath: "/station-summary", href: "/station-summary", label: "Station Summary", subLabel: "工站汇总" },
    {
      routePath: "/accepted-events",
      href: acceptedEventsHref,
      label: "Accepted events",
      subLabel: "已入库事实",
      dynamicHref: true
    }
  ];

  return (
    <header className="dashboard-topbar">
      <div className="dashboard-topbar-inner">
        <Link href="/" className="dashboard-brand">
          <span className="dashboard-brand-title">Edge MES Dashboard</span>
          <span className="dashboard-brand-tag">Read-only · Accepted Facts</span>
        </Link>
        <nav className="dashboard-nav" aria-label="Dashboard navigation">
          {navItems.map((item) => {
            const active = isRouteActive(pathname, item.routePath);
            return (
              <Link
                key={item.routePath}
                href={item.href}
                className={active ? "dashboard-nav-link is-active" : "dashboard-nav-link"}
                aria-current={active ? "page" : undefined}
                suppressHydrationWarning={item.dynamicHref}
              >
                <span className="dashboard-nav-label">{item.label}</span>
                <span className="dashboard-nav-sublabel">{item.subLabel}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}

function DashboardNavWithSearchParams() {
  const pathname = usePathname() ?? "";
  const searchParams = useSearchParams();
  const acceptedEventsHref = buildAcceptedEventsNavHref(pathname, searchParams, new Date());
  return <DashboardNavBar pathname={pathname} acceptedEventsHref={acceptedEventsHref} />;
}

function DashboardNavFallback() {
  const pathname = usePathname() ?? "";
  const acceptedEventsHref = buildAcceptedEventsNavHref(pathname, null, new Date());
  return <DashboardNavBar pathname={pathname} acceptedEventsHref={acceptedEventsHref} />;
}

export function DashboardNav() {
  return (
    <Suspense fallback={<DashboardNavFallback />}>
      <DashboardNavWithSearchParams />
    </Suspense>
  );
}
