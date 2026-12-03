import type { MetadataRoute } from "next";

/** Internal staff portal: never indexed by search engines. */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
