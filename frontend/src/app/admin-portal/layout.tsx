import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Trust & Operations Console",
  description: "Spokemint staff moderation, analytics, bans, refunds, and platform operations console.",
  alternates: { canonical: "/admin-portal" },
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
