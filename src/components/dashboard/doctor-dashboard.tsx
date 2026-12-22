"use client";

import { useState } from "react";
import Link from "next/link";
import { Clinic } from "@/types/clinic";
import { User } from "@supabase/supabase-js";
import { BentoGlowGrid } from "@/components/layout/bento-glow";
import { DoctorInviteCard } from "@/components/dashboard/doctor-invite-card";
import { DoctorPatientList } from "@/components/dashboard/doctor-patient-list";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PlusCircle, ShieldCheck, Stethoscope } from "lucide-react";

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
    <BentoGlowGrid className="flex flex-col gap-5 w-full">
      {/* Compact Clinician Action Bar */}
      <div className="bento-glow-card clinical-glass flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/15 text-primary">
            <Stethoscope className="h-5 w-5" />
          </div>
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-semibold tracking-tight text-foreground">
                {clinic?.name || "Main Clinic"}
              </h2>
              <Badge variant="default" className="text-[11px]">
                Clinician Portal
              </Badge>
            </div>
            <p className="truncate text-xs text-muted-foreground">
              Treating Clinician:{" "}
              <span className="text-foreground font-medium">{doctorUser.email}</span>
            </p>
          </div>
        </div>

        <Button asChild size="sm" className="min-h-[40px] shrink-0">
          <Link href="/doctor/prescriptions/new">
            <PlusCircle className="mr-2 h-4 w-4" />
            New Prescription
          </Link>
        </Button>
      </div>

      {/* Bento Grid: Assigned Patient Directory (8 cols) + Compact Activation & Tenancy (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Primary Clinical Priority: Assigned Patient Directory */}
        <section aria-label="Assigned Patients Directory" className="lg:col-span-8 w-full">
          <DoctorPatientList refreshTrigger={refreshTrigger} className="bento-glow-card" />
        </section>

        {/* Secondary Column: Compact Patient Activation & Clinic Security Context */}
        <aside className="lg:col-span-4 flex flex-col gap-4 w-full">
          <DoctorInviteCard
            onCodeGenerated={handleRosterRefresh}
            className="bento-glow-card"
          />

          <Card className="w-full bento-glow-card">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Clinic Isolation &amp; Access
              </CardTitle>
              <CardDescription className="text-xs">
                Server-enforced care-team authorization
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 pt-1 flex flex-col gap-1.5 text-xs text-muted-foreground">
              <div className="flex items-center justify-between py-1 border-b border-border/60">
                <span>Role</span>
                <span className="font-medium text-foreground flex items-center gap-1">
                  <Stethoscope className="h-3.5 w-3.5 text-primary" />
                  Treating Clinician
                </span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span>Scope</span>
                <span className="font-medium text-foreground">Assigned Care Teams</span>
              </div>
            </CardContent>
          </Card>
        </aside>
      </div>
    </BentoGlowGrid>
  );
}
