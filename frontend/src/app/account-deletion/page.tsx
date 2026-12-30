import type { Metadata } from "next";
import { PublicInfoPage } from "@/components/PublicInfoPage";

export const metadata: Metadata = {
  title: "Account & Data Deletion — Spokemint",
  description: "Instructions for deleting your Spokemint web or Android account and understanding safety metadata retention.",
  alternates: { canonical: "/account-deletion" },
};

export default function AccountDeletionPage() {
  return (
    <PublicInfoPage
      badge="Account Deletion"
      title="Delete Your Spokemint Account & Data"
      subtitle="You can permanently delete your registered Spokemint account at any time from either the website or Android app."
      ctaHref="/account"
      ctaLabel="Go to Account Deletion"
      sections={[
        {
          heading: "Web & Android Self-Service Steps",
          body: "Sign in -> Open Account Center (/account) -> Click 'Delete Account' and confirm. All email credentials, profile handles, preferences, and active tokens are immediately erased/revoked.",
        },
        {
          heading: "30-Day Safety Metadata Disclosure",
          body: "To prevent ban evasion and safeguard users, hashed safety identifiers, block relationships, and moderation reports remain isolated for 30 days (up to 90 days for open moderation tickets) before automated pruning.",
        },
      ]}
    />
  );
}
