import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Laptop, QrCode, ScanLine, Activity } from "lucide-react";

const STEPS = [
  {
    icon: Laptop,
    title: "Open on laptop",
    description: 'Click "Start Exercise Session" to show a pairing QR code.',
  },
  {
    icon: ScanLine,
    title: "Open on phone",
    description: 'Open "Connect Camera" and scan your laptop\'s QR code.',
  },
  {
    icon: QrCode,
    title: "Devices link up",
    description: "Video streams directly over a local peer connection.",
  },
  {
    icon: Activity,
    title: "Track your reps",
    description: "Live pose skeleton overlays and counts reps on your laptop.",
  },
];

export function HowItWorks() {
  return (
    <Card className="w-full bento-glow-card">
      <CardHeader className="p-4 pb-3">
        <CardTitle className="text-sm font-semibold text-foreground">
          How a two-device session works
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0 flex flex-col gap-3">
        <ol className="relative flex flex-col gap-3">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-[13px] top-3 bottom-3 w-px bg-border/80"
          />
          {STEPS.map((step, i) => {
            const stepNum = String(i + 1).padStart(2, "0");
            return (
              <li key={step.title} className="relative flex items-start gap-3 pl-0.5">
                <span className="relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-card text-[10px] font-semibold tabular-nums text-primary shadow-xs">
                  {stepNum}
                </span>
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-semibold text-foreground leading-tight">
                      {step.title}
                    </p>
                    <step.icon className="h-3.5 w-3.5 shrink-0 text-primary/80" aria-hidden="true" />
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed mt-0.5">
                    {step.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="border-t border-border/60 pt-2.5">
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Solo mode is also available on <span className="font-medium text-foreground">/session</span> using your laptop&apos;s own webcam.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
