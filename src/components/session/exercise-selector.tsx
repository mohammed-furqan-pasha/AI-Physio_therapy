"use client";

import { useEffect } from "react";
import { useSessionStore } from "@/store/session-store";
import { AlertCircle, Loader2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PrescribedExerciseDetail } from "@/lib/supabase/patient-exercises";

export function ExerciseSelector() {
  const exercise = useSessionStore((s) => s.exercise);
  const exercises = useSessionStore((s) => s.exercises);
  const exercisesLoading = useSessionStore((s) => s.exercisesLoading);
  const hasPlan = useSessionStore((s) => s.hasPlan);
  const prescriptionMessage = useSessionStore((s) => s.prescriptionMessage);
  const setExercise = useSessionStore((s) => s.setExercise);
  const loadExercises = useSessionStore((s) => s.loadExercises);

  useEffect(() => {
    loadExercises();
  }, [loadExercises]);

  if (exercisesLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-teal-400" />
        Loading assigned prescription...
      </div>
    );
  }

  if (!hasPlan || exercises.length === 0) {
    return (
      <div className="flex flex-col items-center gap-1.5 p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-center max-w-sm">
        <div className="flex items-center gap-1.5 text-amber-400 text-xs font-semibold">
          <AlertCircle className="h-4 w-4" />
          No Prescribed Exercises Available
        </div>
        <p className="text-[11px] text-muted-foreground">
          {prescriptionMessage || "Your clinician has not assigned active exercises for your plan."}
        </p>
      </div>
    );
  }

  const currentPrescribed = exercise as PrescribedExerciseDetail;

  return (
    <div className="flex flex-col w-full items-center gap-2">
      <Select value={exercise.id} onValueChange={setExercise}>
        <SelectTrigger className="w-72">
          <SelectValue placeholder="Select prescribed exercise" />
        </SelectTrigger>
        <SelectContent>
          {exercises.map((ex) => (
            <SelectItem key={ex.id} value={ex.id}>
              {ex.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {currentPrescribed && currentPrescribed.targetSets && (
        <div className="text-[11px] text-teal-300 font-medium">
          Prescribed Target: {currentPrescribed.targetSets} sets × {currentPrescribed.targetRepsPerSet} reps ({currentPrescribed.targetFrequencyPerWeek}x/wk)
        </div>
      )}
    </div>
  );
}
