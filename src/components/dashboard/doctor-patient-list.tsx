"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DoctorPatientSummary } from "@/types/clinic";
import { Loader2, RefreshCw, Search, Users, Activity, Calendar, ClipboardList, ChevronRight } from "lucide-react";

interface DoctorPatientListProps {
  refreshTrigger?: number;
}

export function DoctorPatientList({ refreshTrigger }: DoctorPatientListProps) {
  const [patients, setPatients] = useState<DoctorPatientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const isFetchingRef = useRef(false);

  const loadPatients = useCallback(async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/doctor/patients");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to load patient directory");
      }
      setPatients(data.patients || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load patients");
    } finally {
      setLoading(false);
      isFetchingRef.current = false;
    }
  }, []);

  useEffect(() => {
    loadPatients();
  }, [loadPatients, refreshTrigger]);

  const filteredPatients = patients.filter((p) => {
    const term = search.toLowerCase();
    return (
      p.patientId.toLowerCase().includes(term) ||
      (p.patientEmail && p.patientEmail.toLowerCase().includes(term)) ||
      (p.fullName && p.fullName.toLowerCase().includes(term))
    );
  });

  return (
    <Card className="w-full">
      <CardHeader>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-teal-400">
              <Users className="h-5 w-5" />
              <CardTitle className="text-lg">Assigned Patient Directory</CardTitle>
            </div>
            <CardDescription>
              Patients actively associated with your care team in this clinic.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search patient ID or name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 text-xs h-9"
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={loadPatients}
              disabled={loading}
              title="Refresh roster"
              className="h-9 px-2.5"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        {loading && patients.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2">
            <Loader2 className="h-6 w-6 animate-spin text-teal-400" />
            <p className="text-sm">Loading assigned patient roster...</p>
          </div>
        ) : error ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-6 text-center text-xs text-destructive">
            <p className="font-semibold mb-1">Unable to Load Patient Directory</p>
            <p>{error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={loadPatients}
              className="mt-3 text-xs"
            >
              Retry
            </Button>
          </div>
        ) : patients.length === 0 ? (
          <div className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">
            <Users className="mx-auto h-8 w-8 text-muted-foreground/60 mb-2" />
            <p className="text-sm font-medium text-foreground">No patients assigned yet</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
              Generate an activation code above and provide it to your patient to link them to your care roster.
            </p>
          </div>
        ) : filteredPatients.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            No patients match your search query &quot;{search}&quot;.
          </div>
        ) : (
          <div className="divide-y rounded-md border">
            {filteredPatients.map((patient) => (
              <div
                key={patient.patientId}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between hover:bg-muted/30 transition-colors"
              >
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm text-foreground">
                      {patient.fullName || `Patient #${patient.patientId.slice(0, 8)}`}
                    </span>
                    <Badge
                      variant="outline"
                      className={`text-[10px] uppercase font-semibold ${
                        patient.status === "active"
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                          : "text-muted-foreground"
                      }`}
                    >
                      {patient.status}
                    </Badge>
                  </div>
                  <span className="font-mono text-xs text-muted-foreground">
                    ID: {patient.patientId}
                  </span>
                  {patient.hasActivePrescription && (
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <ClipboardList className="h-3 w-3 text-teal-400" />
                      <span className="text-[11px] text-teal-300 font-medium">
                        {patient.activePrescriptionTitle || "Active Plan Prescribed"}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                  <div className="flex items-center gap-1.5" title="Assigned Date">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>
                      Linked {new Date(patient.assignedAt).toLocaleDateString()}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5" title="Recorded Sessions">
                    <Activity className="h-3.5 w-3.5 text-teal-400" />
                    <span>
                      {patient.totalSessions} session{patient.totalSessions === 1 ? "" : "s"}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-xs h-8 border-teal-500/40 hover:bg-teal-500/10 text-teal-300"
                      asChild
                    >
                      <Link href={`/doctor/patients/${patient.patientId}`}>
                        View Chart
                        <ChevronRight className="ml-1 h-3.5 w-3.5" />
                      </Link>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-xs h-8 text-muted-foreground hover:text-foreground"
                      asChild
                    >
                      <Link href={`/doctor/prescriptions/new?patientId=${patient.patientId}`}>
                        Prescribe
                      </Link>
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
