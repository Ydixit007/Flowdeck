import type { MetadataRoute } from "next";

// Internal admin panel: no bot crawls anything.
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
