import { fail, handleError, ok, parseQuery } from "@/lib/api";
import { requireAdmin } from "@/server/smol";
import { contentPerformance, contentPerformanceQuery, searchConsoleConfigured } from "@/server/smol-search";
import { posthogConfigured } from "@/server/smol-posthog";

// Both roles: marketing owns website content, and this is page-level traffic with no buyer, order or billing data.
export async function GET(request: Request) {
  try {
    await requireAdmin();
    const query = parseQuery(request, contentPerformanceQuery);
    if (!searchConsoleConfigured() && !posthogConfigured()) return ok({ configured: false as const });
    try {
      return ok({ configured: true as const, ...(await contentPerformance(query)) });
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Analytics unavailable", "UPSTREAM_ERROR", 502);
    }
  } catch (error) {
    return handleError(error);
  }
}
