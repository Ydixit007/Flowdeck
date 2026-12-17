import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ContentPerformanceView } from "@/components/smol/content/content-performance";

export const metadata = { title: "Content performance" };

type Props = { params: Promise<{ id: string }> };

// Both roles: the API routes re-check requireAdmin().
export default async function ContentPerformanceRoute({ params }: Props) {
  const { id } = await params;
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  return (
    <Suspense>
      <ContentPerformanceView id={id} />
    </Suspense>
  );
}
