import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "https://spokemint.chat";
  const routes = [
    "",
    "/about",
    "/how-it-works",
    "/text-chat",
    "/voice-chat",
    "/video-chat",
    "/safety-guide",
    "/privacy-policy",
    "/terms",
    "/community-guidelines",
    "/contact",
    "/faq",
    "/account-deletion",
    "/premium",
    "/explore",
    "/rooms",
    "/status",
  ];
  return routes.map((route) => ({
    url: `${base}${route}`,
    lastModified: new Date(),
    changeFrequency: route === "" ? "daily" : "weekly",
    priority: route === "" ? 1 : 0.7,
  }));
}
