"use client";

import { PrescribedExerciseDetail } from "@/lib/supabase/patient-exercises";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowRight, Flame, PlayCircle, Repeat, ShieldCheck } from "lucide-react";
import Link from "next/link";

interface AssignedExercisesProps {
  exercises: PrescribedExerciseDetail[];
}

function getAssignedExercisesGridClass(count: number): string {
  if (count <= 1) return "grid-cols-1";
  if (count === 2 || count === 4) return "grid-cols-1 sm:grid-cols-2";
  return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";
}

export function AssignedExercises({ exercises }: AssignedExercisesProps) {
  if (exercises.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-8 text-center text-xs text-muted-foreground bento-glow-card">
        No active exercises currently prescribed. Please contact your clinician.
      </div>
    );
  }

  return (
    <div className={`grid ${getAssignedExercisesGridClass(exercises.length)} gap-4 w-full`}>
      {exercises.map((ex) => (
        <Card key={ex.programExerciseId || ex.id} className="flex flex-col justify-between hover:border-primary/50 transition-colors bento-glow-card">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <Badge variant="default" className="text-[10px] uppercase">
                {ex.bodySide || "Bilateral"}
              </Badge>
              <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                <Repeat className="h-3 w-3" />
                {ex.targetFrequencyPerWeek}x / week
              </span>
            </div>
            <CardTitle className="text-base font-bold text-foreground mt-1">
              {ex.name}
            </CardTitle>
            <CardDescription className="text-xs">
              Prescribed Target: <strong className="text-foreground">{ex.targetSets} sets × {ex.targetRepsPerSet} reps</strong>
            </CardDescription>
          </CardHeader>

          <CardContent className="flex flex-col gap-3 pt-0">
            {ex.clinicalNotes && (
              <p className="text-[11px] text-muted-foreground bg-muted/40 p-2 rounded italic">
                &quot;{ex.clinicalNotes}&quot;
              </p>
            )}

            <Button
              className="w-full text-xs h-10"
              asChild
            >
              <Link href={`/session?exercise=${encodeURIComponent(ex.id)}`}>
                <PlayCircle className="mr-1.5 h-4 w-4" />
                Start Session
              </Link>
            </Button>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
