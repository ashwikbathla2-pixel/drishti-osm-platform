# Drishti ScanDock — CM5 Scanner Carrier

> **Status: architecture scaffold only. Not electrically complete, not routed,
> not ERC/DRC checked, and not safe to fabricate.**

This directory is the reproducible KiCad 9 starting point for a dedicated
answer-book scanning appliance. It deliberately contains an empty schematic
and empty four-layer board instead of pretending that an unreviewed PCB is a
finished design.

The intended product boundary is:

- Raspberry Pi Compute Module 5 as the image-processing and secure-upload host.
- Synchronous document capture, illumination, transport/encoder sensing, and
  hardware scan-quality signals.
- Motor and high-current LED power isolated from the CM5 signal/power domains.
- Deterministic page identity and scan provenance handed to Drishti OSM.

## What is here

```text
drishti-scandock/
├── drishti-scandock.kicad_pro       KiCad 9 project settings
├── drishti-scandock.kicad_sch       empty, parseable-design scaffold
├── drishti-scandock.kicad_pcb       empty four-layer board scaffold
├── drishti-scandock.kicad_sym       project-local symbol library
├── drishti-scandock.pretty/         project-local footprint library
├── sym-lib-table / fp-lib-table     relocatable local-library mappings
├── docs/DESIGN_BASIS.md             proposed functional partition and open decisions
├── CHECKLIST.md                      gates before prototype or fabrication
├── reference/cm5io-reference.json   official-source manifest and observed formats
└── scripts/validate.ps1             KiCad 9 ERC/DRC validation entry point
```

## Required tool

Install the final KiCad 9 maintenance release (9.0.9) from the official
[Windows previous-releases directory](https://downloads.kicad.org/kicad/windows/explore/stable)
and make `kicad-cli.exe` available on `PATH`.
The current machine had no KiCad installation when this scaffold was created.
The official Raspberry Pi CM5IO revision-2 source inspected for this project
was created in KiCad 9.

After KiCad is installed:

```powershell
Set-Location hardware/drishti-scandock
.\scripts\validate.ps1
```

The validation script refuses to claim success when KiCad is absent and writes
machine-readable ERC/DRC reports under `reports/`. Passing ERC and DRC is only
one gate; it does not validate impedance, thermals, signal integrity, safety,
EMC, manufacturability, or camera image quality.

## Reference-design policy

The Raspberry Pi reference archive is not copied into this repository. Its
official URL, observed structure, and SHA-256 are recorded in
`reference/cm5io-reference.json`. When importing its CM5 symbol or footprint,
preserve source attribution and verify the connector and mechanical data
against the current CM5 datasheet.

Do not reuse the reference board's trace widths as universal impedance values.
They are tied to its exact stack-up. Obtain a controlled-impedance stack-up
from the chosen PCB fabricator before routing MIPI, USB, Ethernet, or PCIe.
