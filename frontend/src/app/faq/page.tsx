import type { Metadata } from "next";
import { PublicInfoPage } from "@/components/PublicInfoPage";

export const metadata: Metadata = {
  title: "Frequently Asked Questions — Spokemint",
  description: "Answers about anonymous chats, 18+ checks, WebRTC privacy, and Razorpay Premium passes.",
  alternates: { canonical: "/faq" },
};

export default function FaqPage() {
  return (
    <PublicInfoPage
      badge="FAQ"
      title="Frequently Asked Questions"
      subtitle="Everything you need to know about matching, safety, and privacy on Spokemint."
      sections={[
        {
          heading: "Do I need an account to start chatting?",
          body: "No. Temporary anonymous sessions work instantly once you complete the 18+ eligibility check.",
        },
        {
          heading: "Are video calls or text chats recorded?",
          body: "No. Private text chats are ephemeral by default and voice/video media are never recorded.",
        },
        {
          heading: "Are gender filters verified?",
          body: "Gender tags are self-declared by users and unverified. Premium filters prioritize matching without guaranteeing outcomes.",
        },
      ]}
    />
  );
}
