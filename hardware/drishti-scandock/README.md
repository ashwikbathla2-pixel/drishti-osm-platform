# Drishti ScanDock

Drishti ScanDock is a contactless, dual-camera capture appliance for CBSE
On-Screen Marking. It captures an open A3 answer-book spread without cutting
the binding, proves that every page passed a deterministic quality gate, and
produces a signed capture manifest before the image enters the OSM pipeline.

This directory is a **V0.1 engineering reference design**, not released
fabrication data. The architecture, interfaces, BOM, capture sequence and
verification tooling are implementation-ready. Schematic ERC, PCB DRC,
signal-integrity review, thermal validation, EMC testing and DFM review are
explicit release gates.

## What makes it different

| Capability | Phone or office scanner | Drishti ScanDock V0.1 |
| --- | --- | --- |
| Bound answer books | manual page handling or destructive feed | open-spread, contactless capture |
| Glare and faint pencil | one uncontrolled exposure | left, right and combined polarized-light burst |
| Page geometry | software guess from one image | two 8x8 time-of-flight height maps plus fiducials |
| Missing supplement | operator memory | page identity and expected-manifest check |
| Evidence lineage | mutable image file | original plus revisions, device signature and sequence counter |
| Throughput control | touch-screen interaction | pedal capture, lid/interlock input and fixed exposure recipe |
| Network dependency | often cloud or Wi-Fi | wired Ethernet and offline queue through the CM5 |

## V0.1 architecture

- Raspberry Pi Compute Module 5 on the official CM5 IO Board.
- Two Raspberry Pi HQ M12 cameras (Sony IMX477), one per A4 page.
- Two official 8 mm M12 lenses, mechanically locked after calibration.
- Four high-CRI LED bars with crossed polarization:
  `LEFT_TOP`, `LEFT_SIDE`, `RIGHT_TOP`, `RIGHT_SIDE`.
- A custom ScanDock Capture Controller:
  - STM32G0B1 deterministic sequencing and safety state machine;
  - ATECC608C protected device key and capture-manifest signatures;
  - four TPS92513 constant-current LED channels;
  - TCA9548A segmented sensor bus;
  - two differential-I2C links for remote page-flatness heads;
  - foot pedal, lid/page presence, service, tamper and temperature inputs.
- Separate power domains in V0.1:
  - official Raspberry Pi 5 V USB-C supply for CM5 IO;
  - certified 24 V / 3 A SELV adapter for lighting;
  - protected 5 V auxiliary input for controller logic.

The MIPI camera pairs stay entirely on Raspberry Pi's validated board. The
custom PCB contains no MIPI, USB 3 or Ethernet routing. This is the fastest
credible prototype path and materially reduces first-spin signal-integrity
risk.

## Design package

- [`docs/system-architecture.md`](docs/system-architecture.md) — system blocks,
  data lineage and trust boundary.
- [`docs/optical-mechanical-spec.md`](docs/optical-mechanical-spec.md) — camera
  geometry, illumination and calibration.
- [`docs/electrical-design.md`](docs/electrical-design.md) — power tree,
  circuits and layout constraints.
- [`docs/bring-up-and-validation.md`](docs/bring-up-and-validation.md) — staged
  bring-up and acceptance tests.
- [`docs/risk-register.md`](docs/risk-register.md) — unresolved engineering
  risks and mitigations.
- [`bom/scandock-controller-bom.csv`](bom/scandock-controller-bom.csv) —
  controller-board BOM with lifecycle and source notes.
- [`interfaces/cm5-gpio-map.csv`](interfaces/cm5-gpio-map.csv) — CM5/controller
  low-speed contract.
- [`interfaces/connectors.csv`](interfaces/connectors.csv) — external connector
  pinout.
- [`interfaces/power-budget.csv`](interfaces/power-budget.csv) — design loads
  and margin.
- [`firmware/capture-protocol.md`](firmware/capture-protocol.md) — deterministic
  state machine and signed-manifest schema.
- [`tools/validate_design.py`](tools/validate_design.py) — offline consistency
  checks for the BOM, connector map and power budget.
- [`kicad/README.md`](kicad/README.md) — CAD status and release gates.
- [`reference/SOURCES.md`](reference/SOURCES.md) — primary engineering sources.

## Prototype target

| Item | Target |
| --- | --- |
| Document | open A3 spread, two A4 pages |
| Effective page sampling | at least 300 pixels/inch at the page plane |
| Capture burst | left-weighted, right-weighted, all-light reference |
| Per-spread acquisition | less than 2.5 seconds after pedal press |
| Image output | two raw frames per exposure plus fused archival images |
| Geometry gate | page-edge fit and flatness map within calibrated limits |
| Security output | SHA-256 manifest signed by the device P-256 key |
| Connectivity | wired Ethernet or encrypted offline queue |
| Wireless | not fitted in the controlled capture configuration |

## Release rule

Do not send this design to fabrication from the files in this directory. A
qualified electrical engineer must first complete the schematic in KiCad 9,
run ERC and DRC, review the four switch-mode LED loops, verify connector
pinouts against purchased parts, and approve the safety/thermal test results.
Gerbers are deliberately absent so that a draft cannot be mistaken for a
released board.

