import { handleError, ok, parseQuery } from "@/lib/api";
import { requireAdmin, smolIntelQuery, smolSignups } from "@/server/smol";

export async function GET(request: Request) {
  try {
    await requireAdmin("superadmin");
    return ok(await smolSignups(parseQuery(request, smolIntelQuery)));
  } catch (error) {
    return handleError(error);
  }
}
