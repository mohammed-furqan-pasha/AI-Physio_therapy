"use client";

import { useState, useCallback } from "react";
import { PatientDetailData } from "@/types/prescription";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PrescriptionList } from "@/components/doctor/prescription-list";
import { PatientProgress } from "@/components/doctor/patient-progress";
import { Activity, ArrowLeft, Calendar, ClipboardList, PlusCircle, RefreshCw, ShieldCheck, Stethoscope, User } from "lucide-react";
import Link from "next/link";

interface PatientDetailProps {
  initialData: PatientDetailData;
}

export function PatientDetail({ initialData }: PatientDetailProps) {
  const [data, setData] = useState<PatientDetailData>(initialData);
  const [refreshing, setRefreshing] = useState(false);

  const reloadPatientData = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch(`/api/doctor/patients/${data.patientId}`);
      if (res.ok) {
        const json = await res.json();
        if (json.patient) {
          setData(json.patient);
        }
      }
    } catch (err) {
      console.error("Failed to refresh patient detail:", err);
    } finally {
      setRefreshing(false);
    }
  }, [data.patientId]);

  const allPrograms = [
    ...(data.activeProgram ? [data.activeProgram] : []),
    ...data.pastPrograms,
  ];

  return (
    <div className="flex flex-col gap-8 w-full max-w-5xl mx-auto">
      {/* Navigation & Header */}
      <div className="flex flex-col gap-4 border-b pb-6">
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/dashboard">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Patient Directory
            </Link>
          </Button>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={reloadPatientData}
              disabled={refreshing}
              className="text-xs h-8"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button
              size="sm"
              className="bg-teal-600 hover:bg-teal-700 text-white text-xs h-8"
              asChild
            >
              <Link href={`/doctor/prescriptions/new?patientId=${data.patientId}`}>
                <PlusCircle className="mr-1.5 h-3.5 w-3.5" />
                Prescribe Plan
              </Link>
            </Button>
          </div>
        </div>

        {/* Patient Profile Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-full bg-teal-500/10 border border-teal-500/30 flex items-center justify-center text-teal-300">
              <User className="h-6 w-6" />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-foreground">
                  {data.fullName || `Patient #${data.patientId.slice(0, 8)}`}
                </h1>
                <Badge
                  variant="outline"
                  className={`text-[10px] uppercase font-semibold ${
                    data.careTeamStatus === "active"
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                      : "text-muted-foreground"
                  }`}
                >
                  {data.careTeamStatus}
                </Badge>
              </div>
              <span className="font-mono text-xs text-muted-foreground">
                Patient ID: {data.patientId}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-teal-400" />
              <span>{data.clinicName}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" />
              <span>Assigned {new Date(data.assignedAt).toLocaleDateString()}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-teal-400" />
              <span>{data.sessions.length} Completed Session{data.sessions.length === 1 ? "" : "s"}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Active Prescription Hero (If present) */}
      {data.activeProgram ? (
        <Card className="border-teal-500/30 bg-teal-950/10">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ClipboardList className="h-5 w-5 text-teal-400" />
                <div>
                  <CardTitle className="text-base text-foreground">
                    Active Treatment Plan: {data.activeProgram.title}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Started {new Date(data.activeProgram.startDate).toLocaleDateString()}
                    {data.activeProgram.endDate ? ` • Target End: ${new Date(data.activeProgram.endDate).toLocaleDateString()}` : ""}
                  </CardDescription>
                </div>
              </div>
              <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400 text-xs">
                Active Protocol
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {data.activeProgram.instructions && (
              <p className="text-xs text-muted-foreground bg-background/50 p-2.5 rounded border">
                <strong>Clinician Directives:</strong> {data.activeProgram.instructions}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {data.activeProgram.exercises.map((ex) => (
                <div
                  key={ex.id}
                  className="rounded-lg border bg-background/80 p-3 flex flex-col gap-1 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs text-foreground capitalize">
                      {ex.exerciseId.replace(/-/g, " ")}
                    </span>
                    <Badge variant="outline" className="text-[9px] uppercase">
                      {ex.bodySide || "Bilateral"}
                    </Badge>
                  </div>
                  <div className="text-xs text-teal-300 font-medium">
                    {ex.targetSets} sets × {ex.targetRepsPerSet} reps
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Target: {ex.targetFrequencyPerWeek} sessions / week • {ex.restDurationSeconds}s rest
                  </div>
                  {ex.clinicalNotes && (
                    <div className="text-[10px] text-muted-foreground italic mt-1 border-t pt-1">
                      {ex.clinicalNotes}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-dashed p-6 text-center">
          <CardContent className="flex flex-col items-center gap-2 p-0">
            <ClipboardList className="h-8 w-8 text-muted-foreground/60" />
            <h3 className="font-semibold text-sm text-foreground">No Active Prescription</h3>
            <p className="text-xs text-muted-foreground max-w-md">
              This patient does not currently have an active rehabilitation program.
              Click below to select movements from the catalog and assign sets, repetitions, and weekly targets.
            </p>
            <Button
              size="sm"
              className="bg-teal-600 hover:bg-teal-700 text-white text-xs mt-2"
              asChild
            >
              <Link href={`/doctor/prescriptions/new?patientId=${data.patientId}`}>
                <PlusCircle className="mr-1.5 h-3.5 w-3.5" />
                Create First Prescription
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Analytics, Telemetry & Progress */}
      <section className="w-full">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
          <Activity className="h-4 w-4 text-teal-400" />
          Rehabilitation Progress & Adherence
        </h2>
        <PatientProgress adherence={data.adherence} sessions={data.sessions} />
      </section>

      {/* Prescription Management List */}
      <section className="w-full">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-2">
          <Stethoscope className="h-4 w-4 text-teal-400" />
          Prescription History & Status
        </h2>
        <PrescriptionList
          programs={allPrograms}
          patientId={data.patientId}
          onProgramUpdated={reloadPatientData}
        />
      </section>
    </div>
  );
}
