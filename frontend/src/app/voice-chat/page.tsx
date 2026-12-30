import type { Metadata } from "next";
import { PublicInfoPage } from "@/components/PublicInfoPage";

export const metadata: Metadata = {
  title: "Random Voice Chat — HD WebRTC Audio Calls",
  description: "Have spontaneous voice conversations worldwide with live audio quality metrics and instant mute/next controls.",
  alternates: { canonical: "/voice-chat" },
};

export default function VoiceChatPage() {
  return (
    <PublicInfoPage
      badge="Voice Mode"
      title="Crystal-Clear WebRTC Voice Chat"
      subtitle="Talk hands-free with people around the globe—ideal for cultural exchange, late-night conversations, and speaking practice."
      ctaHref="/chat?mode=voice"
      ctaLabel="Start Voice Chat"
      sections={[
        {
          heading: "Explicit Microphone Permission",
          body: "Spokemint never activates your microphone until you explicitly start a voice session and approve browser or Android permissions.",
        },
        {
          heading: "Live Connection Telemetry",
          body: "Monitor round-trip latency and connection stability in real time with automatic ICE recovery if your mobile network switches.",
        },
      ]}
    />
  );
}
