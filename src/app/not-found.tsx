import Link from "next/link";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <p className="text-muted-foreground">{t.common.notFound}</p>
      <Button asChild variant="outline">
        <Link href="/">{t.common.back}</Link>
      </Button>
    </main>
  );
}
