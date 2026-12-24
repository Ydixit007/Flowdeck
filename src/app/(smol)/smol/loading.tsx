import { Skeleton } from "@/components/ui/misc";

/** Shows the moment a link is tapped, while the server answers. */
export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-4 p-3 sm:p-5" aria-busy="true">
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-96" />
    </div>
  );
}
