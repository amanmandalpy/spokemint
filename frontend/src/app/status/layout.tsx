import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "System Status — Live Service Health & Telemetry",
  description: "Real-time availability telemetry for Spokemint database, Redis matchmaking queues, chat WebSockets, and WebRTC signaling.",
  alternates: { canonical: "/status" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
