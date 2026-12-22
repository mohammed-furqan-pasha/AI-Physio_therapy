import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { PainRangeStats } from "@/types/profile-stats";
import { cn } from "@/lib/utils";

const RANGE_LABELS: Record<PainRangeStats["range"], string> = {
  low: "Low pain (0-3)",
  moderate: "Moderate pain (4-6)",
  high: "High pain (7-10)",
};

const RANGE_STYLES: Record<
  PainRangeStats["range"],
  { container: string; badge: string }
> = {
  low: {
    container: "border-emerald-500/30 border-l-emerald-500 bg-emerald-500/5",
    badge: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  },
  moderate: {
    container: "border-amber-500/30 border-l-amber-500 bg-amber-500/5",
    badge: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  },
  high: {
    container: "border-rose-500/30 border-l-rose-500 bg-rose-500/5",
    badge: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  },
};

function formatDuration(seconds: number): string {
  const mins = Math.round(seconds / 60);
  return `${mins}m`;
}

export function PainRangeBreakdown({ ranges }: { ranges: PainRangeStats[] }) {
  const withData = ranges.filter((r) => r.sessionCount > 0);
  if (withData.length === 0) return null;

  return (
    <Card className="bento-glow-card">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Performance by pain level</CardTitle>
        <CardDescription className="text-xs">
          How your reps, pace, and sets change depending on how much pain you reported.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {withData.map((r) => {
          const style = RANGE_STYLES[r.range];
          return (
            <div
              key={r.range}
              className={cn(
                "rounded-xl border border-l-4 p-3.5",
                style.container
              )}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-foreground">
                  {RANGE_LABELS[r.range]}
                </p>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums",
                    style.badge
                  )}
                >
                  {r.sessionCount} {r.sessionCount === 1 ? "session" : "sessions"}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-lg bg-background/60 border border-border/50 px-2.5 py-1.5">
                  <p className="text-[10px] text-muted-foreground">Avg reps</p>
                  <p className="font-semibold tabular-nums text-foreground">
                    {r.avgReps.toFixed(1)}
                  </p>
                </div>
                <div className="rounded-lg bg-background/60 border border-border/50 px-2.5 py-1.5">
                  <p className="text-[10px] text-muted-foreground">Avg duration</p>
                  <p className="font-semibold tabular-nums text-foreground">
                    {formatDuration(r.avgDurationSeconds)}
                  </p>
                </div>
                <div className="rounded-lg bg-background/60 border border-border/50 px-2.5 py-1.5">
                  <p className="text-[10px] text-muted-foreground">Avg sets</p>
                  <p className="font-semibold tabular-nums text-foreground">
                    {r.avgSetCount.toFixed(1)}
                  </p>
                </div>
                <div className="rounded-lg bg-background/60 border border-border/50 px-2.5 py-1.5">
                  <p className="text-[10px] text-muted-foreground">Pace</p>
                  <p className="font-semibold tabular-nums text-foreground capitalize truncate">
                    {r.avgRepsPerMinute.toFixed(1)}/m · {r.dominantPaceCategory ?? "—"}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
