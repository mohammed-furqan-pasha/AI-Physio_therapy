"use client";

import { useState } from "react";
import Link from "next/link";
import { Clinic } from "@/types/clinic";
import { User } from "@supabase/supabase-js";
import { SignOutButton } from "@/components/dashboard/sign-out-button";
import { DoctorInviteCard } from "@/components/dashboard/doctor-invite-card";
import { DoctorPatientList } from "@/components/dashboard/doctor-patient-list";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Activity, ClipboardList, FileText, HeartPulse, ShieldCheck, Stethoscope, Users } from "lucide-react";

interface DoctorDashboardProps {
  clinic: Clinic | null;
  doctorUser: User;
}

export function DoctorDashboard({ clinic, doctorUser }: DoctorDashboardProps) {
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  function handleRosterRefresh() {
    setRefreshTrigger((prev) => prev + 1);
  }

  return (
    <main className="flex min-h-screen flex-col items-center gap-8 p-6 py-12 max-w-5xl mx-auto w-full">
      {/* Header */}
      <header className="flex w-full items-center justify-between border-b pb-6">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Stethoscope className="h-6 w-6 text-teal-400" />
            <h1 className="text-2xl font-bold tracking-tight">AI Physio Clinical Portal</h1>
            <Badge variant="outline" className="border-teal-500/40 bg-teal-500/10 text-teal-300 text-xs">
              Clinician
            </Badge>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span>Clinic: <strong className="text-foreground">{clinic?.name || "Main Clinic"}</strong></span>
            <span>•</span>
            <span>Doctor: <strong className="text-foreground">{doctorUser.email}</strong></span>
          </div>
        </div>
        <SignOutButton />
      </header>

      {/* Clinical Overview Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full">
        <Card>
          <CardHeader className="p-4 pb-2">
            <CardDescription className="text-xs">Clinic Tenancy</CardDescription>
            <CardTitle className="text-base flex items-center gap-1.5 text-foreground">
              <ShieldCheck className="h-4 w-4 text-teal-400" />
              {clinic?.name || "Demonstration Clinic"}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-xs text-muted-foreground">
            Authorized single-clinic operational mode.
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-2">
            <CardDescription className="text-xs">Care Team Role</CardDescription>
            <CardTitle className="text-base flex items-center gap-1.5 text-foreground">
              <Stethoscope className="h-4 w-4 text-emerald-400" />
              Treating Clinician
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-xs text-muted-foreground">
            Full authority to issue activation codes and monitor progress.
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 pb-2">
            <CardDescription className="text-xs">Access Security</CardDescription>
            <CardTitle className="text-base flex items-center gap-1.5 text-foreground">
              <HeartPulse className="h-4 w-4 text-sky-400" />
              Server Enforced
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-xs text-muted-foreground">
            Scoped to assigned patient care teams only.
          </CardContent>
        </Card>
      </div>

      {/* Patient Onboarding (Code Generation) */}
      <section className="w-full">
        <DoctorInviteCard onCodeGenerated={handleRosterRefresh} />
      </section>

      {/* Assigned Patients Directory */}
      <section className="w-full">
        <DoctorPatientList refreshTrigger={refreshTrigger} />
      </section>

      {/* Future Foundations (Milestone 2 Foundations - Cleanly Labeled) */}
      <section className="w-full pt-4 border-t">
        <div className="mb-4">
          <h2 className="text-sm font-semibold text-foreground uppercase tracking-wider">
            Clinical Tools
          </h2>
          <p className="text-xs text-muted-foreground">
            Modules for clinician-directed rehabilitation, prescription management, and telemetry review.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Link href="/doctor/prescriptions/new" className="block group">
            <Card className="hover:border-teal-500/50 transition-colors h-full">
              <CardHeader className="p-4">
                <div className="flex items-center justify-between mb-1">
                  <ClipboardList className="h-5 w-5 text-teal-400" />
                  <Badge variant="outline" className="text-[10px] border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
                    Live
                  </Badge>
                </div>
                <CardTitle className="text-sm group-hover:text-teal-300 transition-colors">
                  Exercise Prescriptions
                </CardTitle>
                <CardDescription className="text-xs">
                  Build and assign specific exercise programs with custom target reps, sets, frequency, and clinical notes.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Card className="opacity-75 border-dashed">
            <CardHeader className="p-4">
              <div className="flex items-center justify-between mb-1">
                <FileText className="h-5 w-5 text-muted-foreground" />
                <Badge variant="secondary" className="text-[10px]">Upcoming (M3)</Badge>
              </div>
              <CardTitle className="text-sm">Clinical Report Triage</CardTitle>
              <CardDescription className="text-xs">
                Review Gemini-parsed medical documents and approve exercise suggestions before patient visibility.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card className="hover:border-teal-500/30 transition-colors">
            <CardHeader className="p-4">
              <div className="flex items-center justify-between mb-1">
                <Activity className="h-5 w-5 text-teal-400" />
                <Badge variant="outline" className="text-[10px] border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
                  Live
                </Badge>
              </div>
              <CardTitle className="text-sm">Adherence & Form Analytics</CardTitle>
              <CardDescription className="text-xs">
                Accessible via patient charts: detailed telemetry views, form warning histories, and pain progression graphs.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      </section>
    </main>
  );
}
