import type { Metadata } from "next";
import { PublicInfoPage } from "@/components/PublicInfoPage";

export const metadata: Metadata = {
  title: "Random Video Chat — Encrypted 1-on-1 WebRTC",
  description: "Face-to-face encrypted WebRTC video conversations with Safe Blur privacy shield, camera controls, and PiP.",
  alternates: { canonical: "/video-chat" },
};

export default function VideoChatPage() {
  return (
    <PublicInfoPage
      badge="Video Mode"
      title="Real-Time Encrypted 1-on-1 Video Chat"
      subtitle="Connect face-to-face with DTLS-SRTP encrypted WebRTC media, Picture-in-Picture, Safe Blur curtain, and camera-off mode."
      ctaHref="/chat?mode=video"
      ctaLabel="Start Video Chat"
      sections={[
        {
          heading: "Safe Blur Privacy Shield",
          body: "New video matches begin behind a brief privacy blur you can toggle anytime, giving you full visual control.",
        },
        {
          heading: "Zero Call Recording",
          body: "Audio and video streams flow directly peer-to-peer or over LiveKit/TURN relays and are never recorded or archived by Spokemint.",
        },
      ]}
    />
  );
}
