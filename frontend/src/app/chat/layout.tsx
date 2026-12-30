import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Live Random Chat Studio",
  description: "Encrypted 1-on-1 random text, voice, and WebRTC video chat workspace on Spokemint.",
  alternates: { canonical: "/chat" },
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
