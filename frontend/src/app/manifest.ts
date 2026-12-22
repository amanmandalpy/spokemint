import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Spokemint — Global Voice, Video & Text Chat",
    short_name: "Spokemint",
    description:
      "Meet new people around the world via instant random text, HD voice, and WebRTC video conversations.",
    start_url: "/",
    display: "standalone",
    background_color: "#060a17",
    theme_color: "#38bdf8",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
