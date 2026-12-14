import "../styles/globals.css";
import type { ReactNode } from "react";
import { DashboardNav } from "../components/navigation/DashboardNav";

export const metadata = {
  title: "Edge MES Dashboard",
  description: "Read-only accepted station-event facts dashboard"
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <DashboardNav />
        {children}
      </body>
    </html>
  );
}
