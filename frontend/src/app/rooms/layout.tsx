import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Community Topic Rooms — Moderated Text Lounges",
  description: "Join capacity-capped, real-time moderated language and interest discussion rooms on Spokemint.",
  alternates: { canonical: "/rooms" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
