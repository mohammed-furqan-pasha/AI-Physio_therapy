"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { GuardianInfo } from "@/types/gamification";
import { toast } from "sonner";
import { HeartHandshake, Mail, Pencil, Phone, UserCheck } from "lucide-react";
import { cn } from "@/lib/utils";

interface GuardianCareCardProps {
  info: GuardianInfo;
  onSaved: (info: GuardianInfo) => void;
}

/** Optional caregiver contact — relevant for minors and elderly patients doing physio unsupervised. */
export function GuardianCareCard({ info, onSaved }: GuardianCareCardProps) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(info);

  const recommendGuardian = info.age !== null && info.age !== undefined && (info.age < 16 || info.age >= 65);
  const hasGuardian = !!(info.guardianName || info.guardianPhone);

  async function handleSave() {
    setSaving(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }

    const { error } = await supabase
      .from("profiles")
      .update({
        age: form.age,
        guardian_name: form.guardianName,
        guardian_relation: form.guardianRelation,
        guardian_phone: form.guardianPhone,
        guardian_email: form.guardianEmail,
      })
      .eq("user_id", user.id);

    setSaving(false);
    if (error) { toast.error("Failed to save"); return; }

    toast.success("Saved");
    onSaved(form);
    setOpen(false);
  }

  return (
    <Card
      className={cn(
        "bento-glow-card h-full flex flex-col justify-between",
        recommendGuardian && !hasGuardian && "border-amber-500/40"
      )}
    >
      <CardHeader className="flex flex-row items-start justify-between gap-3 pb-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <HeartHandshake className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <CardTitle className="text-base">Guardian / Caregiver</CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Optional contact who can be reached if help is needed during a session.
            </CardDescription>
          </div>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline" className="h-8 text-xs shrink-0">
              <Pencil className="mr-1.5 h-3.5 w-3.5" />
              Edit
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Guardian details</DialogTitle>
            </DialogHeader>
            <div className="flex flex-col gap-3">
              <div>
                <label className="text-xs text-muted-foreground">Your age</label>
                <Input type="number" min={1} max={120} value={form.age ?? ""} onChange={(e) => setForm({ ...form, age: e.target.value ? Number(e.target.value) : null })} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Guardian name</label>
                <Input value={form.guardianName ?? ""} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Relation</label>
                <Input placeholder="Parent, spouse, caregiver..." value={form.guardianRelation ?? ""} onChange={(e) => setForm({ ...form, guardianRelation: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Phone</label>
                <Input type="tel" value={form.guardianPhone ?? ""} onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Email</label>
                <Input type="email" value={form.guardianEmail ?? ""} onChange={(e) => setForm({ ...form, guardianEmail: e.target.value })} />
              </div>
              <Button onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
            </div>
          </DialogContent>
        </Dialog>
      </CardHeader>

      <CardContent className="pt-0">
        {hasGuardian ? (
          <div className="flex flex-col gap-2 rounded-xl border border-border/60 bg-muted/35 p-3 text-xs">
            <div className="flex items-center gap-2 font-medium text-foreground">
              <UserCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">
                {info.guardianName || "Unnamed caregiver"}
                {info.guardianRelation ? ` (${info.guardianRelation})` : ""}
              </span>
            </div>
            {info.guardianPhone && (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Phone className="h-3.5 w-3.5 shrink-0" />
                <span>{info.guardianPhone}</span>
              </div>
            )}
            {info.guardianEmail && (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Mail className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{info.guardianEmail}</span>
              </div>
            )}
          </div>
        ) : recommendGuardian ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
            Based on age, adding a guardian contact is recommended.
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border/70 bg-muted/20 p-3 text-xs text-muted-foreground">
            No caregiver added yet. Use <span className="font-medium text-foreground">Edit</span> to add an optional emergency contact.
          </div>
        )}
      </CardContent>
    </Card>
  );
}
