import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HackNexus",
    short_name: "HackNexus",
    description: "Event-day hub for participants, judges, volunteers and organisers.",
    id: "/",
    start_url: "/dashboard?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f7f6fb",
    theme_color: "#cdd4ff",
    categories: ["productivity", "events"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Judge queue", url: "/judge", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Volunteer desk", url: "/volunteer", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
