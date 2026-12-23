import { requireSuperadminPage } from "@/server/smol";
import { FlaggedView } from "@/components/smol/flagged-view";

export const metadata = { title: "Flagged stores" };

export default async function FlaggedPage() {
  await requireSuperadminPage();
  return <FlaggedView />;
}
