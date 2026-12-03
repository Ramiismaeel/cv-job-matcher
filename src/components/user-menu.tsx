import { LogOut, UserRound } from "lucide-react";
import { logoutAction } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { getSession } from "@/lib/auth/session";
import { t } from "@/i18n";

export async function UserMenu() {
  const session = await getSession();
  if (!session) return null;
  return (
    <div className="flex items-center gap-3">
      <span className="hidden items-center gap-1.5 text-sm text-muted-foreground sm:flex">
        <UserRound className="size-4" aria-hidden />
        {session.username}
      </span>
      <form action={logoutAction}>
        <Button type="submit" variant="ghost" size="sm">
          <LogOut aria-hidden />
          {t.login.logout}
        </Button>
      </form>
    </div>
  );
}
