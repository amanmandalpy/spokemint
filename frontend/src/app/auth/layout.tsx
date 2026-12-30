import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign In or Register — Spokemint Account",
  description: "Sign in, create an optional Spokemint account, verify email, or recover password.",
  alternates: { canonical: "/auth" },
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
