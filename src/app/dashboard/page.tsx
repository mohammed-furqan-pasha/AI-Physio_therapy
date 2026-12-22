import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserClinicContext } from "@/lib/supabase/clinic-server";
import { AppShell } from "@/components/layout/app-shell";
import { BentoGlowGrid } from "@/components/layout/bento-glow";
import { DoctorDashboard } from "@/components/dashboard/doctor-dashboard";
import { PatientActivationCard } from "@/components/dashboard/patient-activation-card";
import { MyTreatmentPlan } from "@/components/patient/my-treatment-plan";
import { MedicalRecords } from "@/components/patient/medical-records";
import { HeroSection } from "@/components/dashboard/hero-section";
import { HowItWorks } from "@/components/dashboard/how-it-works";
import { NavCards } from "@/components/dashboard/nav-cards";
import { QuickStatsTeaser } from "@/components/dashboard/quick-stats-teaser";
import { Button } from "@/components/ui/button";
import { FileText, UserCircle } from "lucide-react";

export default async function DashboardPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Determine clinic context and role via server authorization
  const clinicContext = await getUserClinicContext(supabase, user.id);

  // 1. Doctor View: Clinician portal with patient directory and code issuance
  if (clinicContext.role === "doctor") {
    return (
      <AppShell
        role="doctor"
        userEmail={user.email}
        clinicName={clinicContext.clinic?.name}
        pageTitle="Clinical Portal"
      >
        <DoctorDashboard clinic={clinicContext.clinic} doctorUser={user} />
      </AppShell>
    );
  }

  // 2. Unactivated Patient View: Requires clinic activation code
  if (!clinicContext.isActivated) {
    return (
      <PatientActivationCard
        userEmail={user.email}
        migrationPending={clinicContext.migrationPending}
      />
    );
  }

  // 3. Activated Patient View: Midnight Clinical Bento layout
  // Prioritizes: 1) Prescribed Treatment Plan, 2) Session & Camera Actions, 3) Medical Records, 4) Stats & Guidance
  return (
    <AppShell
      role="patient"
      userEmail={user.email}
      clinicName={clinicContext.clinic?.name}
      pageTitle="Rehabilitation Dashboard"
    >
      <BentoGlowGrid className="flex flex-col gap-6">
        {/* 1. Primary Clinical Priority: Prescribed Treatment Plan */}
        <section aria-label="Prescribed Treatment Plan" className="w-full">
          <MyTreatmentPlan />
        </section>

        {/* 2. Bento Action & Progress Row */}
        <section
          aria-label="Session Actions and Progress"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
        >
          <div className="lg:col-span-8 flex flex-col gap-6">
            <NavCards />
            <MedicalRecords />
          </div>

          <div className="lg:col-span-4 flex flex-col gap-4">
            <QuickStatsTeaser />
            <HeroSection />
            <HowItWorks />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild className="flex-1 min-h-[44px] rounded-xl bento-glow-card">
                <Link href="/report">
                  <FileText className="mr-2 h-4 w-4" />
                  Upload Report
                </Link>
              </Button>
              <Button variant="outline" size="sm" asChild className="flex-1 min-h-[44px] rounded-xl bento-glow-card">
                <Link href="/profile">
                  <UserCircle className="mr-2 h-4 w-4" />
                  My Profile
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </BentoGlowGrid>
    </AppShell>
  );
}
