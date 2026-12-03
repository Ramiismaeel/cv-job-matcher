import { cn } from "@/lib/utils";

export type ScoreTone = "high" | "good" | "medium" | "low";

export function scoreTone(score: number): ScoreTone {
  if (score >= 85) return "high";
  if (score >= 70) return "good";
  if (score >= 60) return "medium";
  return "low";
}

const TONE_CLASSES: Record<ScoreTone, string> = {
  high: "bg-emerald-100 text-emerald-900 ring-emerald-600/20",
  good: "bg-lime-100 text-lime-900 ring-lime-600/20",
  medium: "bg-amber-100 text-amber-900 ring-amber-600/20",
  low: "bg-red-100 text-red-900 ring-red-600/20",
};

export function ScoreBadge({ score, className }: { score: number | null; className?: string }) {
  if (score === null) return <span className="text-muted-foreground">–</span>;
  return (
    <span
      className={cn(
        "inline-flex min-w-12 justify-center rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ring-1 ring-inset",
        TONE_CLASSES[scoreTone(score)],
        className,
      )}
    >
      {score} %
    </span>
  );
}
