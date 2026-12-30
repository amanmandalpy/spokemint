import type { Metadata } from "next";
import { PublicInfoPage } from "@/components/PublicInfoPage";

export const metadata: Metadata = {
  title: "Community Guidelines — Spokemint",
  description: "Expected behavior and zero-tolerance safety standards across Spokemint text, voice, and video.",
  alternates: { canonical: "/community-guidelines" },
};

export default function CommunityGuidelinesPage() {
  return (
    <PublicInfoPage
      badge="Community Guidelines"
      title="Respectful Global Conversations"
      subtitle="Keep Spokemint welcoming, comfortable, and safe for everyone."
      sections={[
        {
          heading: "Be Respectful & Consent-First",
          body: "Treat every stranger with courtesy. Never screenshot, record, or distribute someone's video or voice without explicit consent.",
        },
        {
          heading: "Zero Tolerance Items",
          body: "Underage users, CSAM, non-consensual nudity, self-harm encouragement, hate speech, violent threats, and financial scams trigger immediate removal.",
        },
      ]}
    />
  );
}
