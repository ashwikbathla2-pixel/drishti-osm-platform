# System architecture

## System boundary

ScanDock begins when an operator places an answer book under the cameras and
ends when the OSM ingest service accepts a signed, quality-gated capture
bundle. Evaluation, AI marking and result publication remain software
responsibilities.

```mermaid
flowchart LR
    O["Operator<br/>book + pedal"] --> P["Capture platen<br/>fiducials + page guides"]
    P --> C0["Left IMX477<br/>A4 page"]
    P --> C1["Right IMX477<br/>A4 page"]
    P --> T0["Left 8x8<br/>flatness head"]
    P --> T1["Right 8x8<br/>flatness head"]
    L["Four crossed-polarized<br/>LED bars"] --> P

    C0 --> CM5["CM5 + official IO board<br/>raw capture, fusion, QC"]
    C1 --> CM5
    T0 --> MCU["Capture Controller PCB<br/>STM32G0B1"]
    T1 --> MCU
    O --> MCU
    MCU --> L
    MCU --> SE["ATECC608C<br/>device key + counters"]
    CM5 <-->|"SPI + GPIO"| MCU
    CM5 --> B["Immutable capture bundle<br/>images + manifest + signature"]
    B --> Q["Drishti OSM ingest<br/>accept / quarantine"]
```

## Why two boards

The official CM5 IO Board already implements the high-risk interfaces:
dual 22-pin MIPI camera connectors, GbE, USB and CM5 power sequencing. The
custom controller handles low-speed, scanner-specific circuitry. V0.1 does
not re-route MIPI, PCIe, USB 3 or Ethernet.

This split keeps the first prototype:

- electrically reviewable;
- repairable with readily available modules;
- replaceable if the compute module changes;
- honest about what has and has not received high-speed validation.

## Capture transaction

1. The operator places an answer book against two fixed platen datums.
2. The MCU verifies lid/page presence, pedal release, temperature and sensor
   health. LED outputs remain hard-disabled on any interlock fault.
3. CM5 locks exposure, gain, white balance and focus to the current calibration
   profile, then arms both cameras.
4. CM5 sends `CAPTURE_ARM` with a random 128-bit transaction nonce.
5. The MCU samples the two 8x8 height maps and reports whether the page surface
   is within the calibrated flatness envelope.
6. The MCU emits three deterministic lighting phases:
   `LEFT_BIAS`, `RIGHT_BIAS`, `ALL_REFERENCE`. CM5 acquires both cameras in
   every phase.
7. CM5 detects page boundaries and fiducials, computes blur, clipping,
   saturation, glare and page-identity metrics, and fuses the archival image.
8. CM5 builds a canonical manifest containing image hashes, the nonce, camera
   and calibration IDs, exposure telemetry, flatness maps, sequence counter,
   UTC timestamp and quality decision.
9. ATECC608C signs the manifest digest. The private key never leaves the secure
   element.
10. A bundle is either accepted by OSM ingest or quarantined with explicit
    machine-readable reasons. A rescan creates a new revision; it never
    replaces the original.

## Trust boundary

The hardware signature proves that a particular provisioned device signed a
particular byte sequence. It does **not** prove by itself that the photographed
paper was genuine or that host software was uncompromised. The full assurance
case also requires:

- signed CM5 and MCU firmware;
- a locked device configuration;
- protected provisioning;
- operator authentication;
- calibration records;
- tamper-evident enclosure and audit inspections;
- server-side certificate revocation and monotonic-sequence checks.

## Failure behaviour

| Failure | Hardware behaviour | OSM behaviour |
| --- | --- | --- |
| Lid/interlock opens | LED gate drops asynchronously | active capture is invalid |
| MCU watchdog expires | LED gate drops; MCU resets | transaction is abandoned |
| One camera misses a phase | phase sequence stops | bundle quarantined |
| Flatness sensor unavailable | capture may continue only in service mode | mandatory human QC |
| Secure element unavailable | images may be held locally | ingest refuses unsigned bundle |
| Network unavailable | encrypted local queue | no loss or overwrite |
| Rescan requested | new sequence and revision ID | both versions retained |

