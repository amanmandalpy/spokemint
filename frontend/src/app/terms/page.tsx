import type { Metadata } from "next";
import { PublicInfoPage } from "@/components/PublicInfoPage";

export const metadata: Metadata = {
  title: "Terms & Conditions — Spokemint",
  description: "Terms of service, 18+ eligibility rules, and Razorpay refund policy for Spokemint.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <PublicInfoPage
      badge="Terms of Service"
      title="Spokemint Terms & Conditions"
      subtitle="Effective December 2026. By accessing Spokemint you confirm you are at least 18 years old."
      sections={[
        {
          heading: "1. 18+ Eligibility",
          body: "Access is strictly limited to adults aged 18 and older. Misrepresenting age results in immediate termination.",
        },
        {
          heading: "2. Acceptable Use",
          body: "Nudity, sexually explicit acts, harassment, hate speech, threats, CSAM, scams, impersonation, and automated scraping/bots are strictly forbidden.",
        },
        {
          heading: "3. Premium Subscriptions & Refunds",
          body: "Premium filters prioritize matching without guaranteeing specific matches or verifying self-declared user gender. Unused passes qualify for refund requests within 7 days of Razorpay payment.",
        },
      ]}
    />
  );
}
