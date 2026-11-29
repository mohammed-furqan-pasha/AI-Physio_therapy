# AI Physiotherapy Web Application — Comprehensive Architecture & Technical Context

> **Target Audience:** ChatGPT Plus / Advanced LLMs & Senior Full-Stack / Computer Vision Engineers.  
> **Purpose:** Provide complete, authoritative, and exhaustive architectural and technical context for the entire `ai-physio-app` codebase.

---

## 1. Executive Summary & Core Philosophy

**AI Physiotherapy** is a web-based, privacy-first rehabilitation and exercise tracking platform. It turns a standard laptop into an augmented-reality (AR) heads-up display and uses a smartphone (or the laptop's own webcam) as a motion-tracking sensor.

### Core Architectural Pillars
1. **Edge Computer Vision on the Client:** MediaPipe Pose Landmarker runs entirely in the browser using the WebGL/WebGPU delegate. Video streams never touch a server or cloud service.
2. **Peer-to-Peer Zero-Server Video Streaming:** Video transmission between smartphone and laptop is established over WebRTC via **PeerJS**. No video frames are routed through or stored on application servers.
3. **Dual Operation Topologies:** The app supports both a **Two-Device Setup** (laptop as AR display, phone as camera sensor) and **Solo Mode** (laptop webcam alone), sharing the exact same tracking, filtering, and counting pipeline.
4. **Server-Authoritative Gamification:** To prevent client tampering, streaks, XP, level progression, and historical aggregations are calculated strictly on the server in Next.js Route Handlers (`POST /api/sessions`). The client only submits raw telemetry (reps, duration, angles, pain score).
5. **Zero-Persistence Session Logging:** No database writes occur during live exercise. Only a single summary row is committed to Supabase when the user explicitly finishes a session.
6. **Multimodal Clinical Report Ingestion:** Medical reports (PDF/images) are sent inline as base64 to **Google Gemini** (`gemini-3.6-flash`), parsed into a structured clinical schema without being saved to cloud storage, and matched to available exercises.

---

## 2. Complete Technology Stack

| Layer | Technology | Key Details & Packages |
|---|---|---|
| **Framework** | Next.js 14 (App Router) | React 18, Server Components, Route Handlers, Edge/Node Middleware |
| **Language** | TypeScript 5 | Strict typing across domain models, geometric types, and API contracts |
| **Styling & UI** | Tailwind CSS + Radix UI | Tailwind v3.4, `@radix-ui/react-*`, Lucide React icons, Sonner toasts |
| **State Management** | Zustand v5 | Lightweight client state store for active exercise sessions |
| **Computer Vision** | Google MediaPipe | `@mediapipe/tasks-vision` (0.10.17), BlazePose 33-point topology, GPU delegate |
| **Signal Processing** | 1€ (One Euro) Filter | Casiez et al. adaptive low-pass filter for landmark de-jittering |
| **Peer-to-Peer** | PeerJS (WebRTC) | `peerjs` v1.5.4, direct local WebRTC MediaStream transport |
| **QR Code Pairing** | ZXing + QRCode.react | `@zxing/browser` for camera scanning, `qrcode.react` for laptop display |
| **AI / Multimodal** | Google Gemini API | `@google/genai` (v0.14.0) with model `gemini-3.6-flash` |
| **Backend & Database** | Supabase | PostgreSQL, Row Level Security (RLS), Supabase Auth via `@supabase/ssr` |
| **Data Visualization** | Recharts | Weekly activity bar charts, custom SVG 365-day activity heatmaps |
| **Testing** | Jest + ts-jest | Unit & QA tests for FSM rep-counter, streaks, and XP calculations |

---

## 3. High-Level System Architecture Diagram

```mermaid
flowchart TD
    subgraph ClientDevices["Client Devices (Browser)"]
        subgraph Phone["Phone (Sensor Mode - /connect)"]
            PhoneCam["Rear Camera (getUserMedia)"] --> PhonePeer["PeerJS Client (usePeerClient)"]
            PhoneScanner["ZXing QR Scanner"] -. Scans Laptop QR .-> PhonePeer
        end

        subgraph Laptop["Laptop (AR Display - /session)"]
            QRHost["QR Display (Host Peer ID)"]
            LaptopPeer["PeerJS Host (usePeerHost)"]
            LaptopCam["Solo Webcam (useLocalCamera)"]
            
            StreamMultiplex{"Stream Selector\n(localStream ?? remoteStream)"}
            PhonePeer == WebRTC MediaStream ==> LaptopPeer
            LaptopPeer --> StreamMultiplex
            LaptopCam --> StreamMultiplex

            subgraph CVPipeline["Computer Vision & Tracking Pipeline"]
                StreamMultiplex --> VideoEl["<video> (HTMLVideoElement)"]
                VideoEl --> MP["MediaPipe Pose Landmarker\n(BlazePose 33, GPU Delegate)"]
                MP --> RawLandmarks["Raw 3D Landmarks (x,y,z)"]
                RawLandmarks --> OneEuro["One Euro Filter (LandmarkOneEuroFilter)"]
                OneEuro --> SmoothedLandmarks["Smoothed Landmarks"]
                SmoothedLandmarks --> Geometry["3D Joint Angle Calculation\n(calculateJointAngle)"]
                SmoothedLandmarks --> SkelDraw["Skeleton Overlay (<canvas>)"]
                Geometry --> FSM["Rep Counter FSM\n(RepCounterFSM)"]
                FSM --> SessionStore["Zustand Session Store\n(reps, state, angle, warnings)"]
            end

            SessionStore --> LiveHUD["RepCounter HUD & Tutorial Media"]
        end
    end

    subgraph Server["Next.js 14 App Router Server"]
        RouteSessions["POST /api/sessions\n(Server-Authoritative Evaluation)"]
        RouteReport["POST /api/parse-report\n(Gemini Ingestion & Fuzzy Match)"]
        RouteCalendar["GET /api/calendar\n(365-Day Activity Rollup)"]
        Middleware["Supabase Auth Middleware\n(Session Refresh & Route Guard)"]
    end

    subgraph BackendServices["Cloud & Backend Infrastructure"]
        GeminiAPI["Google Gemini API\n(gemini-3.6-flash)"]
        SupabaseDB[("Supabase PostgreSQL\n- profiles\n- sessions\n- exercises")]
        PeerBroker["PeerJS Cloud Broker / Local Server"]
    end

    LaptopPeer -. Signalling .-> PeerBroker
    PhonePeer -. Signalling .-> PeerBroker
    LiveHUD -- "Finish Session (telemetry payload)" --> RouteSessions
    RouteSessions --> SupabaseDB
    RouteReport --> GeminiAPI
    RouteReport --> SupabaseDB
    RouteCalendar --> SupabaseDB
```

---

## 4. Hardware & Connection Topologies

The application supports two distinct operational modes via interchangeable `MediaStream` sources.

### Mode A: Two-Device Setup (Laptop as AR Display, Phone as Motion Sensor)
In this mode, the laptop acts as the "AR display" and compute engine, while the phone acts as a remote wall-mounted camera sensor.

1. **Host Setup (Laptop - `/session`):**
   - Implemented in `src/lib/peer/use-peer-host.ts`.
   - Instantiates a `Peer` object (either using `NEXT_PUBLIC_PEERJS_HOST` / `PORT` / `PATH` or defaulting to PeerJS's public broker).
   - Once initialized, it acquires a `peerId` and transitions status to `waiting_for_peer`.
   - Renders a QR code via `src/components/session/qr-display.tsx` encoding the JSON payload:
     ```json
     { "type": "physio-peer-id", "peerId": "<host-peer-id>" }
     ```
   - Listens passively on `peer.on("call", (call) => ...)` and answers incoming calls **with no outgoing stream** (`call.answer()`) because the laptop only receives video.

2. **Client Pairing (Phone - `/connect`):**
   - Implemented in `src/lib/peer/use-peer-client.ts` and `src/components/camera/qr-scanner.tsx`.
   - Phone opens `/connect` and initializes `@zxing/browser` (`BrowserQRCodeReader`) to scan the QR code from the laptop screen.
   - When the QR payload is decoded, the camera scanner stops its video tracks and waits `600ms` for mobile hardware release.
   - Acquires the phone's environment (rear) camera:
     ```typescript
     navigator.mediaDevices.getUserMedia({
       video: {
         facingMode: "environment",
         width: { ideal: 640, max: 1280 },
         height: { ideal: 480, max: 720 },
         frameRate: { ideal: 30, max: 30 }
       },
       audio: false
     });
     ```
   - Dials the host: `peer.call(hostPeerId, stream)`.
   - Live stream starts flowing directly over WebRTC to the laptop.

3. **Dynamic Device Orientation & Aspect Ratio Adaptation:**
   - In `src/components/camera/camera-stream.tsx`, the phone listens to `loadedmetadata`, `resize`, and `orientationchange` events on the video track.
   - It computes the intrinsic ratio `videoWidth / videoHeight` and adjusts its preview between portrait (e.g., 9:16) and landscape (e.g., 16:9), allowing users to rotate their phone for wider captures.

### Mode B: Solo Mode (Laptop Webcam Alone)
- Implemented in `src/lib/peer/use-local-camera.ts`.
- Bypasses PeerJS and WebRTC entirely for single-user scenarios.
- Requests the laptop's own webcam:
  ```typescript
  navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false
  });
  ```
- Exposes `{ localStream, starting, start, stop, error }`.

### Stream Unification
In `src/app/session/page.tsx`:
```typescript
const activeStream = localStream ?? remoteStream;
```
Whether sourced from WebRTC or the local webcam, `activeStream` is passed to `<VideoCanvas stream={activeStream} />`. The computer vision pipeline, angle measurement, FSM, and UI remain 100% identical.

---

## 5. Computer Vision & Skeleton Rendering Pipeline

All pose estimation executes locally in the user's browser using `@mediapipe/tasks-vision`.

### 1. MediaPipe Initialization & Inference Loop
- **File:** `src/lib/mediapipe/pose-landmarker.ts`
- Uses MediaPipe Pose Landmarker with BlazePose 33-point topology (`pose_landmarker_lite.task`, float16) running on the `GPU` delegate.
- Loaded as a singleton promise (`getPoseLandmarker()`) using WASM files hosted via jsDelivr CDN.
- Configured with `runningMode: "VIDEO"` and confidence thresholds:
  - `minPoseDetectionConfidence: 0.5`
  - `minPosePresenceConfidence: 0.5`
  - `minTrackingConfidence: 0.5`
- Frame loop in `src/components/session/video-canvas.tsx`:
  - Utilizes `requestVideoFrameCallback` when supported by the browser, falling back to `requestAnimationFrame`.
  - Passes monotonic timestamps (`performance.now()`) to `landmarker.detectForVideo(video, timestampMs)`.

### 2. Jitter Reduction: One Euro Filter
Raw landmark coordinates from webcams exhibit micro-jitter that causes false rep triggers and flickering skeletons. To solve this, coordinates pass through an adaptive low-pass filter before any math is calculated.
- **File:** `src/lib/filters/one-euro-filter.ts`
- Implements the **One Euro Filter** (Casiez, Roussel, Vogel 2012):
  - At low speeds/rest: Decreases the cutoff frequency, aggressively filtering high-frequency jitter.
  - At high speeds: Dynamically increases cutoff frequency proportionally to derivative velocity ($dx/dt$), eliminating lag.
  - Mathematical formulation:
    $$\alpha = \frac{1}{1 + \frac{\tau}{dt}} \quad \text{where} \quad \tau = \frac{1}{2\pi f_c}$$
    $$f_c = f_{c,\min} + \beta \cdot |\hat{\dot{x}}|$$
  - Defaults: `minCutoff = 1.0`, `beta = 0.02`, `dCutoff = 1.0`.
  - `LandmarkOneEuroFilter` manages three independent filter channels $(x, y, z)$ per landmark. Filter instances are kept in a `Map<number, LandmarkOneEuroFilter>` keyed by landmark index and persist across animation frames.

### 3. 3D Joint Trigonometry
- **File:** `src/lib/geometry/angles.ts`
- Evaluates the spatial angle at joint vertex $b$ between bones $\vec{ba}$ and $\vec{bc}$ using 3D coordinates $(x, y, z)$:
  $$\vec{ba} = a - b, \quad \vec{bc} = c - b$$
  $$\cos \theta = \frac{\vec{ba} \cdot \vec{bc}}{\|\vec{ba}\| \|\vec{bc}\|}$$
- Clamped strictly between $[-1, 1]$ before applying $\arccos$ to prevent floating-point drift NaN errors:
  $$\theta^\circ = \arccos(\text{clamp}(\cos \theta, -1, 1)) \times \frac{180}{\pi}$$

### 4. Skeleton Canvas Rendering
- **File:** `src/lib/mediapipe/draw-skeleton.ts`
- Renders directly on top of the `<video>` element on an overlay `<canvas>` synchronized to `video.videoWidth` and `video.videoHeight`.
- Landmarks are in normalized $[0, 1]$ coordinates and mapped to canvas pixels: $(x \cdot W, y \cdot H)$.
- Confidence gating: Any landmark with `visibility < 0.3` is omitted.
- Visual hierarchy:
  - Bones / Connections: `rgba(56, 189, 248, 0.9)` (Sky-400), line width 3px.
  - Standard Joints: `rgba(34, 197, 94, 0.9)` (Green-500), radius 5px.
  - Highlighted Active Joint Triplet ($a, b, c$): `rgba(251, 191, 36, 0.95)` (Amber-400), radius 8px.

---

## 6. Repetition Counting Finite State Machine (FSM)

Repetition counting is managed by an algorithmic finite state machine tuned to balance inclusivity (allowing partial reps for recovering patients) against noise rejection (preventing frame flutter from counting as multiple reps).

- **File:** `src/lib/fsm/rep-counter.ts`
- **Domain Types:** `src/types/exercise.ts`

### FSM State Lifecycle
```
[ready] ──(progress > 0.25)──> [moving] ──(progress >= 0.55 for 100ms)──> [peak_hold]
   ▲                               │                                            │
   │                               └──(progress < 0.25: dip/reset)              │
   │                                                                            ▼
[ready] <──(progress <= 0.25 for 120ms && refractory >= 400ms)── [returning] <──(progress < 0.55)
```

1. **`ready`**: User is in the starting/resting position. Progress is below the ready band ($25\%$).
2. **`moving`**: User has begun the movement (progress exceeds $25\%$).
   - If progress reaches the peak trigger threshold ($\ge 55\%$), a candidate timestamp `peakCandidateSince` is marked.
   - If user maintains peak zone for `PEAK_DEBOUNCE_MS = 100ms`, state advances to `peak_hold`.
   - If angle dips back below $25\%$ without hitting peak debounce, the state resets to `ready` without counting a rep.
3. **`peak_hold`**: User is holding or reaching peak contraction. Peak extrema are tracked. Once progress drops below $55\%$, state transitions to `returning`.
4. **`returning`**: User is returning back to the resting position.
   - Once progress drops below $25\%$, candidate timestamp `readyCandidateSince` is marked.
   - If angle stays in ready zone for `READY_DEBOUNCE_MS = 120ms`, the return is confirmed.
   - **Refractory Lockout:** `REFRACTORY_MS = 400ms`. Rep counter increments (`reps += 1`) if and only if $\ge 400\text{ms}$ has elapsed since the previous rep. State resets to `ready`.

### Progress Normalization Formula
Angle is mapped linearly to a $[0, 1]$ interval regardless of whether the exercise flexes (angle decreases) or extends (angle increases):
$$\text{progress}(\theta) = \text{clamp}\left(\frac{\theta - \text{minAngle}}{\text{maxAngle} - \text{minAngle}}, 0, 1\right)$$

### Live Form Checking
Each configuration defines an array of `formRules: FormRule[]`. On each frame:
- The secondary joint angle is computed.
- If $\theta < \text{rule.min}$ or $\theta > \text{rule.max}$, `rule.message` is added to active warnings.
- Active warnings are displayed in real-time in the HUD and aggregated into a `Set<string>` in `session-store.ts` for end-of-session reporting.

---

## 7. Exercise Data Architecture, Catalog Retrieval & Media Rendering

*(Note: In accordance with project instructions, specific exercise entries, routines, and anatomical presets are omitted; this section details the data model, fetching mechanisms, state stores, and media rendering engine).*

### 1. Exercise Configuration Schema (`ExerciseConfig`)
Defined in `src/types/exercise.ts`:
```typescript
export interface ExerciseConfig {
  id: string;                      // Unique slug
  name: string;                    // Human-readable title
  description: string;             // Guidance instructions
  bodyPart: string;                // Target anatomical region
  laterality: "left" | "right" | "bilateral";
  primaryJoint: JointTriplet;      // { a: LandmarkIndex, b: Vertex, c: LandmarkIndex }
  angleThresholds: {
    minAngle: number;              // Rest/ready angle in degrees
    maxAngle: number;              // Peak contraction angle in degrees
    tolerance: number;             // Slack angle
    peakHoldMs: number;            // Required hold duration
  };
  formRules: FormRule[];           // Secondary joint bounds & violation warning messages
  tutorialMediaUrl?: string;       // Hosted URL to demonstration GIF/image/video
  tutorialMediaType?: "image" | "gif" | "video";
}
```

### 2. Catalog Retrieval & Fallback Hierarchy
Exercises are retrieved dynamically from Supabase to allow remote updates without redeployment:
- **Client Fetcher:** `src/lib/supabase/exercises.ts` -> `fetchExercises()`
- **Server Fetcher:** `src/lib/supabase/exercises-server.ts` -> `fetchExercisesServer()`
- **Query:**
  ```sql
  select id, name, config, is_active, tutorial_media_url, tutorial_media_type
  from public.exercises
  where is_active = true;
  ```
- **Fallback Mechanism:** If Supabase is unreachable, unconfigured, or returns zero rows, the fetchers cleanly catch the error and return `FALLBACK_EXERCISES` from `src/config/exercises.ts`.
- **Client In-Memory Caching:** `cachedExercises` memoizes the catalog in module scope on the client to avoid redundant network round-trips.

### 3. Zustand Session State Management
- **File:** `src/store/session-store.ts`
- Manages:
  - `exercises`: Current catalog array.
  - `exercise`: Currently selected `ExerciseConfig`.
  - `reps`: Valid rep count.
  - `fsmState`: Active FSM state (`"ready" | "moving" | "peak_hold" | "returning"`).
  - `currentAngle`: Real-time angle in degrees.
  - `maxAngleThisSession`: Peak contraction angle achieved across the entire session.
  - `formWarnings`: Warnings active in the current frame.
  - `formWarningsEncountered`: `Set<string>` collecting every unique warning triggered during the session.
  - `repTimestamps`: Millisecond timestamp array for every counted repetition (used for pace and set analysis).
  - `sessionStartedAt`: Timestamp when user clicked "Start Tracking".
  - `isSessionActive`: Boolean gating HUD tracking and DB persistence.

### 4. How Tutorial GIFs and Videos Are Rendered
In `src/app/session/page.tsx` (lines 119–128), when an exercise is selected, the application dynamically displays the tutorial media:
```tsx
{exercise?.tutorialMediaUrl && (
  <div className="w-full overflow-hidden rounded-xl border">
    {exercise.tutorialMediaType === "video" ? (
      <video
        src={exercise.tutorialMediaUrl}
        autoPlay
        loop
        muted
        playsInline
        className="w-full"
        preload="metadata"
      />
    ) : (
      <img
        src={exercise.tutorialMediaUrl}
        alt={`${exercise.name} tutorial`}
        className="w-full"
        loading="lazy"
        decoding="async"
      />
    )}
  </div>
)}
```
- For `"gif"` or `"image"`, an optimized HTML `<img>` tag is rendered with lazy loading and asynchronous decoding.
- For `"video"`, an HTML5 `<video>` tag is rendered with autoplay, infinite looping, muted audio, and inline playback attributes.

---

## 8. Gamification, Streak Calculation & Session Analytics

Gamification incentivizes patient compliance through deterministic, server-enforced rules.

### 1. Daily Streak Calculation Algorithm
- **File:** `src/lib/gamification/streak.ts`
- **Function:** `evaluateStreak(lastSessionDate, currentStreak, longestStreak, todayISODate)`
- Evaluates the difference in days using UTC timestamps at midnight to prevent timezone skew:
  ```typescript
  function daysBetween(earlier: string, later: string): number {
    const a = new Date(`${earlier}T00:00:00Z`).getTime();
    const b = new Date(`${later}T00:00:00Z`).getTime();
    return Math.round((b - a) / 86_400_000);
  }
  ```
- **Evaluation Rules:**
  1. **First Ever Session (`lastSessionDate === null`):**
     - `newStreak = 1`
     - `isNewStreakDay = true`
  2. **Same Day Repeat (`diff <= 0`):**
     - User did multiple workouts on the same calendar day.
     - `newStreak = currentStreak` (streak remains unchanged; no double-counting).
     - `isNewStreakDay = false`
  3. **Consecutive Day (`diff === 1`):**
     - Workout was completed yesterday.
     - `newStreak = currentStreak + 1`
     - `isNewStreakDay = true`
  4. **Broken Streak (`diff >= 2`):**
     - User missed one or more days.
     - `newStreak = 1` (streak resets to 1).
     - `isNewStreakDay = true`
  5. **Longest Streak Tracking:**
     $$\text{newLongestStreak} = \max(\text{longestStreak}, \text{newStreak})$$

### 2. Experience Points (XP) & Level Progression
- **Files:** `src/config/gamification.ts`, `src/lib/gamification/xp.ts`
- **Constants:**
  - `XP_PER_REP = 10`
  - `STREAK_BONUS_XP = 20`
  - `LEVEL_XP_THRESHOLDS = [0, 100, 250, 500, 900, 1400, 2000, 2700, 3500, 4400, 5400]`
- **Session XP Formula:**
  $$\text{xpEarned} = (\text{totalReps} \times 10) + (\text{newStreak} > 1 \text{ ? } 20 : 0)$$
- **Level Calculation:**
  Evaluated against threshold brackets. Level progress fraction:
  $$\text{progress} = \frac{\text{xpTotal} - \text{threshold}_{\text{level}}}{\text{threshold}_{\text{level}+1} - \text{threshold}_{\text{level}}}$$

### 3. Biomechanical Pace & Automatic Set Detection
- **File:** `src/lib/gamification/pace.ts` -> `analyzePace(repTimestamps, durationSeconds)`
- Derives pace and set structure without requiring the user to tap "next set" buttons:
  - $\text{repsPerMinute} = \frac{\text{reps}}{\max(\text{durationSeconds} / 60, 1/60)}$
  - **Pace Categories:**
    - $\text{repsPerMinute} < 8 \implies \text{"slow"}$
    - $\text{repsPerMinute} > 18 \implies \text{"fast"}$
    - Otherwise $\implies \text{"moderate"}$
  - **Automatic Set Grouping:** A rest pause between consecutive reps where $\Delta t \ge \text{SET\_BREAK\_MS}$ ($15,000\text{ms}$) automatically increments the `setCount`.

### 4. Subjective Pain & Exertion Rating (RPE)
- **Files:** `src/components/session/pain-rating-dialog.tsx`, `src/components/session/finish-session-button.tsx`
- Before saving a session, the user is presented with a required $0–10$ slider dialog.
- Color scale: $0–3$ green (mild/none), $4–6$ amber (moderate), $7–10$ red (severe).
- Stored as `pain_level` on the session row and categorized into buckets for profile analytics.

### 5. Server-Authoritative Anti-Cheat Enforcement
- **File:** `src/app/api/sessions/route.ts`
- The client POSTs a summary payload (`totalReps`, `durationSeconds`, `maxAngle`, `formWarningsEncountered`, `completedAt`, `painLevel`, `setCount`, `repsPerMinute`, `paceCategory`).
- The route handler calculates the current date using the server's clock (`new Date().toISOString().slice(0, 10)`), fetches the user's profile from Supabase, recalculates streaks and XP, inserts the session row, and updates the profile in a single atomic flow.

---

## 9. Multimodal Medical Report Parser & AI Exercise Matching

Allows patients to upload physical doctor prescription notes, discharge summaries, or physiotherapy plans (PDF, PNG, JPEG, WebP) to automatically customize their workout.

```mermaid
sequenceDiagram
    autonumber
    actor Patient
    participant UI as Report Page (/report)
    participant Route as Route Handler (/api/parse-report)
    participant Gemini as Google Gemini 3.6 Flash
    participant DB as Supabase Catalog

    Patient->>UI: Uploads Medical Report (PDF/Image)
    UI->>UI: Reads file as Base64 Data URL
    UI->>Route: POST /api/parse-report { base64Data, mimeType }
    Route->>Route: Validates MIME type & size ceiling (~11MB)
    par Multimodal Parsing & Catalog Fetch
        Route->>Gemini: generateContent(prompt, inlineData, responseSchema)
        Route->>DB: fetchExercisesServer()
    end
    Gemini-->>Route: Structured JSON (diagnosis, bodyPart, severity, extractedExercises, summary)
    Route->>Route: matchExtractedExercises(extracted, catalog)
    Route-->>UI: Response with Parsed Report + Matched Exercises
    UI-->>Patient: Interactive results cards with "Try it" buttons
```

### 1. Ingestion Pipeline
- **Route Handler:** `src/app/api/parse-report/route.ts`
- **Core Parser:** `src/lib/gemini/report-parser.ts`
- **Model:** `gemini-3.6-flash` via `@google/genai`
- **Zero Storage Footprint:** The base64 file data is passed as inline data to Gemini. It is never saved to Supabase storage buckets or written to disk.
- **Enforced JSON Schema:** Gemini is constrained using `responseMimeType: "application/json"` and `responseSchema` to guarantee strict output:
  - `diagnosis`: Primary clinical finding.
  - `bodyPart`: Affected anatomical region.
  - `severity`: `"Mild" | "Moderate" | "Severe"`.
  - `extractedExercises`: Freeform array of `{ name: string, bodyPart: string }`.
  - `summary`: 1–2 sentence patient-friendly summary.

### 2. Fuzzy Exercise Matcher
- **File:** `src/lib/gemini/exercise-matcher.ts`
- Maps unconstrained natural language exercise descriptions extracted from medical notes to the application's supported catalog:
  1. **Normalization:** Lowercase, punctuation removal, whitespace collapse.
  2. **Tier 1 (Name Match):** Exact string equality or bidirectional substring containment (`a.includes(b) || b.includes(a)`).
  3. **Tier 2 (Body Part Fallback):** Token overlap between the exercise target and catalog `bodyPart` (e.g., "shoulder", "knee", "elbow").
  4. **Tier 3 (Unmatched):** Returns `matchType: "none"` so the UI displays the exercise with a "Not in library yet" badge rather than silently dropping doctor recommendations.
- Matched items provide a one-click button routing to `/session?exercise=<id>`.

---

## 10. Database Schema & Security Architecture

The database runs on Supabase (PostgreSQL) with strict Row Level Security (RLS) policies.
- **Schema File:** `supabase/schema.sql`

### Table Definitions

#### `public.sessions`
Stores session summaries inserted at session completion:
```sql
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null,
  exercise_name text not null,
  total_reps integer not null default 0,
  duration_seconds integer not null default 0,
  max_angle numeric not null default 0,
  form_warnings_encountered text[] not null default '{}',
  completed_at timestamptz not null,
  created_at timestamptz not null default now(),
  pain_level integer check (pain_level between 0 and 10),
  set_count integer,
  reps_per_minute numeric,
  pace_category text check (pace_category in ('slow', 'moderate', 'fast')),
  xp_earned integer not null default 0
);
```

#### `public.profiles`
Tracks user gamification state and optional emergency contacts:
```sql
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  xp_total integer not null default 0,
  current_streak integer not null default 0,
  longest_streak integer not null default 0,
  last_session_date date,
  level integer not null default 1,
  age integer,
  guardian_name text,
  guardian_relation text,
  guardian_phone text,
  guardian_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
```

#### `public.exercises`
Remote catalog of tracked movements:
```sql
create table if not exists public.exercises (
  id text primary key,
  name text not null,
  config jsonb not null,
  is_active boolean not null default true,
  tutorial_media_url text,
  tutorial_media_type text check (tutorial_media_type in ('image', 'gif', 'video')),
  created_at timestamptz not null default now()
);
```

### Security & Access Control
- **RLS Enabled:** `alter table public.sessions enable row level security;`
- **Policies:** Users can only `select` and `insert` records where `auth.uid() = user_id`.
- **Middleware Guard:** `src/middleware.ts` & `src/lib/supabase/middleware.ts` intercept requests to protected routes (`/dashboard`, `/session`, `/connect`, `/report`, `/profile`) and redirect unauthenticated users to `/login`.

---

## 11. User Experience & Route Sitemap

### 1. `/login` — Authentication
- Single-account email/password sign-in and account registration.
- Ensures the same user credentials pair the laptop AR view and phone camera session.

### 2. `/dashboard` — Patient Mission Control
- **Hero Section:** Greeting and high-level platform status.
- **Nav Cards:** Two primary entry points:
  - **Start Exercise Session** (opens laptop AR display on `/session`).
  - **Connect Camera** (opens mobile scanner on `/connect`).
- **How It Works:** 4-step visual diagram explaining P2P pairing and solo webcam options.
- **Quick Stats Teaser:** Live pill displaying Level, Streak count, and Total XP linking directly to `/profile`.
- **Action Shortcuts:** Fast navigation to "Upload Medical Report" and "My Profile".

### 3. `/session` — AR Exercise Display
- **Connection Phase:**
  - If no camera is active: displays QR code with host Peer ID.
  - Shows button: *"Use this laptop's camera instead (solo mode)"*.
- **Pre-Workout Phase:**
  - Exercise selector dropdown with live loading state.
  - Renders tutorial GIF or looping video for visual form instruction.
  - "Start Tracking" button to initiate recording.
- **Live Workout HUD:**
  - Real-time numerical rep counter.
  - Dynamic state pill (`Ready` [slate], `Moving` [sky], `Hold` [amber], `Returning` [emerald]).
  - Live joint angle indicator (e.g., `142°`).
  - Form violation warning alert cards (`⚠ Keep your elbow tucked in...`).
  - Canvas overlay with 33-point skeleton and highlighted target joints.
- **Completion Workflow:**
  - "Finish Session" button $\to$ triggers `PainRatingDialog` ($0–10$ slider).
  - Telemetry posted to `/api/sessions`.
  - Celebratory `ConfettiBurst` triggers if the user leveled up or extended their streak.
  - `FinishSessionModal` displays reps, XP earned, current streak, and level status before redirecting to `/dashboard`.

### 4. `/connect` — Mobile Motion Sensor
- Direct camera viewfinder on smartphone.
- Displays camera scanner to read laptop QR code.
- Automatically handles camera track orientation (portrait vs landscape).
- Streaming status badge (`Connecting...` [sky], `Connected` [emerald], `Disconnected` [destructive]).

### 5. `/profile` — Long-Term Health Analytics
- **Gamification Banner:** Level progression progress bar, total XP, current streak, longest streak.
- **Stats Grid:** Total completed sessions, total cumulative reps, total exercise duration, average reps per session, average pain score, and favorite exercise.
- **Weekly Activity Chart:** Recharts bar chart showing reps and sessions across the last 7 days.
- **Exercise Breakdown:** Table of workouts grouped by exercise type with session counts, total reps, and best session PRs.
- **Pain Range Breakdown:** Telemetry correlated across pain brackets (Low $0–3$, Moderate $4–6$, High $7–10$) detailing average pace and duration.
- **Guardian / Caregiver Card:** Contact details for emergency or clinical oversight. Dynamically alerts and recommends guardian configuration for patients younger than 16 or 65 and older.
- **Recent Sessions History:** Last 10 sessions with timestamps, pace category, and form warning counts.
- **365-Day Activity Heatmap:** GitHub-style full-year activity grid fed by `/api/calendar`.

### 6. `/report` — Medical Document Triage
- Drag-and-drop file uploader accepting medical scans or PDFs.
- Immediate client-side base64 conversion and loading state.
- Rendered diagnostic card detailing diagnosis, affected body part, severity badge, patient summary, and an exercise recommendations list with "Try it" deep-links.

---

## 12. Complete Source Tree & File Reference

```
ai-physio-app/
├── public/                                # Static web assets & manifests
├── supabase/
│   └── schema.sql                         # PostgreSQL tables, RLS policies, indexes
├── __tests__/
│   ├── rep-counter.qa.test.ts             # FSM unit & debouncing tests
│   ├── streak.qa.test.ts                  # Streak evaluation edge-case tests
│   └── xp.qa.test.ts                      # XP & leveling progression tests
├── src/
│   ├── middleware.ts                      # Next.js edge route protection entrypoint
│   ├── app/
│   │   ├── layout.tsx                     # Root HTML wrapper, fonts, Sonner toaster
│   │   ├── page.tsx                       # Redirects root '/' to '/dashboard'
│   │   ├── globals.css                    # Tailwind CSS directives & color tokens
│   │   ├── manifest.ts                    # PWA web manifest definition
│   │   ├── login/page.tsx                 # Supabase Auth sign-in/up page
│   │   ├── dashboard/page.tsx             # Main dashboard hub
│   │   ├── session/page.tsx               # AR live workout & camera host page
│   │   ├── connect/page.tsx               # Mobile camera streamer page
│   │   ├── profile/page.tsx               # Full analytics, streaks & heatmap page
│   │   ├── report/page.tsx                # Medical document upload & analysis page
│   │   ├── auth/callback/route.ts         # Supabase auth code exchange handler
│   │   └── api/
│   │       ├── sessions/route.ts          # Evaluates streaks/XP and saves session
│   │       ├── parse-report/route.ts      # Gemini multimodal report parser
│   │       └── calendar/route.ts          # 365-day session aggregation endpoint
│   ├── components/
│   │   ├── auth/login-form.tsx            # Email/password authentication form
│   │   ├── camera/
│   │   │   ├── camera-stream.tsx          # Mobile video preview & orientation logic
│   │   │   └── qr-scanner.tsx             # ZXing camera QR barcode decoder
│   │   ├── dashboard/
│   │   │   ├── hero-section.tsx           # Dashboard title & welcome banner
│   │   │   ├── nav-cards.tsx              # Quick navigation cards (AR vs Phone)
│   │   │   ├── how-it-works.tsx           # 4-step dual-device architecture guide
│   │   │   ├── quick-stats-teaser.tsx     # Streak/level banner linking to profile
│   │   │   └── sign-out-button.tsx        # Supabase auth sign-out action
│   │   ├── session/
│   │   │   ├── qr-display.tsx             # Renders host Peer ID as QR code
│   │   │   ├── video-canvas.tsx           # MediaPipe detection loop & canvas overlay
│   │   │   ├── rep-counter-hud.tsx        # Live rep count, state badge & angle text
│   │   │   ├── exercise-selector.tsx      # Exercise catalog picker dialog
│   │   │   ├── finish-session-button.tsx  # Initiates completion & rating dialog
│   │   │   ├── pain-rating-dialog.tsx     # Post-workout 0-10 exertion slider
│   │   │   ├── finish-session-modal.tsx   # Summary dialog with stats & level-ups
│   │   │   └── confetti-burst.tsx         # Canvas confetti burst animation
│   │   ├── profile/
│   │   │   ├── stats-grid.tsx             # Summary cards (reps, time, pain, etc.)
│   │   │   ├── weekly-activity-chart.tsx  # Recharts 7-day activity bar chart
│   │   │   ├── exercise-breakdown.tsx     # Breakdown table by exercise type
│   │   │   ├── pain-range-breakdown.tsx   # Pain correlation stats (low/mod/high)
│   │   │   ├── guardian-care-card.tsx     # Emergency caregiver contact form
│   │   │   ├── recent-sessions-list.tsx   # Chronological session history list
│   │   │   └── activity-heatmap.tsx       # 365-day activity contribution graph
│   │   ├── report/
│   │   │   ├── report-upload.tsx          # PDF/image dropzone uploader
│   │   │   └── report-result.tsx          # Gemini diagnostic & exercise match card
│   │   ├── layout/background-layer.tsx    # Atmospheric ambient background glow
│   │   └── ui/                            # Accessible Radix + Tailwind components
│   ├── config/
│   │   ├── exercises.ts                   # Fallback exercise catalog & joint mappings
│   │   └── gamification.ts                # XP constants, streak bonuses & thresholds
│   ├── lib/
│   │   ├── utils.ts                       # Tailwind clsx + twMerge utility
│   │   ├── filters/one-euro-filter.ts     # One Euro Filter adaptive signal smoothing
│   │   ├── fsm/rep-counter.ts             # State machine tracking movement phases
│   │   ├── gamification/
│   │   │   ├── streak.ts                  # Pure function evaluating daily streaks
│   │   │   ├── xp.ts                      # XP and level progress calculations
│   │   │   └── pace.ts                    # Cadence and automatic set grouping
│   │   ├── gemini/
│   │   │   ├── report-parser.ts           # Google GenAI client and prompt schema
│   │   │   └── exercise-matcher.ts        # Substring & anatomical token fuzzy match
│   │   ├── geometry/angles.ts             # 3D spatial joint vector angle calculations
│   │   ├── mediapipe/
│   │   │   ├── pose-landmarker.ts         # MediaPipe GPU singleton & detection loop
│   │   │   └── draw-skeleton.ts           # Canvas skeletal rendering with highlights
│   │   ├── peer/
│   │   │   ├── use-peer-host.ts           # Laptop PeerJS receiver hook
│   │   │   ├── use-peer-client.ts         # Phone PeerJS caller & camera hook
│   │   │   └── use-local-camera.ts        # Solo laptop webcam hook
│   │   └── supabase/
│   │       ├── client.ts                  # Client-side Supabase browser client
│   │       ├── server.ts                  # Server-side Supabase cookie-based client
│   │       ├── middleware.ts              # Auth session refresh & guard
│   │       ├── exercises.ts               # Client catalog fetcher with fallback
│   │       ├── exercises-server.ts        # Server catalog fetcher with fallback
│   │       ├── profile.ts                 # Client profile reader
│   │       ├── profile-server.ts          # Server profile reader & updater
│   │       └── session-stats.ts           # Client aggregation over user sessions
│   ├── store/session-store.ts             # Global Zustand live session state
│   └── types/                             # TypeScript interfaces & domain models
└── package.json                           # Dependencies, scripts & build configs
```
