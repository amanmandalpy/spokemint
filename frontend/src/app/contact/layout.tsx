import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Contact Spokemint Support & Safety",
  description: "Submit safety escalations, Razorpay billing inquiries, privacy DPDP requests, or general feedback.",
  alternates: { canonical: "/contact" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
