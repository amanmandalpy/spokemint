import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Spokemint Premium — Country, Region & Priority Match Filters",
  description: "Explore optional Weekly, Monthly, and Yearly Spokemint Premium passes powered by Razorpay.",
  alternates: { canonical: "/premium" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
