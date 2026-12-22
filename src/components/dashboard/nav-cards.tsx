"use client";

import Link from "next/link";
import { Monitor, Smartphone } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export function NavCards() {
  return (
    <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
      <Link
        href="/session"
        className="group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
      >
        <Card className="h-full clinical-glass transition-colors group-hover:border-primary/60 group-hover:bg-elevated/60 bento-glow-card">
          <CardHeader className="p-5">
            <div className="flex items-center justify-between mb-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/15 text-primary border border-primary/25">
                <Monitor className="h-5 w-5" />
              </div>
              <Badge variant="default" className="text-[10px] uppercase tracking-wide">
                AR Display · Laptop
              </Badge>
            </div>
            <CardTitle className="text-base">Start Exercise Session</CardTitle>
            <CardDescription className="text-xs">
              Generate a pairing QR code or use your laptop webcam to track reps live.
            </CardDescription>
          </CardHeader>
        </Card>
      </Link>

      <Link
        href="/connect"
        className="group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
      >
        <Card className="h-full transition-colors group-hover:border-primary/60 group-hover:bg-elevated/60 bento-glow-card">
          <CardHeader className="p-5">
            <div className="flex items-center justify-between mb-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary text-primary border border-border">
                <Smartphone className="h-5 w-5" />
              </div>
              <Badge variant="outline" className="text-[10px] uppercase tracking-wide">
                Motion Sensor · Phone
              </Badge>
            </div>
            <CardTitle className="text-base">Connect Camera</CardTitle>
            <CardDescription className="text-xs">
              Scan your laptop&apos;s QR code from your phone to stream camera tracking.
            </CardDescription>
          </CardHeader>
        </Card>
      </Link>
    </div>
  );
}
