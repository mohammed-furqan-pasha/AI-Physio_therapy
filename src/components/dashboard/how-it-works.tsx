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
    <Card className="w-full">
      <CardHeader className="p-5 pb-3">
        <CardTitle className="text-sm font-semibold text-foreground">
          How a two-device session works
        </CardTitle>
      </CardHeader>
      <CardContent className="p-5 pt-0 flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {STEPS.map((step, i) => (
            <div key={step.title} className="flex items-start gap-3 rounded-lg border border-border/60 bg-muted/30 p-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <step.icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-muted-foreground">Step {i + 1}</p>
                <p className="text-xs font-semibold text-foreground">{step.title}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">{step.description}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Solo mode is also available on `/session` using your laptop&apos;s own webcam.
        </p>
      </CardContent>
    </Card>
  );
}
