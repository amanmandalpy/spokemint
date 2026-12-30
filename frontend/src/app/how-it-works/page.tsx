import type { Metadata } from "next";
import { PublicInfoPage } from "@/components/PublicInfoPage";

export const metadata: Metadata = {
  title: "How Spokemint Works — Instant Random Matchmaking",
  description: "Discover how Spokemint pairs compatible participants using Redis matchmaking, WebRTC media, and 18+ safety controls.",
  alternates: { canonical: "/how-it-works" },
};

export default function HowItWorksPage() {
  return (
    <PublicInfoPage
      badge="How It Works"
      title="From Preference Selection to Live Call in Under a Second"
      subtitle="Spokemint combines high-concurrency Redis matchmaking with WebRTC media connections."
      sections={[
        {
          heading: "1. Choose Mode & Preferences",
          body: "Select Text, Voice, or Video chat, set your preferred language and optional topic interests, or apply Premium country and gender filters.",
        },
        {
          heading: "2. Complete 18+ Eligibility Check",
          body: "Confirm your birth year and accept our community safety agreement so minors remain excluded from adult spaces.",
        },
        {
          heading: "3. Connect, Chat, or Tap Next",
          body: "Speak live with encrypted WebRTC or tap Next anytime to skip with an automatic cooldown preventing immediate re-matching.",
        },
      ]}
    />
  );
}
