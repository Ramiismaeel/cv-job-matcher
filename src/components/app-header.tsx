import Link from "next/link";
import { BriefcaseBusiness } from "lucide-react";
import { t } from "@/i18n";

export function AppHeader({ actions }: { actions?: React.ReactNode }) {
  return (
    <header className="border-b bg-background">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <BriefcaseBusiness className="size-5" aria-hidden />
          <span>{t.app.name}</span>
        </Link>
        <nav className="flex items-center gap-2">{actions}</nav>
      </div>
    </header>
  );
}
