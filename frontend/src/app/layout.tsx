import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { SpokemintProvider } from "@/components/SpokemintProvider";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://spokemint.chat";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Spokemint — Meet New People Around The World | Random Text, Voice & Video Chat",
    template: "%s | Spokemint",
  },
  description:
    "Meet new people around the world with instant random text, voice, and WebRTC video chat. Anonymous by default, 18+ age-gated, moderated, and multilingual.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "Spokemint — Meet New People Around The World",
    description:
      "Instant random text, HD voice, and encrypted video conversations across 150+ countries.",
    type: "website",
    siteName: "Spokemint",
    url: SITE_URL,
  },
  twitter: {
    card: "summary_large_image",
    title: "Spokemint — Global Voice, Video & Text Chat",
    description: "Meet new people worldwide safely with ephemeral chat and encrypted WebRTC.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Spokemint",
    url: SITE_URL,
    description:
      "18+ global random text, HD voice, and encrypted WebRTC video chat platform with ephemeral messaging.",
  };

  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className={`${jakarta.className} min-h-screen flex flex-col antialiased spokemint-gradient-bg`}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-sky-600 focus:px-4 focus:py-2 focus:text-white"
        >
          Skip to main content
        </a>
        <SpokemintProvider>
          <Header />
          <main id="main-content" className="flex-1">{children}</main>
          <Footer />
        </SpokemintProvider>
      </body>
    </html>
  );
}
