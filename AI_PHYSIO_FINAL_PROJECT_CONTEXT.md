# AI PHYSIO — FINAL PRODUCT & TECHNICAL CONTEXT

**Document type:** Canonical target-state product and system specification  
**Project:** AI Physio — AR-Assisted Physiotherapy Rehabilitation Monitoring and Clinic Management Platform  
**Audience:** Project team, report authors, architects, implementers, evaluators  
**Source basis:** Existing AI Physio architecture context + approved product decisions.  
**Interpretation:** This document defines the complete agreed product, its behavior, architecture, boundaries, and acceptance criteria. It is a **target-system specification**, not a claim that every described feature has been verified in the current repository. Actual repository status and evidence are recorded separately in an engineering audit.

---

## 1. Executive summary

AI Physio is a clinic-connected, augmented-reality-assisted rehabilitation platform that joins physiotherapists and their patients in one digital care workflow. A physiotherapist selects exercises and prescribes sets, repetitions, frequency and instructions. A patient performs only the exercises assigned to them through an AR-style tracking experience using either a laptop webcam or a smartphone camera paired to a laptop. The platform records exercise performance and patient-reported pain, presents progress to the physiotherapist, and centralizes patient medical documents. AI supports extracting information from medical reports and identifying explicitly prescribed exercises in the application's existing catalog for professional review. AI **never independently prescribes, changes, or recommends treatment**.

The service model is **B2B2C**: the clinic administers clinical access and patient activation; patients use the application as part of their clinic-directed care. The defined MVP operates with **one clinic**, clinic administrators/physiotherapists, and multiple patients. The data and authorization model must keep patient information confidential and support expansion without redesigning core ownership relationships.

**Value proposition:** Better visibility into home exercise adherence, movement observations and patient-reported symptoms between clinic visits; less reliance on manually reviewed chat videos; consistent access to prescribed care plans and clinical documents. Measurable improvement in recovery time or clinic revenue must not be represented as an established outcome without evidence.

## 2. Goals, scope and clinical boundaries

### 2.1 MVP goals

1. Clinic-controlled patient activation following account self-registration.
2. Secure clinician login and role-specific dashboard.
3. Patient directory, detailed profiles and care-team association.
4. Physiotherapist-created treatment programs using a controlled exercise catalog.
5. Prescription details: exercises, sides, sets, repetitions, schedule, rest, hold and textual guidance as applicable.
6. Patient dashboard displaying **only assigned exercises** as actionable sessions.
7. AR-style pose tracking and exercise session logging through the existing camera pipeline.
8. Doctor-facing analysis of prescription adherence, recorded reps/sets, range-of-motion measurements, form warnings and pain scores.
9. Private patient medical record uploads and clinician review.
10. Gemini-assisted extraction of document contents and explicit prescribed exercise names, subject to physician/physiotherapist verification.
11. Simulated safety alerts and urgent-help demonstration, with no automatic real-world emergency dispatch.
12. Clean, minimal, responsive clinical UI for doctor and patient workflows.

### 2.2 Clinical safety policy

- **Physiotherapists make clinical decisions.** AI cannot invent exercise prescriptions, add a treatment to a care plan, or optimize dosage autonomously.
- Document extraction is assistive and must include source-based evidence, ambiguities and clinician review.
- The computer vision engine produces movement measurements and configured warnings; it does **not** diagnose conditions, detect cramps with certainty, or establish that a patient has medically recovered.
- More repetitions, larger joint angles or lower reported pain may be informative trends but do not independently establish recovery.
- High pain or a patient request for help causes the session to pause and a clearly labeled safety prompt to appear; all urgent/escalation notifications in this MVP are **simulations**.
- X-ray and scan image interpretation is outside the AI's autonomous authority. The system may extract written radiology report text; it must not present image interpretation as a diagnosis.
- Use fictional patients and synthetic medical records for demonstration.

### 2.3 AR/VR terminology

The delivered experience is **AR-style computer-vision-assisted rehabilitation**: real camera imagery with skeletal and measurement overlays. Smartphone pairing is a sensor/display topology, not standalone immersive VR. Project documents must not assert headset-based immersive VR functionality unless independently supported by the actual system.

## 3. Actors and authorization model

| Role | Responsibility and access |
|---|---|
| Clinic administrator | Manage the single clinic, physiotherapist membership, activation codes, patient activation status and high-level operations. |
| Physiotherapist | Access authorized patients, prescribe or change their programs, review progress, clinical files and alerts, enter notes. |
| Patient | Self-register, activate clinic membership through a clinic code, view only their own records and assigned programs, complete tracked sessions, upload medical reports, enter pain and request assistance. |
| Guardian/contact | Stores a contact destination for simulated escalation; no default access to clinical records. |

Every protected operation is authorized on the server and, where data is stored in Supabase, constrained by database Row Level Security (RLS). Account identity alone never grants access to a patient's records. Assignment to the clinic and the relevant care team is required. Changes in access status take effect on subsequent requests. Clinical writes maintain audit trails.

## 4. Patient registration, clinic activation and onboarding

### 4.1 Agreed activation model

1. Clinic shares the platform URL with a patient.
2. Patient creates an account using normal secure authentication, with optional email verification according to configured auth policy.
3. The patient is initially **not activated for clinical use**.
4. Clinic provides a clinic activation code, ideally unique per invitation or patient, with a limited validity period and controlled redemption count.
5. Patient enters the code within the authenticated onboarding flow.
6. Server validates the code transactionally: valid, unexpired, not revoked, suitable for the patient and under its redemption limit.
7. The resulting membership becomes active only under the configured approval policy. For the MVP, use a **clinic-issued, single-use patient invitation code**: successful redemption activates membership and associates the intended clinician/patient relationship. A clinic-admin approval state can be retained where an invitation is not preapproved.
8. The patient enters the prescribed-care experience. Until activation, the account displays an onboarding/awaiting-activation state and cannot start clinic sessions.

**Code security:** Store hashes of codes rather than plaintext when feasible; never trust client-provided clinic IDs, role names or patient IDs; throttle failed redemption attempts; do not use one shared permanent clinic password as a universal activation code; prevent duplicate redemption and account switching; log issuance, use and revocation. An activation code grants only membership to the intended account/clinic—not doctor or administrator privileges and not access to other patient records.

### 4.2 Patient profile

Profile fields comprise display name, relevant contact information, assigned physiotherapist, care status, optional guardian details, clinical notes/conditions and applicable consent acknowledgements. Minimize sensitive collection. Keep clinician-authored notes separate from patient-editable profile data.

### 4.3 Patient lifecycle

`registered → awaiting clinic activation → active → discharged / inactive`.

## 5. User experience and application routes

### 5.1 Role-aware entry

After authentication, server-derived role and membership status determine the destination. Clinicians open the clinic portal; activated patients open their care plan; unactivated patients open clinic onboarding. Patient and clinician routes are independently protected. Never rely solely on hiding navigation links to enforce access.

### 5.2 Clinic / physiotherapist portal

Proposed route group (exact filesystem naming can be adjusted after source audit):

- `/clinic/dashboard` — clinic overview, patient counts, today's adherence, review flags, recent uploads and follow-ups.
- `/clinic/patients` — searchable assigned patient directory with lifecycle status.
- `/clinic/patients/[id]` — patient summary, plan, completed sessions, pain, form observations, records and notes.
- `/clinic/patients/[id]/program` — create, update and version doctor-prescribed care plans.
- `/clinic/patients/[id]/records` — secure file list, uploads and extraction review.
- `/clinic/alerts` — simulated warnings, missed-session flags and review queue.
- `/clinic/settings` — clinic details, authorized clinicians and invitation code management.

#### Doctor dashboard content

Top-level indicators: total patients, active patients, scheduled sessions, completed sessions, adherence rate and cases requiring review. Review-queue items may reflect uncompleted scheduled sessions, changed pain reporting, new uploaded reports, repeated movement warnings and patient-reported concerns. Metrics must use explicit definitions and time windows; never confuse synthetic demo data with real measured outcomes.

#### Patient detail

The clinician can see prescribed vs completed exercises, daily/weekly adherence, reps and sets, joint-angle trends where valid, form-warning counts, post-session pain scores, clinical notes, medical documents and a chronological session log. Display measurements and subjective self-reports as different categories. No single composite score should imply medically validated recovery without a defined and clinically supported model.

### 5.3 Patient portal

- `/dashboard` — **My Care Plan** with the currently assigned program and next scheduled exercise session.
- `/session` — existing AR exercise experience, launched against an authorized `program_exercise` assignment.
- `/connect` — phone camera QR pairing to laptop session.
- `/profile` — personal history, trends and optional gamification display.
- `/report` — personal medical-file library and AI extraction summaries subject to review.
- `/onboarding` — clinic-code redemption and activation state.

The session exercise selector must show **assigned exercises only**. A patient must not bypass restrictions by changing URL parameters or API request payloads. Existing fallback catalogs are engineering mechanisms and cannot override clinician assignment authorization.

## 6. Exercise catalog and prescriptions

### 6.1 Separate concepts

- `exercises`: reusable exercise identity, instructions, body area, movement/tracking configuration, tutorial media and activation status.
- `treatment_programs`: a patient-specific treatment plan created or approved by an authorized physiotherapist.
- `program_exercises`: individual prescriptions under a plan, referencing an exercise ID plus prescribed side, sets, reps, schedule, rest/hold parameters and clinician guidance.
- `program_versions`: immutable change history or effective-dated prescription revisions so historical performance remains associated with the correct target.

A clinician selects exercises **from the approved application catalog**. Editing treatment dosage is distinct from editing the exercise computer-vision tracking thresholds or source catalog definitions.

### 6.2 Prescription builder

Inputs: patient, supported exercise, laterality, target sets/reps, days per week or scheduled dates, optional duration/hold/rest, start/end dates and doctor instructions. A clinician may save a draft, activate a plan, update the plan with version history or mark the program complete. Only authorized clinicians can activate or modify a prescription. The patient sees the current authorized plan and clear tutorial material.

### 6.3 Prescription/session relationship

Every completed exercise session records patient identity, exercise identity and, when applicable, `program_exercise_id` and the effective prescription/version. It stores what actually occurred, not a silent replacement of historical targets. Clinician dashboards compare the assignment targets to recorded performance. Any automatic set grouping is labeled as algorithmically estimated.

## 7. Existing exercise execution engine — baseline technical design

The project uses the following documented implementation stack and algorithms, to be preserved subject to repository audit:

- **Next.js 14 App Router**, **React 18**, **TypeScript 5**, **Tailwind CSS**, Radix UI and Lucide.
- **Supabase** for PostgreSQL, authentication and RLS; private Supabase Storage for clinical files.
- **Zustand** for live session state.
- **MediaPipe Pose Landmarker**, 33-point BlazePose landmarks, browser-side inference.
- **One Euro Filter** for reducing landmark jitter.
- **3D joint-angle calculations** using clamped vector dot products.
- **Finite-state rep counter:** ready → moving → peak_hold → returning, with threshold/debounce and refractory protections.
- **Real-time form rules:** configured secondary-joint ranges produce feedback and session warning summaries.
- **PeerJS/WebRTC** for phone-to-laptop camera streaming with QR pairing, plus standalone laptop webcam mode.
- **Recharts** and activity heatmaps for recorded activity.
- **Gemini** via `@google/genai` for medical-document text extraction, under clinician control.

### 7.1 Device modes

**Two-device:** Laptop displays QR/AR HUD; patient opens `/connect` on a phone, scans QR and sends camera video over WebRTC; laptop receives the stream and performs browser-based pose estimation.  
**Solo:** Laptop uses its own camera and passes that stream into the same tracking system.

Video is processed locally in the browser with a peer-to-peer transmission design; cloud services receive session summaries and required clinical records, not raw continuous exercise footage. Any third-party peer signalling infrastructure and AI processing of uploaded document contents must be accurately described in the privacy notice; no absolute privacy or zero-server claims are made beyond verified behavior.

### 7.2 Session lifecycle

1. Authenticate and resolve an active patient prescription.
2. Choose an **assigned** exercise/session target.
3. Pre-session symptoms/pain check-in and appropriate warning.
4. Start webcam or phone-paired video.
5. Show skeleton overlay, live rep count, joint angles, movement state and configured warnings.
6. Patient finishes or stops session; prompt for post-session pain rating, any concerns and a session summary.
7. Submit and store one authoritative session record at completion. Server validates patient, assignment, exercise and payload; safeguards against duplicates and invalid submissions.
8. Update adherence statistics and review flags, accessible by authorized clinician.

### 7.3 Existing domain telemetry

Session measurements include rep counts, duration, maximum observed angle, encountered form warnings, completed time, pain score, inferred set count, reps per minute and pace category. Existing XP, levels and streaks may remain as a presentation layer pending later product review; they must not distort clinical metrics or medical recommendations.

### 7.4 Performance and reliability

Respect missing landmarks, camera occlusion, low confidence, device rotation, connectivity interruptions, resumed sessions and idempotent saves. The browser and peer connection are not equivalent to a guaranteed medical-grade measurement system. Validate repeat counting with known manual reference cases under controlled conditions.

## 8. AI-assisted clinical document handling

### 8.1 Medical document library

Patients and authorized clinicians upload PDF and supported image files into **private** per-patient storage. Metadata includes document type, uploader, patient owner, timestamps, file identity, processing/review status and optional clinician notes. Downloads require authorized access and short-lived signed URLs or equivalent server-mediated delivery. Enforce file type, size and input validation, and a retention/deletion policy.

### 8.2 Gemini responsibilities

- Extract readable document text and structured document facts where present.
- Identify explicit exercise names/requirements written in a clinician's notes or prescription.
- Match only high-confidence, clearly stated exercise names against approved catalog entries.
- Label uncertain or unmatched names for manual clinician reconciliation.
- Display a patient-friendly explanation only when grounded in the submitted document, as informational text rather than a diagnosis.
- Show provenance and confidence/uncertainty, and offer clinician confirmation before connecting extracted items to a treatment program.

### 8.3 Explicit prohibitions

Gemini may **not** generate exercises absent from the document, select alternative exercises based solely on affected body part, infer a safe number of sets/reps, determine treatment appropriateness, autonomously activate a care plan, interpret an X-ray as a diagnosis or override a clinician prescription. The source-matching algorithm must not present body-part-only matches as clinical recommendations.

### 8.4 Processing and consent

Medical data sent to third-party AI processing requires appropriate disclosure, consent controls and minimization. The persistent medical document library and AI processing pipeline are separate: storing a document in a private bucket does not automatically authorize sending it to an AI provider. Use configuration, auditability and explicit UX notices.

## 9. Monitoring, progress metrics and clinical review

### 9.1 Adherence

`adherence_rate = completed_scheduled_sessions / scheduled_sessions × 100`, computed for a defined window. Exclude or clearly classify cancelled, not-yet-due and clinician-paused sessions. Completion means a recorded session satisfies the selected completion policy; it is not a claim of proper clinical execution.

### 9.2 Performance indicators

- Prescribed vs performed repetitions and sets.
- Session frequency and missed dates.
- Total duration and pace.
- Valid comparable joint-angle trends.
- Frequency and types of configured form-rule warnings.
- Pre- and post-session pain scores and reported problems.
- Prescription changes over time.

### 9.3 Clinician review workflow

The doctor dashboard prioritizes patient-reported concerns, session interruptions, significant changes in pain score, repeat form issues, new file uploads and missing scheduled sessions. Each item has source, timestamp, patient, severity label, review status and clinician acknowledgment. Thresholds are configurable **review triggers**, not autonomous diagnoses or treatment rules.

## 10. Safety workflow (simulation MVP)

### 10.1 Session safety

Patients can select **Stop / Report a Problem** during exercise. The interface pauses tracking, allows the patient to report pain or symptoms, and displays guidance not to continue painful movement. For serious symptoms, display clear instructions to seek appropriate immediate local assistance. Do not suggest the platform itself is continuously medically supervised.

### 10.2 Alert simulation

- **Information:** minor form warning shown in HUD.
- **Caution:** patient reports worsening pain or needs clinical review; create a simulated clinician inbox notification.
- **Urgent:** patient selects an emergency/urgent-help action; stop the session and show simulated escalation to clinician and listed guardian, with timestamps and mock statuses.

All automatic outbound calls, ambulance dispatches and real emergency notifications are **excluded from the MVP**. The demo must clearly distinguish simulation from a real emergency-service integration. Guardian contact data is private and not automatically given access to the patient's health records.

## 11. Data model and ownership

### 11.1 Core entities

| Entity/table | Key data and role |
|---|---|
| `profiles` | Auth-linked person profile and existing non-clinical user stats. |
| `clinics` | Single-clinic identity, settings and administrative owner. |
| `clinic_memberships` | Account-to-clinic role and membership status. |
| `clinic_invitation_codes` | Single-use, expiring clinic patient activation codes and redemption audit. |
| `patient_profiles` | Patient-specific clinical/admin data and care status. |
| `patient_care_teams` | Authorized clinician-to-patient assignments. |
| `exercises` | Approved catalog with CV configuration and tutorial media. |
| `treatment_programs` | Clinician-owned patient treatment plan. |
| `program_exercises` | Exercise-specific prescribed targets and schedules. |
| `program_versions` | Change history of prescription targets. |
| `sessions` | Immutable-ish completed session summary and assignment linkage. |
| `pain_checkins` | Self-reported pain/symptoms tied to session where relevant. |
| `medical_documents` | Private file metadata and review state. |
| `clinical_notes` | Authorized clinician comments and notes. |
| `patient_alerts` | Review and simulation alert inbox. |
| `audit_logs` | Sensitive access and modification events. |

Actual table choices, columns, migrations and security policies must be confirmed against source before editing the database. Historical sessions and existing user records are preserved. Clinical tenancy and care-team authorization apply to every read/write API and database policy.

### 11.2 Critical constraints

- Never trust a browser-submitted `doctor_id`, role, clinic ID or active-membership assertion.
- A session must link to an authorized patient and, in clinical mode, an authorized assigned exercise.
- A patient cannot read another patient's notes, records or sessions.
- A clinician cannot access unassigned patient records merely by knowing a UUID.
- Patient-created clinical notes cannot impersonate doctor-authored notes.
- Changing prescriptions does not rewrite historical records.
- Invitation codes cannot create privileged clinician/admin accounts.
- Private file paths and signed URLs must never be treated as public durable links.

## 12. Reference backend and API responsibilities

Existing documented endpoints:

- `POST /api/sessions` — validated end-of-session telemetry persistence and server-side statistics.
- `POST /api/parse-report` — Gemini document extraction, adapted to read-only/clinician-review semantics.
- `GET /api/calendar` — activity aggregation.

Target responsibilities (exact paths chosen only after auditing current routes):

- Session-aware role, patient/clinic membership resolution and authorization.
- Invite issuance, code redemption, status queries and expiry/revocation.
- Clinician patient-directory read and authorized patient access.
- Treatment program draft/create/update/publish/version/list.
- Patient assigned-care-plan retrieval and authorization-enforced session start/save.
- Clinician analytics aggregation and audit-aware clinical notes.
- Private document upload, listing and secure retrieval.
- AI extraction result review and confirmation.
- Simulated alert creation, acknowledgement and review.

All mutations are validated on the server using the authenticated user. Handle duplicate submissions, concurrent membership activation, partial failures, invalid assignments and expired/revoked codes.

## 13. UI/UX design system

**Chosen direction: Clinical Minimal.** A calm, clean, accessible healthcare interface with restrained use of color, clear hierarchy, meaningful whitespace, predictable navigation and emphasis on readability. The visual language remains consistent between the doctor portal, patient dashboard, medical documents and the AR session wrapper. The tracking canvas stays legible and is not replaced by decorative elements.

Doctor overview priorities: actionable metrics, patient search, review queue and clinician workflow. Patient priorities: today’s prescribed activity, safe start, instructions and progress. Design must work on desktop/tablet/mobile; ensure touch targets around 44px, keyboard navigation, adequate contrast, reduced-motion support, correct loading/error states, and avoidance of clipping and scrolling traps. Reuse existing Tailwind tokens and accessible component primitives.

Existing gamification presentation is a **deferred design decision**. Preserve existing streaks, XP and levels unless a separately approved task changes them; do not frame them as clinical endpoints.

## 14. Source-code reference map

The pre-existing architecture context identifies these paths as reference points for repository verification:

| Concern | Reference path |
|---|---|
| Current database model and policies | `supabase/schema.sql` |
| Auth and route guard | `src/middleware.ts`, `src/lib/supabase/middleware.ts` |
| Login | `src/app/login/page.tsx`, `src/components/auth/login-form.tsx` |
| Patient dashboard | `src/app/dashboard/page.tsx` |
| Exercise execution | `src/app/session/page.tsx` |
| Phone pairing | `src/app/connect/page.tsx`, `src/lib/peer/use-peer-host.ts`, `src/lib/peer/use-peer-client.ts` |
| Webcam mode | `src/lib/peer/use-local-camera.ts` |
| MediaPipe and HUD | `src/components/session/video-canvas.tsx`, `src/lib/mediapipe/pose-landmarker.ts` |
| Tracking | `src/lib/fsm/rep-counter.ts`, `src/lib/geometry/angles.ts`, `src/lib/filters/one-euro-filter.ts` |
| Live state | `src/store/session-store.ts` |
| Exercise catalog | `src/config/exercises.ts`, `src/lib/supabase/exercises.ts`, `src/lib/supabase/exercises-server.ts` |
| Session save | `src/app/api/sessions/route.ts` |
| Report AI | `src/app/api/parse-report/route.ts`, `src/lib/gemini/report-parser.ts`, `src/lib/gemini/exercise-matcher.ts` |
| Patient history | `src/app/profile/page.tsx`, `src/lib/supabase/session-stats.ts` |
| Tests | `__tests__/rep-counter.qa.test.ts`, `__tests__/streak.qa.test.ts`, `__tests__/xp.qa.test.ts` |

Paths are historical source references and must be checked in the real repository before editing. New modules should follow the actual conventions found by audit.

## 15. End-to-end acceptance criteria

1. A clinician/admin with the correct clinic role can access the clinic dashboard; an ordinary patient cannot access it.
2. A patient can register, redeem a valid single-use invitation code and become an active member of the intended clinic.
3. Invalid, expired, reused and revoked activation codes cannot activate membership.
4. An authorized clinician can assign a care program using supported exercises and set patient-specific targets.
5. The patient sees only assigned exercises, and direct URL/API manipulation cannot launch or save an unassigned clinical exercise.
6. Smartphone QR pairing and laptop webcam mode still feed the same pose tracking and rep-counting pipeline.
7. Completing a session records an authorized, prescription-linked summary exactly once for each intended submission.
8. The clinician can compare prescribed and recorded activity, view pain scores and inspect form-warning summaries.
9. A patient can upload a sample medical record; only the patient and authorized clinician can access it.
10. AI extracts only document-grounded information, shows uncertainty and requires clinician approval before any match becomes a prescription.
11. A mock urgent alert visibly enters the clinician's simulated review workflow; no real emergency call occurs.
12. Existing historical sessions, catalog exercise identifiers and camera functionality remain intact.
13. User-performed live verification demonstrates registration → activation → prescription → AR exercise → stored result → clinician review.
14. The system works for one clinic with multiple distinct authorized patient accounts and correctly enforces data isolation.

## 16. Implementation sequence and responsibility model

### Development milestones

**M1 — Access foundation:** Real-repository architecture audit; clinic role/identity model; activation-code design; data permissions and role-aware entry.  
**M2 — Doctor workflow:** Clinician dashboard, patient directory, enrollment, patient detail, prescribed-plan builder.  
**M3 — Patient exercise linkage:** Assigned-only care plan, session authorization, assignment-linked session persistence.  
**M4 — Clinical monitoring:** Adherence measures, prescription-vs-actual comparison, pain and form trends, clinician notes.  
**M5 — Documents and AI:** Private record storage, safe extraction, catalog matching, doctor approval.  
**M6 — Simulated alerts:** Patient issue reporting, stop safety controls, clinician review queue, mock escalation.  
**M7 — Clinical Minimal visual pass:** Design after functional behavior is verified and visual requirements are approved.  
**M8 — Validation and presentation:** Tests, clinic isolation, demonstration script, diagrams, metrics and report handoff.

### Engineering division of responsibilities

- **ChatGPT:** Product specification, architecture, scoped prompts, implementation sequencing, review of code-level reports and user-provided verification results.
- **Antigravity:** Repository investigation, approved file changes, command-line code checks and factual reports, under the separate Global Engineering Rules.
- **User:** Live dev-server/browser testing, screenshots, Supabase dashboard review, SQL application, deployment and final acceptance.

ChatGPT and Antigravity do not autonomously operate the application server, browser, production site or live database.

## 17. Suggested project/report vocabulary

**Project title:** *AI Physio: An AR-Assisted Intelligent Rehabilitation Monitoring and Clinic Management Platform*.

**Problem statement:** Home-based physiotherapy lacks consistent clinician visibility into exercise adherence, execution observations, pain responses and accessible patient records between appointments.

**Proposed solution:** A clinician-directed, camera-assisted rehabilitation platform connecting exercise prescriptions, patient execution, cloud-based progress reports, medical-file access and clinician-supervised AI document interpretation.

**Core modules:** Clinic onboarding/authentication; clinician dashboard; patient management; exercise catalog and prescriptions; AR movement tracking; clinical progress analytics; secure medical records; AI document extraction; simulated safety alerts.

**Methodology:** Authenticated clinic workflow → clinician prescription → patient AR session → validated telemetry persistence → clinical review and plan adjustment.

**Technical differentiators:** Browser-based MediaPipe pose estimation, phone-camera WebRTC pairing, finite-state rep counting, clinician-controlled prescriptions, private records, strict authorization and constrained read-only AI extraction.

**Evaluation:** Test rep-count agreement with manually counted test sequences, input validation, case-based warning performance, assignment enforcement, authorization isolation, successful data synchronization and complete end-to-end workflow. Do not claim statistically validated treatment efficacy from a demonstration.

---

**Canonical planning principle:** This file expresses the single final product concept for documentation and team communication. The separate engineering audit is the source of truth for what the current code actually does. No implementation task may be inferred as authorized merely because a feature appears in this specification.
