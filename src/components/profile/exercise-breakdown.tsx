import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ExerciseBreakdownEntry } from "@/types/profile-stats";
import { cn } from "@/lib/utils";

const BAR_GRADIENTS = [
  "from-blue-600 to-cyan-400",
  "from-indigo-600 to-violet-400",
  "from-teal-600 to-emerald-400",
  "from-sky-600 to-blue-400",
];

export function ExerciseBreakdown({ entries }: { entries: ExerciseBreakdownEntry[] }) {
  if (entries.length === 0) return null;
  const maxReps = Math.max(...entries.map((e) => e.totalReps));

  return (
    <Card className="bento-glow-card">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Exercise breakdown</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {entries.map((e, index) => {
          const pct = maxReps > 0 ? Math.min(100, Math.round((e.totalReps / maxReps) * 100)) : 0;
          const gradient = BAR_GRADIENTS[index % BAR_GRADIENTS.length];
          return (
            <div
              key={e.exerciseId}
              className="flex flex-col gap-2 rounded-xl border border-border/60 bg-muted/40 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-sm text-foreground">
                  {e.exerciseName}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 tabular-nums text-[11px]">
                  <span className="rounded-md bg-blue-500/15 px-2 py-0.5 font-medium text-blue-600 dark:text-blue-400">
                    {e.totalReps} reps
                  </span>
                  <span className="rounded-md bg-background/70 border border-border/60 px-2 py-0.5 text-muted-foreground">
                    {e.sessionCount} {e.sessionCount === 1 ? "session" : "sessions"}
                  </span>
                  <span className="rounded-md bg-background/70 border border-border/60 px-2 py-0.5 text-muted-foreground">
                    best {e.bestSessionReps}
                  </span>
                </div>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={cn("h-full rounded-full bg-gradient-to-r transition-all", gradient)}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
