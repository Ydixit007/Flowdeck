import { z } from "zod";
import { fail, handleError, ok, parseBody } from "@/lib/api";
import { requireAdmin } from "@/server/smol";
import { adminApi } from "@/server/smol-admin";
import { contentAccess } from "@/lib/content";

// smolbusiness.in blog posts and landing pages (SMOL-436), forwarded to the backend admin API; access rules in contentAccess.

type Ctx = { params: Promise<{ path?: string[] }> };

async function proxy(request: Request, { params }: Ctx, method: "GET" | "POST") {
  try {
    const user = await requireAdmin();
    // Clients call /api/smol/content[/<id>[/action]]; the backend path always starts with content/.
    const path = ["content", ...((await params).path ?? [])].join("/");
    const access = contentAccess(path, method, user.role);
    if ("status" in access) return fail(access.message, access.status === 403 ? "FORBIDDEN" : "NOT_FOUND", access.status);
    // Shape and content rules are the backend's (it re-validates what it stores); here only "is it an object".
    const body = method === "POST" ? await parseBody(request, z.record(z.string(), z.unknown())) : undefined;
    const result = await adminApi(path, { method, search: method === "GET" ? new URL(request.url).search : "", body, by: user.email });
    if (result.status !== 200) return fail(result.message, "BACKEND_REJECTED", result.status);
    if (access.action === "preview") {
      const { token } = result.data as { token: string };
      const site = (process.env.SMOL_WEB_URL || "https://smolbusiness.in").replace(/\/$/, "");
      return ok({ url: `${site}/content-preview?token=${encodeURIComponent(token)}` });
    }
    return ok(result.data);
  } catch (error) {
    return handleError(error);
  }
}

export const GET = (request: Request, ctx: Ctx) => proxy(request, ctx, "GET");
export const POST = (request: Request, ctx: Ctx) => proxy(request, ctx, "POST");
