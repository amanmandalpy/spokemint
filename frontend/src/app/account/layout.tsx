import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Account, Trust & Growth Center",
  description: "Manage your Spokemint profile, privacy preferences, verification, badges, referrals, and support tickets.",
  alternates: { canonical: "/account" },
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
