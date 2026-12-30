import type { Metadata } from "next";
import { PublicInfoPage } from "@/components/PublicInfoPage";

export const metadata: Metadata = {
  title: "Random Text Chat — Fast Ephemeral Messaging",
  description: "Start free anonymous random text chats worldwide with typing indicators, reactions, and icebreakers.",
  alternates: { canonical: "/text-chat" },
};

export default function TextChatPage() {
  return (
    <PublicInfoPage
      badge="Text Mode"
      title="Ephemeral Random Text Chat"
      subtitle="Fast, clean, real-time messaging with delivery receipts, reactions, localized icebreakers, and anti-scam protection."
      ctaHref="/chat?mode=text"
      ctaLabel="Start Text Chat"
      sections={[
        {
          heading: "Zero Persistent Message History",
          body: "Messages travel directly over authenticated WebSockets between active participants and are not persisted in our database by default.",
        },
        {
          heading: "Built-in Link & Spam Shield",
          body: "Automated safety heuristics block suspicious phishing URLs and off-platform solicitation links before they reach your screen.",
        },
      ]}
    />
  );
}
