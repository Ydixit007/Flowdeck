import { requireSuperadminPage } from "@/server/smol";
import { QuietSellersView } from "@/components/smol/quiet-sellers";

export const metadata = { title: "Quiet sellers" };

export default async function QuietSellersPage() {
  await requireSuperadminPage();
  return <QuietSellersView />;
}
