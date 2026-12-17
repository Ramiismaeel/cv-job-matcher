import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { Skeleton } from "@/components/ui/skeleton";
import { UsageIndicator } from "@/components/usage-indicator";
import { UserMenu } from "@/components/user-menu";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <AppHeader
        actions={
          <>
            <Suspense fallback={<Skeleton className="h-8 w-24" />}>
              <UsageIndicator />
            </Suspense>
            <Suspense fallback={<Skeleton className="h-8 w-32" />}>
              <UserMenu />
            </Suspense>
          </>
        }
      />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">{children}</main>
    </>
  );
}
