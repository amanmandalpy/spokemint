import type { Metadata } from "next";
import { PublicInfoPage } from "@/components/PublicInfoPage";

export const metadata: Metadata = {
  title: "About Spokemint — International Random Communication Platform",
  description: "Learn how Spokemint connects adults globally with ephemeral messaging, WebRTC calls, and safety-first engineering.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <PublicInfoPage
      badge="About Spokemint"
      title="Built for Meaningful, Safe Global Conversations"
      subtitle="Spokemint is an original communication platform created to help adults aged 18+ practice languages, exchange perspectives, and meet new people without sacrificing privacy."
      sections={[
        {
          heading: "Privacy & Ephemeral Design",
          body: "Unlike legacy networks that archive every chat forever, Spokemint keeps private text messages ephemeral by default and never records private voice or video streams.",
        },
        {
          heading: "Safety-First Engineering",
          body: "From server-backed 18+ age eligibility checks and automated spam link filtering to human-in-the-loop moderation queues, safety is engineered directly into our matching core.",
        },
      ]}
    />
  );
}
