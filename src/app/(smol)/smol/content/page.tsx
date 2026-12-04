import { Suspense } from "react";
import { ContentList } from "@/components/smol/content/content-list";

export const metadata = { title: "Website content" };

// Both roles: the API route re-checks requireAdmin(), and only delete is superadmin-gated.
export default function ContentPage() {
  return (
    <Suspense>
      <ContentList />
    </Suspense>
  );
}
