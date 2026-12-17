import { connection } from "next/server";
import { Sparkles } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { env } from "@/env";
import { format, t } from "@/i18n";
import { getSession } from "@/lib/auth/session";
import { formatMonth, formatTokens, formatUsd } from "@/lib/format";
import { summarizeUsage, type UsageTotals } from "@/lib/llm/usage-summary";
import { usageSummaryStore } from "@/lib/llm/usage-summary-store";

/** Header badge: AI cost of the current month, with today and token counts on hover. */
export async function UsageIndicator() {
  await connection();
  const session = await getSession();
  if (!session) return null;

  const now = new Date();
  const summary = await summarizeUsage(usageSummaryStore, now, env.APP_TIMEZONE);
  const month = formatMonth(now, env.APP_TIMEZONE);
  const monthCost = formatUsd(summary.month.costUsd);

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-muted-foreground tabular-nums hover:bg-accent hover:text-accent-foreground"
          aria-label={format(t.usage.ariaLabel, { cost: monthCost, month })}
        >
          <Sparkles className="size-4" aria-hidden />
          <span className="hidden sm:inline">{format(t.usage.label, { month })}:</span>
          <span className="font-medium text-foreground">{monthCost}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">
        <dl className="grid gap-2 text-xs">
          <UsageRow title={t.usage.today} totals={summary.today} />
          <UsageRow title={format(t.usage.month, { month })} totals={summary.month} />
        </dl>
        <p className="mt-2 text-[11px] opacity-80">{t.usage.note}</p>
      </TooltipContent>
    </Tooltip>
  );
}

function UsageRow({ title, totals }: { title: string; totals: UsageTotals }) {
  return (
    <div>
      <dt className="font-medium">
        {title}: {formatUsd(totals.costUsd)}
      </dt>
      <dd className="opacity-80">
        {format(t.usage.calls, { count: totals.calls })} ·{" "}
        {format(t.usage.tokens, {
          input: formatTokens(totals.inputTokens),
          output: formatTokens(totals.outputTokens),
        })}
      </dd>
    </div>
  );
}
