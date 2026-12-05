import { Skeleton } from "@/components/ui/skeleton";

type Variant = "list" | "board" | "tiles" | "reading" | "calendar";

function Title() {
  return (
    <div className="space-y-2">
      <Skeleton className="h-10 w-56 rounded-xl" />
      <Skeleton className="h-4 w-80 max-w-full" />
    </div>
  );
}

/**
 * What a page looks like before its data arrives. It is shaped like the page it stands in for (a title, then the
 * kind of body the page has), so the screen does not jump when the real page lands. `admin` adds the breadcrumb row
 * and the view switch that every admin page has.
 */
export function PageSkeleton({ variant = "list", admin = false }: { variant?: Variant; admin?: boolean }) {
  return (
    <div className="space-y-6" role="status" aria-label="Loading">
      {admin && (
        <div className="space-y-4">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-10 w-80 max-w-full rounded-full" />
        </div>
      )}
      <Title />
      {variant === "tiles" && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28 rounded-[22px]" />
            ))}
          </div>
          <Skeleton className="h-64 rounded-[22px]" />
        </>
      )}
      {variant === "list" && (
        <div className="space-y-4">
          <div className="flex gap-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-8 w-24 rounded-full" />
            ))}
          </div>
          <div className="space-y-px overflow-hidden rounded-[22px] border bg-card">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <Skeleton key={i} className="h-14 rounded-none" />
            ))}
          </div>
        </div>
      )}
      {variant === "board" && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((c) => (
            <div key={c} className="space-y-3 rounded-[22px] bg-muted p-3">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-28 rounded-[18px]" />
              <Skeleton className="h-28 rounded-[18px]" />
            </div>
          ))}
        </div>
      )}
      {variant === "reading" && (
        <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
          <div className="space-y-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-9 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-96 rounded-[22px]" />
        </div>
      )}
      {variant === "calendar" && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Skeleton className="h-[28rem] rounded-[22px]" />
          <div className="space-y-4">
            <Skeleton className="h-32 rounded-[22px]" />
            <Skeleton className="h-32 rounded-[22px]" />
          </div>
        </div>
      )}
    </div>
  );
}
