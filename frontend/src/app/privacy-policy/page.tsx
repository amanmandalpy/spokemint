import type { Metadata } from "next";
import { PublicInfoPage } from "@/components/PublicInfoPage";

export const metadata: Metadata = {
  title: "Privacy Policy & Indian DPDP Notice — Spokemint",
  description: "How Spokemint minimizes data collection, keeps chats ephemeral, and complies with Indian DPDP privacy requirements.",
  alternates: { canonical: "/privacy-policy" },
};

export default function PrivacyPolicyPage() {
  return (
    <PublicInfoPage
      badge="Privacy & DPDP"
      title="Privacy Policy & Data Minimization Notice"
      subtitle="Last updated December 2026. Designed in alignment with Indian Digital Personal Data Protection (DPDP) principles."
      sections={[
        {
          heading: "1. What Data We Collect & Why",
          body: "We process salted HMAC-hashed IP addresses for abuse/ban enforcement, ephemeral session tokens, self-declared profile preferences, and Razorpay order references (if you purchase Premium). Private text messages are ephemeral by default and audio/video calls are never recorded.",
        },
        {
          heading: "2. Retention Periods",
          body: "Anonymous session tokens expire within 24 hours (pruned automatically). Non-content match metadata is retained up to 30 days. Safety reports and moderation logs are retained up to 90 days unless required longer for legal compliance.",
        },
        {
          heading: "3. Your Rights (Consent, Access & Erasure)",
          body: "You may update preferences, export/review account details, or permanently delete your registered account at /account or contact privacy@spokemint.chat.",
        },
      ]}
    />
  );
}
