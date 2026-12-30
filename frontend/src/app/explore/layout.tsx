import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Explore Interests, Languages & Topic Rooms",
  description: "Discover live queue activity, language exchange pairs, curated interests, and moderated community rooms on Spokemint.",
  alternates: { canonical: "/explore" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
