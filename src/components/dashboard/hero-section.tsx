import { Cpu, Glasses, Smartphone } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export function HeroSection() {
  return (
    <Card className="w-full clinical-glass bento-glow-card">
      <CardContent className="flex flex-col gap-2.5 p-4">
        <div className="flex w-fit items-center gap-2 rounded-md border border-primary/25 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary">
          <Glasses className="h-3.5 w-3.5" />
          AR Motion Coaching
        </div>

        <h2 className="text-base font-semibold text-foreground leading-snug">
          Two-device pose tracking without a headset
        </h2>

        <p className="text-xs text-muted-foreground leading-relaxed">
          Use your phone as the camera sensor and your laptop as the AR heads-up display to track form and count repetitions in real time.
        </p>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground pt-1">
          <span className="flex items-center gap-1 rounded-md border border-border bg-muted/50 px-2.5 py-1 text-foreground">
            <Smartphone className="h-3 w-3 text-primary" /> Phone = sensor
          </span>
          <span className="flex items-center gap-1 rounded-md border border-border bg-muted/50 px-2.5 py-1 text-foreground">
            <Cpu className="h-3 w-3 text-primary" /> Laptop = AI + HUD
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
