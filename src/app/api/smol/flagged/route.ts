import { handleError, ok } from "@/lib/api";
import { flaggedStores, requireAdmin } from "@/server/smol";

export async function GET() {
  try {
    await requireAdmin("superadmin");
    return ok(await flaggedStores());
  } catch (error) {
    return handleError(error);
  }
}
