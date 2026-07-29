# Drishti OSM — UI/UX Handoff

Research and product-plan cut-off: 29 July 2026.

## Start here

Drishti is a human-controlled On-Screen Marking platform for scanned answer books. Its boundary is:

`scan → evaluate → verify → moderate → finalize → re-evaluate`

The public promise is:

> **Every mark traceable to evidence.**

Do not position the product as autonomous AI marking. The evaluator locks a decision first. Two independent AI readers may then provide cited evidence. Any collision, abstention or material disagreement goes to an authorized human.

## Run the current application

The working application is split into:

- `frontend/` — React application and all public/product interfaces.
- `backend/` — FastAPI services, OSM workflows and dual-model evidence readers.
- `hardware/` — Capture-device and PCB planning work.

Typical local start:

```powershell
# Terminal 1
cd backend
python -m uvicorn server:app --reload --port 8000

# Terminal 2
cd frontend
npm install
npm start
```

Never commit a real `.env` file or API key. Use the checked-in `.env.example` only.

## Current product modules

These are already represented in the current build and should be refined, not redesigned as unrelated products:

1. **ScriptDNA + AnswerMap** — page completeness, fingerprinting, revisions and question-region mapping.
2. **Blind Evidence Twin** — human-first mark lock followed by evidence-cited AI review.
3. **MarkerGuard** — calibration, hidden seeds, drift signals and targeted back-reading.
4. **Risk Moderation** — reason-ranked focused checks and blind second marking.
5. **Rubric Time Machine** — marking-scheme versions, impact analysis and blind re-review.
6. **Candidate Passport** — watermarked answer-book evidence and question-specific appeals.

Primary UI locations:

- Landing experience: `frontend/src/pages/Landing.jsx`
- Scan Intelligence: `frontend/src/pages/ScanIntake.jsx`
- Evaluation workspace: `frontend/src/pages/Marking.jsx`
- MarkerGuard: `frontend/src/pages/Guardian.jsx`
- Moderation Studio: `frontend/src/pages/Moderation.jsx`
- Rubric Lab: `frontend/src/pages/RubricLab.jsx`
- Candidate Passport: `frontend/src/pages/CandidatePassport.jsx`
- Navigation and roles: `frontend/src/components/AppShell.jsx`
- Global visual system: `frontend/src/index.css` and `frontend/src/App.css`

## Six next P0 features

### 1. Exception Command Center

One risk-ranked queue for scan defects, evaluator drift, model collisions, rubric impacts, incidents and appeals.

Every case must show:

- Why it was selected.
- Severity and SLA.
- Evidence affected.
- Current owner.
- Permitted next actions.
- Complete before/after decision history.

### 2. CaptureProof

Create a signed capture receipt binding:

- Scan-station and device identity.
- Calibration status.
- Operator and capture time.
- Page fingerprints.
- Image-quality checks.
- Rescan reason and revision lineage.

This becomes the software contract for the future scanner/PCB.

### 3. Examiner Passport + Conflict Firewall

Before allocation, verify:

- Subject and teaching eligibility.
- Medium/language.
- Calibration validity.
- Approved role and current workload.
- School, region or other declared conflicts.
- Recusal without exposing candidate identity.

### 4. Evidence API + Procurement Pack

Provide downloadable, signed evidence for government procurement:

- Audit-event export.
- SBOM and AIBOM.
- Data-flow and retention map.
- Model/rubric benchmark summary.
- Accessibility and security evidence.
- RTO/RPO and incident runbook.
- Open-format records and exit/escrow package.

### 5. Model Registry + Shadow Release

Every AI read must pin:

- Provider and model version.
- Prompt/policy version.
- Adapter/configuration hash.
- Rubric version.
- Release approval.

New releases run in shadow mode before approval and support immediate rollback and a kill switch.

### 6. Offline Marking Capsule

Design for CBSE's documented 2 Mbps operating floor:

- Encrypted, device-bound work packets.
- Progressive and resumable page loading.
- Autosave with visible sync state.
- Time-boxed offline access.
- Append-only local audit queue.
- Conflict-safe merge after reconnection.

## Public website information architecture

1. **Home** — mission, verified scale facts and one safe synthetic demo.
2. **OSM Lifecycle** — scan-to-appeal flow with evidence and failure states.
3. **Integrity Engine** — ScriptDNA, MarkerGuard, moderation and rubric lineage.
4. **Human + Two-Model Council** — evaluator lock, checker, verifier and human collision resolution.
5. **CaptureProof / ScanDock** — technical cutaway and calibration/capture receipt.
6. **Trust Center** — IP, privacy, security, accessibility, assurance and procurement evidence.
7. **Proof Lab** — deterministic synthetic scripts and a seven-minute guided scenario.
8. **Buyer Paths** — Board, Controller, Head Examiner, evaluator and candidate outcomes.
9. **Pilot & Procurement** — 90-day pilot, acceptance gates and RFP pack.
10. **Candidate Passport** — separate authenticated evidence and appeal experience.

## Visual direction

Use an evidence-led editorial/brutalist system with restrained glass:

- Trust navy: `#0F172A`
- Institutional blue: `#1E3A8A`
- Accessible gold: `#A16207`
- Paper background: `#F8FAFC`
- Ink: `#020617`
- Border: `#E2E8F0`

Typography:

- Marketing/editorial headings: Newsreader or EB Garamond.
- Product and long-form copy: Source Sans 3.
- Evidence labels, hashes and audit metadata: JetBrains Mono.

The cursor-reactive WebGL dither belongs only on the loader/landing experience. Supply a static poster, reduced-motion mode and low-power fallback. Product pages must remain fast, accessible and operationally calm.

Motion guidance:

- Most transitions: 150–300 ms.
- Never delay critical marking actions for animation.
- Always expose loading, saved, offline and error states.
- Avoid scroll-jacking and decorative autoplay.

## Image brief

Use original, licensed, consented or clearly synthetic material only:

1. A real scan station photographed with releases.
2. A CaptureProof/ScanDock technical cutaway.
3. Blur, glare, crop and clean-scan comparisons using synthetic answer sheets.
4. A ScriptDNA page-revision chain.
5. An evaluator at a realistic workstation.
6. A watermarked Candidate Passport evidence packet.

All demo screenshots must visibly say **SYNTHETIC DEMO DATA** until real pilot permission exists. Do not fabricate CBSE logos, clients, awards, certifications, testimonials or performance statistics.

## Claims system

Every quantitative or capability claim receives one visible label:

- **Verified fact**
- **Measured demo**
- **Pilot target**
- **Design intent**

Never claim:

- “100% accurate.”
- “AI replaces the examiner.”
- A model literally has “40 years of experience.”
- A capability is unique merely because it was not found on a competitor's public page.

## Non-negotiable interaction rules

- AI never uploads the final mark.
- Human decisions remain blind to AI until locked.
- AI must cite a page region and rubric criterion or abstain.
- Missing or unreadable evidence blocks unsafe progression.
- A rescan creates a revision; it never silently replaces evidence.
- Consequential actions retain actor, timestamp, before/after values and versions.
- Candidate views never reveal evaluator identity or another candidate's information.
- Keyboard, screen-reader, contrast, zoom/reflow and reduced-motion paths are first-class.

## Seven-minute demo story

1. A scan arrives with one duplicated or blurred page.
2. ScriptDNA blocks allocation and CaptureProof records the correction.
3. Examiner Passport approves a conflict-free evaluator.
4. The evaluator locks a mark before any AI output appears.
5. Checker and verifier disagree or one abstains.
6. The case enters the Exception Command Center with visible reasons.
7. A Head Examiner resolves it against the pinned rubric.
8. A rubric clarification reopens only affected responses.
9. The candidate receives a watermarked evidence packet.

The complete demo must reset deterministically and work without a live model.

## Key official research anchors

- [CBSE introduction of Class XII OSM, 2026](https://www.cbse.gov.in/cbsenew/documents/OSM_Class%20XII_09022026.pdf)
- [CBSE scanned-answer-book verification issues](https://www.cbse.gov.in/cbsenew/documents/Press_Release_Verification_02062026.pdf)
- [PIB: approximately 98 lakh answer books and 40 crore scanned pages](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2266366&lang=2&reg=48)
- [GIGW 3.0 and WCAG 2.1 AA direction](https://guidelines.india.gov.in/new-features-of-gigw-3-0/)
- [CERT-In incident and log-retention directions](https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf)

