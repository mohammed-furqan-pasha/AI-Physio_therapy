"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { usePeerHost } from "@/lib/peer/use-peer-host";
import { useLocalCamera } from "@/lib/peer/use-local-camera";
import { QrDisplay } from "@/components/session/qr-display";
import { VideoCanvas } from "@/components/session/video-canvas";
import { RepCounterHud } from "@/components/session/rep-counter-hud";
import { FinishSessionButton } from "@/components/session/finish-session-button";
import { ExerciseSelector } from "@/components/session/exercise-selector";
import { useSessionStore } from "@/store/session-store";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, ShieldAlert, Webcam } from "lucide-react";

export default function SessionPage() {
  // useSearchParams requires a Suspense boundary in the App Router.
  return (
    <Suspense fallback={null}>
      <SessionPageInner />
    </Suspense>
  );
}

function SessionPageInner() {
  const searchParams = useSearchParams();
  const preselectedExerciseId = searchParams.get("exercise");
  const [unauthorizedDirectUrl, setUnauthorizedDirectUrl] = useState<string | null>(null);

  const { peerId, status, remoteStream, error } = usePeerHost();
  const { localStream, error: localCameraError, starting: startingLocalCamera, start: startLocalCamera, stop: stopLocalCamera } = useLocalCamera();

  const isSessionActive = useSessionStore((s) => s.isSessionActive);
  const startSession = useSessionStore((s) => s.startSession);
  const resetSession = useSessionStore((s) => s.resetSession);
  const loadExercises = useSessionStore((s) => s.loadExercises);
  const setExercise = useSessionStore((s) => s.setExercise);
  const exercises = useSessionStore((s) => s.exercises);
  const exercisesLoading = useSessionStore((s) => s.exercisesLoading);
  const hasPlan = useSessionStore((s) => s.hasPlan);
  const exercise = useSessionStore((s) => s.exercise);

  useEffect(() => {
    // Kick off prescribed exercise loading
    loadExercises();
    return () => {
      resetSession();
      stopLocalCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Direct URL authorization protection
    if (!preselectedExerciseId || exercisesLoading) return;

    const isAssigned = exercises.some((e) => e.id === preselectedExerciseId);
    if (isAssigned) {
      setExercise(preselectedExerciseId);
      setUnauthorizedDirectUrl(null);
    } else {
      setUnauthorizedDirectUrl(preselectedExerciseId);
    }
  }, [preselectedExerciseId, exercises, exercisesLoading, setExercise]);

  const activeStream = localStream ?? remoteStream;
  const isPeerConnected = status === "connected" && !!remoteStream;
  const isConnected = !!activeStream;

  return (
    <main className="flex min-h-screen w-full flex-col items-center gap-6 p-6 py-8">
      <div className="flex w-full max-w-3xl items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="min-h-[40px]">
          <Link href="/dashboard">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Dashboard
          </Link>
        </Button>
        <div className="flex items-center gap-2">
          {error && <p className="text-sm text-destructive">{error}</p>}
          <ThemeToggle compact />
        </div>
      </div>

      {/* Direct URL authorization warning banner */}
      {unauthorizedDirectUrl && (
        <div className="w-full max-w-3xl rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-destructive flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
          <div className="flex flex-col gap-1 text-xs">
            <span className="font-semibold text-sm">Unauthorized Exercise Access</span>
            <p>
              The exercise &quot;{unauthorizedDirectUrl}&quot; requested via URL parameter is not prescribed in your active clinical treatment plan.
              You may only execute exercises authorized by your treating clinician.
            </p>
          </div>
        </div>
      )}

      {!isConnected ? (
        <div className="flex flex-col items-center gap-6">
          <QrDisplay peerId={peerId} />
          <p className="text-sm text-muted-foreground">
            {status === "waiting_for_peer" && "Waiting for your phone to connect..."}
            {status === "connecting" && "Connecting..."}
          </p>

          <div className="flex flex-col items-center gap-2">
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px w-10 bg-border" />
              or
              <span className="h-px w-10 bg-border" />
            </div>
            <Button
              variant="outline"
              onClick={startLocalCamera}
              disabled={startingLocalCamera}
            >
              <Webcam className="mr-2 h-4 w-4" />
              {startingLocalCamera ? "Starting camera..." : "Use this laptop's camera instead (solo mode)"}
            </Button>
            <p className="max-w-xs text-center text-xs text-muted-foreground">
              Skips the phone entirely — good for a quick demo or if you&apos;re alone.
              Position your laptop so your full body is visible.
            </p>
            {localCameraError && <p className="text-xs text-destructive">{localCameraError}</p>}
          </div>
        </div>
      ) : (
        <div className="flex w-full max-w-6xl flex-1 gap-6 portrait:flex-col landscape:flex-row landscape:items-start">
          <div className="flex flex-col items-center gap-4 landscape:w-72 landscape:shrink-0 landscape:items-stretch">
            {!isSessionActive && (
              <div className="flex flex-col items-center gap-4 landscape:items-stretch">
                <ExerciseSelector />
                {exercises.length > 0 ? (
                  <Button size="lg" onClick={startSession}>
                    Start Tracking
                  </Button>
                ) : (
                  <Button size="lg" variant="secondary" disabled>
                    Prescription Required
                  </Button>
                )}
              </div>
            )}
            <RepCounterHud />
            {exercise?.tutorialMediaUrl && (
              <div className="w-full overflow-hidden rounded-xl border border-border bg-card shadow-sm">
                <div className="flex items-center justify-between border-b border-border/60 bg-muted/40 px-3 py-2">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Form Reference
                  </span>
                  <span className="truncate text-xs font-medium text-foreground max-w-[160px]">
                    {exercise.name}
                  </span>
                </div>
                <div className="flex items-center justify-center bg-black/40 p-2">
                  {exercise.tutorialMediaType === "video" ? (
                    <video
                      src={exercise.tutorialMediaUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="max-h-56 w-full rounded-lg object-contain"
                      preload="metadata"
                    />
                  ) : (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={exercise.tutorialMediaUrl}
                      alt={`${exercise.name} form guide`}
                      className="max-h-56 w-full rounded-lg object-contain"
                      loading="lazy"
                      decoding="async"
                    />
                  )}
                </div>
              </div>
            )}
            {isSessionActive && <FinishSessionButton />}
          </div>

          <div className="flex flex-1 items-start justify-center">
            <VideoCanvas stream={activeStream} />
          </div>
        </div>
      )}
    </main>
  );
}
