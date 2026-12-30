import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Offline — Spokemint",
  description: "You are currently offline. Live chat and calling require an active internet connection.",
  alternates: { canonical: "/offline" },
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
