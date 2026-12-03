import type { MetadataRoute } from "next";

/** Lets staff add MG-OCC to their phone's Home Screen (also needed for push on iPhone). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MG-OCC – Maverick Ghouse Operations Control Centre",
    short_name: "MG-OCC",
    description: "Maverick Ghouse internal staff portal",
    start_url: "/overview",
    scope: "/",
    display: "standalone",
    background_color: "#fafafb",
    theme_color: "#e5337f",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
