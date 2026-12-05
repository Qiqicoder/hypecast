import type { MetadataRoute } from "next"
import { SITE_DESCRIPTION } from "@/lib/site-copy"

// Icons are the @HypeCastAI X avatar (public/icon-*.png, apple-touch-icon.png).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HypeCast",
    short_name: "HypeCast",
    description: SITE_DESCRIPTION,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#faf9f5",
    theme_color: "#faf9f5",
    icons: [
      { src: "/icon-96.png", sizes: "96x96", type: "image/png", purpose: "any" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/apple-touch-icon.png", sizes: "180x180", type: "image/png", purpose: "any" },
    ],
  }
}
