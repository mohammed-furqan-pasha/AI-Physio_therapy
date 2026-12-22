"use client";

import { useEffect, useState } from "react";
import { fetchPatientPrescribedExercises, PatientPrescriptionState } from "@/lib/supabase/patient-exercises";
import { AssignedExercises } from "@/components/patient/assigned-exercises";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertCircle, Calendar, ClipboardList, Info, Loader2, RefreshCw, Stethoscope } from "lucide-react";

export function MyTreatmentPlan() {
  const [state, setState] = useState<PatientPrescriptionState | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadPlan(forceRefresh = false) {
    setLoading(true);
    try {
      const res = await fetchPatientPrescribedExercises(forceRefresh);
      setState(res);
    } catch (err) {
      console.error("Error loading patient treatment plan:", err);
      setState({
        isActivated: false,
        hasPlan: false,
        isError: true,
        program: null,
        assignedExercises: [],
        message: "Network or authorization error retrieving assigned exercises.",
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPlan();
  }, []);

  if (loading) {
    return (
      <Card className="w-full bento-glow-card">
        <CardContent className="flex items-center justify-center p-8 text-xs text-muted-foreground gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Loading your prescribed treatment plan...
        </CardContent>
      </Card>
    );
  }

  // 1. Recoverable Error State: Never conflate failed queries with empty plans
  if (state?.isError) {
    return (
      <Card className="w-full border-destructive/40 bg-destructive/5 bento-glow-card">
        <CardHeader className="text-center p-6">
          <AlertCircle className="mx-auto h-8 w-8 text-destructive mb-2" />
          <CardTitle className="text-base text-destructive">Failed to Load Treatment Plan</CardTitle>
          <CardDescription className="text-xs max-w-md mx-auto text-muted-foreground">
            {state.message || "An unexpected error occurred while loading your treatment plan."}
          </CardDescription>
          <div className="pt-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadPlan(true)}
              className="text-xs gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Try Again
            </Button>
          </div>
        </CardHeader>
      </Card>
    );
  }

  // 2. Valid Empty State: Clinician has not assigned a plan yet
  if (!state || !state.hasPlan || !state.program) {
    return (
      <Card className="w-full border-dashed bento-glow-card">
        <CardHeader className="text-center p-6">
          <ClipboardList className="mx-auto h-8 w-8 text-muted-foreground/60 mb-2" />
          <CardTitle className="text-base">No Prescribed Exercises Yet</CardTitle>
          <CardDescription className="text-xs max-w-md mx-auto">
            {state?.message || "Your clinician has not assigned exercises yet. When your physical therapist assigns a rehabilitation plan, your prescribed movements will appear here."}
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const { program, assignedExercises, clinicName } = state;

  return (
    <div className="flex flex-col gap-4 w-full">
      <Card className="clinical-glass border-primary/30 bento-glow-card">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Stethoscope className="h-4 w-4 text-primary" />
                <CardTitle className="text-base text-foreground">
                  {program.title}
                </CardTitle>
                <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400 text-xs">
                  Active
                </Badge>
              </div>
              <CardDescription className="text-xs mt-1">
                Prescribed by your clinical team at {clinicName || "your clinic"}
              </CardDescription>
            </div>

            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                Started {new Date(program.startDate).toLocaleDateString()}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => loadPlan(true)}
                className="h-7 px-2 text-xs"
                title="Refresh plan"
              >
                <RefreshCw className="h-3 w-3" />
              </Button>
            </div>
          </div>
        </CardHeader>

        {program.instructions && (
          <CardContent className="pt-0 pb-3">
            <div className="flex items-start gap-2 bg-muted/40 p-2.5 rounded-lg border border-border text-xs text-muted-foreground">
              <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <div>
                <strong className="text-foreground">Clinician Instructions: </strong>
                {program.instructions}
              </div>
            </div>
          </CardContent>
        )}
      </Card>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-foreground">
          Assigned Exercises ({assignedExercises.length})
        </h3>
        <AssignedExercises exercises={assignedExercises} />
      </div>
    </div>
  );
}
