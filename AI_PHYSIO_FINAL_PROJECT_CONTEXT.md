# AI PHYSIO — FINAL PRODUCT & TECHNICAL CONTEXT

**Document version:** 2.0 (Updated: 22 December 2026)  
**Document type:** Implemented prototype specification and architectural reference  
**Project:** AI Physio — AR-Assisted Physiotherapy Rehabilitation Monitoring and Clinic Management Platform  
**Audience:** Project team, report authors, architects, implementers, evaluators  
**Prototype status:** Working academic/project prototype with implemented clinic onboarding, prescription management, AR exercise tracking, private medical-document storage, Gemini-assisted document extraction and clinician approval workflows, and the Midnight Clinical v1.0 UI system.  
**Verification note:** End-to-end user flows (authentication, patient activation, medical document upload, Gemini extraction and clinician approval, exercise prescription, and AR exercise sessions) have been manually tested and verified by the project owner using test accounts. This prototype has **not** been evaluated with real patients.

---

## 1. Executive summary

AI Physio is a clinic-connected, augmented-reality-assisted rehabilitation platform that joins physiotherapists and their patients in one digital care workflow. A physiotherapist selects exercises from a controlled catalog and prescribes sets, repetitions, frequency, and instructions. A patient performs only the exercises assigned to them through an AR-style tracking experience using either a laptop webcam or a smartphone camera paired to a laptop. The platform records exercise performance and patient-reported pain, presents progress to the physiotherapist, and centralizes patient medical documents. Gemini AI supports extracting structured rehabilitation instructions from uploaded medical reports and matching explicitly stated exercises to the application's catalog for clinician review. AI **never independently prescribes, changes, or recommends treatment**.

The service model is **B2B2C**: the clinic administers clinical access and patient activation; patients use the application as part of their clinic-directed care. The implemented prototype operates with **one demo clinic** (`Main Physical Therapy Clinic`), clinician/physiotherapist access, and activated patient accounts. All patient data is isolated by server-side authorization and Supabase Row Level Security (RLS).

**Value proposition:** Better visibility into home exercise adherence, movement observations, and patient-reported symptoms between clinic visits; less reliance on manually reviewed chat videos; consistent access to prescribed care plans and clinical documents. Measurable improvement in recovery time or clinic revenue must not be represented as an established outcome without clinical evidence.

## 2. Goals, scope and clinical boundaries

### 2.1 Implemented MVP goals & deferred items

Implemented in the current prototype:
1. Clinic-controlled patient activation following account self-registration (single-use expiring codes, rate-limited redemption).
2. Secure clinician login and role-adaptive Bento dashboard (`/dashboard`).
3. Assigned-patient directory with batched profile lookups, patient detail charts, and care-team association.
4. Physiotherapist-created treatment programs using a controlled exercise catalog and atomic/idempotent Supabase RPC persistence.
5. Prescription details: exercises, sides, sets, repetitions, weekly frequency, rest/duration parameters, dates, and clinician notes.
6. Patient dashboard displaying **only assigned exercises** as actionable sessions.
7. AR-style pose tracking and exercise session logging through the MediaPipe + PeerJS/local-webcam pipeline.
8. Doctor-facing analysis of prescription adherence, recorded reps/sets, range-of-motion measurements, form warnings, and pain scores.
9. Private patient medical record uploads (`patient-medical-records` bucket), short-lived signed URLs, and clinician review notes.
10. Gemini-assisted extraction (`gemini-4-hydrogen` via `@google/genai`) of document contents and explicit exercise instructions, requiring explicit clinician review and approval before creating any prescription.
11. Midnight Clinical v1.0 UI/UX across dark and light themes with collapsible glassmorphic sidebar and connected Bento hover-glow.

Not implemented in the current prototype (conceptual / future scope):
- Multi-clinic administration and dedicated `/clinic/*` admin settings routes.
- Autonomous clinician review queues or automated real-world emergency alert dispatch.

### 2.2 Clinical safety policy

- **Physiotherapists make clinical decisions.** AI cannot invent exercise prescriptions, add a treatment to a care plan, or optimize dosage autonomously.
- Document extraction is assistive and must include source-based evidence, ambiguities, and explicit clinician approval before prescription creation.
- The computer vision engine produces movement measurements and configured warnings; it does **not** diagnose conditions, detect cramps with certainty, or establish that a patient has medically recovered.
- More repetitions, larger joint angles, or lower reported pain may be informative trends but do not independently establish recovery.
- X-ray and scan image interpretation is outside the AI's autonomous authority. The system may extract written radiology report text; it must not present image interpretation as a diagnosis.
- Use fictional patients and synthetic medical records for demonstration; do not evaluate with real patients.

### 2.3 AR/VR terminology

The delivered experience is **AR-style computer-vision-assisted rehabilitation**: real camera imagery with skeletal and measurement overlays. Smartphone pairing is a sensor/display topology, not standalone immersive VR. Project documents must not assert headset-based immersive VR functionality unless independently supported by the actual system.

## 3. Actors, demo clinic and authorization model

### 3.1 Roles

| Role | Responsibility and access |
|---|---|
| Physiotherapist / Doctor | Access assigned care-team patients, issue patient activation codes, create/manage treatment programs, review progress, inspect private medical files, add document reviews, trigger Gemini extraction, and approve extracted drafts into prescriptions. |
| Patient | Self-register, activate clinic membership on `/dashboard` via a single-use code + full name, view only their own records and assigned programs, complete tracked AR sessions, upload medical reports, and edit their own `full_name` and optional profile details on `/profile`. |
| Guardian/contact | Optional patient-entered contact details (`guardian_name`, `guardian_relation`, `guardian_phone`, `guardian_email`) stored separately from patient identity; no clinical record access. |

### 3.2 Demo clinic & test accounts

- **Demo clinic:** `Main Physical Therapy Clinic`
- **Confirmed active test accounts (for owner verification only; no credentials stored in docs):**
  - Clinician test account: `doctor@gmail.com`
  - Activated patient test account: `furqanpasha14@gmail.com`

Every protected operation is authorized on the server and constrained by Supabase RLS. Account identity alone never grants access to a patient's records; active clinic membership and active care-team assignment (`patient_care_teams`) are required.

## 4. Patient registration, clinic activation and identity

### 4.1 Implemented activation model

1. Patient registers or signs in via `/login` (with `/auth/callback` handling auth callbacks).
2. Newly registered patients are initially **not activated for clinical use** and see the activation card on `/dashboard`.
3. A clinician generates a single-use, expiring activation code (`clinic_activation_codes`, stored as `code_hash`) from the doctor dashboard.
4. The patient enters the activation code and their **Full Name** (required input, trimmed 2–100 characters, validated server-side) on `/dashboard`.
5. Server validates and redeems the code atomically via `redeem_clinic_activation_code`, recording failed attempts in `clinic_activation_attempts` (5-attempt rate limit window), creating active `clinic_memberships` and `patient_care_teams` links, and persisting `public.profiles.full_name`.
6. Once activated, the patient accesses their prescribed care plan on `/dashboard` and can update their `full_name` and optional profile fields on `/profile`.

### 4.2 Patient identity & clinician directory

- `public.profiles.full_name` is nullable text with a trimmed 2–100 character constraint so legacy accounts without a name remain valid while newly activated patients provide a real name.
- Clinician directory (`getDoctorAssignedPatients()`) performs batched `.in()` lookups across assigned patients (eliminating N+1 queries), displays `full_name` (falling back to `Patient #<shortID>` if unset), and searches across patient name, patient ID, email, and active prescription title.
- Optional guardian contact fields remain strictly separated from patient identity and are never used as a patient-name fallback.

## 5. User experience and implemented application routes

### 5.1 Implemented routes

| Route | Role / Access | Purpose |
|---|---|---|
| `/` | Public / Redirect | Entry landing page / role-aware redirect. |
| `/login` | Public | Email/password authentication and registration. |
| `/auth/callback` | Auth | Supabase auth callback route handler. |
| `/dashboard` | Authenticated | Role-adaptive dashboard: unactivated patients see clinic activation; activated patients see **My Treatment Plan** and assigned exercises; doctors see the Bento **Assigned Patient Directory**, activation code generator, and clinic isolation card. |
| `/doctor/patients/[id]` | Doctor (care-team scoped) | Patient chart: adherence, session logs, prescriptions, private medical documents, clinical reviews, Gemini extraction, and extraction approval. |
| `/doctor/prescriptions/new` | Doctor | Prescription builder for creating treatment programs from the exercise catalog. |
| `/session` | Patient (activated) | AR-style exercise tracking experience launched against assigned exercises. |
| `/connect` | Patient | Phone camera QR pairing to laptop session over PeerJS/WebRTC. |
| `/profile` | Authenticated | Personal profile (`full_name`, age, optional guardian fields), XP/streaks/level, 365-day activity heatmap, and weekly activity chart. |
| `/report` | Authenticated | Personal medical-file upload/library and report view. |

- **Note on unimplemented conceptual routes:** Earlier conceptual `/clinic/*` routes (`/clinic/dashboard`, `/clinic/patients`, `/clinic/alerts`, `/clinic/settings`), `/onboarding`, dedicated clinic admin settings, and autonomous review queues are **not implemented**. Patient activation is embedded in `/dashboard`, and medical-record/Gemini review workflows are embedded in `/doctor/patients/[id]` and `/report` / `/dashboard`.

### 5.2 Doctor Bento dashboard

The doctor `/dashboard` uses a responsive Bento layout:
- **Left column:** Assigned-patient directory with search, patient cards (initials avatar, `full_name` or `Patient #<shortID>`, status badge, linked date, active plan title, last session date, and **View Chart** / **Prescribe** actions).
- **Right column:** Compact patient activation code generator and Clinic Isolation & Access security summary card.

## 6. Exercise catalog and prescriptions

- `exercises`: approved exercise catalog with movement/tracking configuration and tutorial media.
- `treatment_programs`: clinician-owned patient treatment plans created atomically and idempotently via Supabase RPC (`create_treatment_program_atomic`).
- `program_exercises`: individual prescribed exercises under a plan with side, sets, reps, weekly frequency, hold/rest durations, and clinician instructions.
- `sessions`: completed exercise session records linked to `program_exercise_id` / `treatment_program_id` and authorized via active clinic membership, care-team link, and active prescription checks.
- Patients see **assigned exercises only** in clinical mode and cannot bypass assignment restrictions via URL or API tampering.

## 7. Exercise execution engine — baseline technical design

Preserved and active in the prototype:

- **Next.js 14 App Router** (`14.2.16`), **React 18**, **TypeScript 5**, **Tailwind CSS**, Radix UI, Lucide icons.
- **Supabase** for PostgreSQL, Auth, RLS, and private Storage (`patient-medical-records`).
- **Zustand** for live session state.
- **MediaPipe Pose Landmarker** (33-point BlazePose landmarks, browser-side inference).
- **One Euro Filter** for landmark smoothing.
- **3D joint-angle calculations** using clamped vector dot products.
- **Finite-state rep counter** (`ready → moving → peak_hold → returning`) with threshold/debounce and refractory protections.
- **Real-time form rules** producing live feedback and session warning summaries.
- **PeerJS/WebRTC** for phone-to-laptop camera streaming via QR pairing (`/connect`), plus standalone laptop webcam mode (`use-local-camera.ts`).
- **Recharts** and consolidated `/api/calendar` fetch for 365-day heatmap and weekly charts.
- **Gemini** via `@google/genai` (`^3.12.0`, default model `gemini-4-hydrogen`) for structured medical-document extraction under clinician control.

Video is processed locally in the browser; cloud services receive session summaries and uploaded clinical records, not continuous raw exercise video.

## 8. AI-assisted clinical document handling

### 8.1 Private medical document library

- Patients and authorized clinicians upload PDF, JPEG, and PNG files into the private Supabase Storage bucket `patient-medical-records`.
- Server-side magic-byte validation, path-format verification (`{clinic_id}/{patient_id}/{document_id}/...`), and short-lived signed URLs enforce strict care-team access.
- Clinician reviews are append-only (`patient_document_reviews`) and atomically update document `review_status` via `record_clinical_document_review()`. Access events are logged in `patient_document_access_events`.

### 8.2 Gemini extraction & clinician approval

- Authorized doctors trigger extraction from `/doctor/patients/[id]` (`POST /api/doctor/documents/[id]/extract`).
- Server-only integration (`src/lib/gemini/document-extractor.ts`) calls `ai.models.generateContent` with `gemini-4-hydrogen`, `ThinkingLevel.LOW`, `maxOutputTokens: 8192`, structured JSON schema, per-attempt `AbortController` cancellation, bounded `55s` execution budget, and sanitized diagnostics.
- Extracted drafts are persisted in `patient_document_extractions` and `patient_document_extracted_exercises` with source excerpts, page numbers, and uncertainty labels (`explicit`, `ambiguous`, `unreadable`, `unsupported`).
- Doctors review, edit, map to catalog exercises, confirm clinical responsibility, and approve via `POST /api/doctor/extractions/[id]/approve`, which records `patient_document_extraction_approvals` / `patient_document_approved_exercises` and invokes `create_treatment_program_atomic`.

### 8.3 Explicit prohibitions

Gemini may **not** invent exercises absent from the document, infer missing dosage targets, autonomously activate a care plan, interpret X-rays as a diagnosis, or bypass clinician approval.

## 9. Monitoring, progress metrics and clinical review

- Doctor patient detail (`/doctor/patients/[id]`) displays prescribed vs. completed sessions, reps/sets, max joint angles, form-warning counts, pain scores, medical documents, clinical reviews, and Gemini extraction drafts.
- Measurements and subjective self-reports are presented separately; no single composite score implies medically validated recovery.

## 10. Safety workflow (prototype scope)

- During `/session`, patients can pause/stop exercise and record pain/concerns.
- Automated outbound emergency calls, ambulance dispatches, and real-time emergency monitoring are **not implemented** in this prototype.

## 11. Data model and ownership

### 11.1 Implemented Supabase tables & storage

| Domain | Implemented tables / objects |
|---|---|
| Clinic & access | `clinics`, `clinic_memberships`, `clinic_activation_codes`, `clinic_activation_attempts`, `patient_care_teams` |
| Profiles & exercise | `profiles` (including `full_name`, XP/streak/level, optional age/guardian fields), `exercises`, `sessions`, `treatment_programs`, `program_exercises` |
| Medical records & reviews | `patient_documents`, `patient_document_reviews`, `patient_document_access_events` |
| Gemini extraction & approval | `patient_document_extractions`, `patient_document_extracted_exercises`, `patient_document_extraction_approvals`, `patient_document_approved_exercises` |
| Private storage | Supabase Storage bucket `patient-medical-records` (private, short-lived signed URLs) |

**Unimplemented conceptual tables (not present in current database):** `clinic_invitation_codes`, `patient_profiles`, `program_versions`, `pain_checkins`, `medical_documents`, `clinical_notes`, `patient_alerts`, `audit_logs`.

### 11.2 Security & RLS invariants

- Never trust client-submitted `doctor_id`, `role`, `clinic_id`, or active-membership assertions.
- All clinical reads/writes require server-derived `auth.uid()`, active clinic membership, and active `patient_care_teams` linkage.
- `treatment_programs` identity columns (`clinic_id`, `patient_id`, `doctor_id`) are immutable after creation; `patient_documents` metadata and `patient_document_reviews` / `patient_document_access_events` are protected against tampering.

## 12. Implemented backend & API routes

- `POST /api/clinic/invite` — doctor issues single-use patient activation code.
- `POST /api/clinic/activate` — patient redeems activation code with required `full_name`.
- `GET /api/doctor/patients` & `GET /api/doctor/patients/[id]` — care-team-scoped patient directory and patient detail.
- `GET/POST /api/doctor/prescriptions` & `PATCH /api/doctor/prescriptions/[id]` — atomic treatment program creation and management.
- `GET /api/patient/treatment-plan` — active assigned treatment plan for the authenticated patient.
- `POST /api/sessions` — prescription-validated session persistence and XP/streak updates.
- `GET /api/calendar` — 365-day activity aggregation for profile charts.
- `GET/POST /api/patient/documents` & `GET /api/doctor/patients/[id]/documents` — private document metadata and upload registration.
- `POST /api/documents/[id]/access` — authorized short-lived signed URL issuance and access logging.
- `POST /api/doctor/documents/[id]/reviews` — atomic clinician document review creation.
- `GET/POST /api/doctor/documents/[id]/extract` — list and run Gemini extraction drafts.
- `POST /api/doctor/extractions/[id]/approve` — clinician approval and atomic prescription creation.
- `POST /api/parse-report` — legacy report parsing endpoint.

## 13. UI/UX design system — Midnight Clinical v1.0

**Implemented direction: Midnight Clinical v1.0** — combining **Premium Dark SaaS**, **Bento Grid** composition, and **selective refined glassmorphism** across both dark and light themes.

### 13.1 Visual tokens & layout architecture

- **Dark theme:** `#090D16` base background, `#111827` primary surface, `#1D293D` elevated surface, `#2563EB` primary action blue, `#60A5FA` blue accent/light, `#F8FAFC` primary foreground.
- **Light theme:** Cool near-white base background, white main cards, pale blue-grey elevated surfaces, dark slate typography, and matching restrained blue brand accent.
- **Typography & geometry:** Geist-first font stack (`Inter` / system sans-serif fallback), 12px rounded cards, solid readable surfaces for clinical forms/tables/records, and selective glassmorphism on featured surfaces and sidebar.
- **Atmospheric backgrounds:** Local WebP backdrops (`public/backgrounds/background-dark.webp` and `public/backgrounds/background-light.webp`) switched via `ThemeProvider` (`.dark` / `.light`), persisted in `localStorage` under `ai-physio-theme`.
- **Collapsible glass sidebar (`AppShell`):** Desktop sidebar (~`256px` / `lg:w-64` expanded, ~`76px` / `lg:w-[76px]` compact), persisted in `localStorage` under `ai-physio-sidebar-collapsed`, with mobile slide-over drawer.
- **Connected blue Bento hover-glow:** Shared pointer-tracking CSS custom properties at Bento grid level with `requestAnimationFrame`/DOM updates (zero React re-renders per mouse move), suppressed on touch devices and `prefers-reduced-motion`.

### 13.2 UI iteration summary

| Task | Scope implemented |
|---|---|
| **UI-001** | Midnight Clinical v1.0 token system (dark/light themes), Geist typography, Bento layout, and application-wide visual migration. |
| **UI-002** | Dark/light local WebP atmospheric background integration (`background-dark.webp` / `background-light.webp`) without hydration flash. |
| **UI-003** | Doctor dashboard compact right-hand Bento column, connected blue Bento hover-glow, and initial patient-name display work. |
| **UI-004** | Collapsible glassmorphic role-adaptive `AppShell` sidebar (`256px` / `76px`, `ai-physio-sidebar-collapsed`) with accessible tooltips. |
| **UI-005** | Persisted `public.profiles.full_name` collection & display, refined sidebar glass depth, and richer doctor Bento composition. |

## 14. Verification status & responsibility model

### 14.1 Verification status

- **Static & automated baseline:** TypeScript (`npx tsc --noEmit`) passed, ESLint passed, Jest (`178/178` tests across `27` suites) passed at the UI-005/Milestone 3 baseline (with subsequent Gemini 4 Hydrogen extraction test updates also passing `24/24` across the 2 document-extraction suites), and Next.js production build (`npm run build`) passed.
- **Owner live verification:** End-to-end flows (auth, patient activation, medical document upload, Gemini extraction/approval, prescription creation, and AR sessions) have been manually tested and verified by the project owner using test accounts (`doctor@gmail.com`, `furqanpasha14@gmail.com`). Live Gemini 4 Hydrogen extraction remains subject to final owner smoke testing.

### 14.2 Engineering division of responsibilities

- **Planner:** Product specification, architecture, scoped prompts, implementation sequencing, review of code-level reports and user-provided verification results.
- **Antigravity:** Repository investigation, approved file changes, command-line code checks, and factual reports, under `AGENTS.md`.
- **User:** Live dev-server/browser testing, screenshots, Supabase dashboard review, SQL application, deployment, and final acceptance.

Planner and Antigravity do not autonomously operate the application server, browser, production site, or live database.

## 15. Project vocabulary

**Project title:** *AI Physio: An AR-Assisted Intelligent Rehabilitation Monitoring and Clinic Management Platform*.

**Core methodology:** Authenticated clinic workflow → clinician prescription (or Gemini-extracted, clinician-approved draft) → patient AR session → validated telemetry persistence → clinical review and plan adjustment.

**Technical differentiators:** Browser-based MediaPipe pose estimation, phone-camera WebRTC pairing, finite-state rep counting, clinician-controlled prescriptions, private medical-record storage with signed URLs, strict RLS/care-team authorization, and constrained clinician-approved Gemini AI document extraction.
