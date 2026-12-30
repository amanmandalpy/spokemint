import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Friends & Consented Reconnect",
  description: "Manage mutual friend connections, reconnect invitations, and blocked accounts on Spokemint.",
  alternates: { canonical: "/friends" },
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
