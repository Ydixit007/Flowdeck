import { requireSuperadminPage } from "@/server/smol";
import { EmailSettings } from "@/components/smol/admin-tools";

export const metadata = { title: "Email settings" };

export default async function EmailSettingsPage() {
  await requireSuperadminPage();
  return <EmailSettings />;
}
