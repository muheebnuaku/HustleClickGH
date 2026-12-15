import type { MetadataRoute } from "next";

// Web app manifest: makes the site installable and is what the Android app
// (a Trusted Web Activity, see android/) is built from.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "HustleClickGH",
    short_name: "HustleClickGH",
    description: "Record voice and video for paid AI data projects and get paid by Mobile Money.",
    start_url: "/dashboard?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#00112d",
    theme_color: "#00112d",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
