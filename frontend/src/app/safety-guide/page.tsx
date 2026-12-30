import type { Metadata } from "next";
import { PublicInfoPage } from "@/components/PublicInfoPage";

export const metadata: Metadata = {
  title: "Safety Guide & 18+ Protection — Spokemint",
  description: "Best practices, 18+ age eligibility assurance, and reporting tools on Spokemint.",
  alternates: { canonical: "/safety-guide" },
};

export default function SafetyGuidePage() {
  return (
    <PublicInfoPage
      badge="Safety Guide"
      title="Staying Safe on Spokemint (18+ Only)"
      subtitle="Every chat session puts Report, Block, and Next one click away. Follow these precautions for a safe experience."
      sections={[
        {
          heading: "Protect Your Personal Identity",
          body: "Never share your full name, phone number, home address, bank/UPI details, or personal social media handles. Be cautious of anyone pressuring you to move off-platform.",
        },
        {
          heading: "Report Suspected Underage Users Immediately",
          body: "Spokemint strictly prohibits anyone under 18. Selecting 'Suspected minor' in the Report dialog immediately terminates the session, blocks matching, and escalates to human moderators.",
        },
        {
          heading: "Human Review Before Permanent Enforcement",
          body: "Automated safety signals help block scam links and prioritize urgent tickets, while permanent bans undergo human moderator verification and support appeals.",
        },
      ]}
    />
  );
}
