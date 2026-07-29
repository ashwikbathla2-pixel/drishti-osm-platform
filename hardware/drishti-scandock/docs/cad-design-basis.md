# Design Basis — Proposed, Not Yet Approved

This document separates the desired ScanDock architecture from actual circuit
decisions. Every item marked **TBD** must be resolved before schematic capture.

## Proposed functional partition

1. **Protected power entry**
   - Main DC input, fuse/eFuse, reverse-polarity and surge protection.
   - Dedicated, measured 5 V CM5 rail.
   - Separately switched camera, illumination, and transport rails.
   - **TBD:** input voltage, peak LED load, motor load, hold-up requirement,
     grounding strategy, and whether the motor stage is on a separate PCB.

2. **Compute Module 5 core**
   - Two approved 100-pin board-to-board connectors.
   - CM5 boot/recovery, power-button, activity, watchdog, and service header.
   - Antenna keep-out and mechanical retention follow the current CM5 drawing.
   - **TBD:** CM5 variant, eMMC size, wireless policy, cooling solution, and
     allowed module stacking height.

3. **Image acquisition**
   - Prefer direct MIPI CSI-2 for one or two area-scan camera heads.
   - Put ESD protection at every externally accessible FFC/camera connector.
   - Include camera reset/power sequencing and a hardware capture-sync signal.
   - **TBD:** dual area cameras versus line-scan CIS, sensor module, FFC length,
     lane count, clock rate, connector orientation, and optical working distance.

4. **Deterministic motion and illumination**
   - A real-time MCU owns encoder sampling, paper sensors, interlocks, step timing,
     and strobe timing; Linux sends high-level commands.
   - Isolate high-current motor/LED switching from MIPI and CM5 supplies.
   - Provide independent diffuse and raking-light channels so folds, erasures,
     pasted slips, embossing, and low-contrast writing can be captured.
   - **TBD:** MCU family, encoder resolution, motor/driver, LED current, PWM/strobe
     rate, thermal cutoff, and external-driver interface.

5. **Paper-path evidence**
   - Entry/exit, cover-open, double-feed or thickness, jam, and encoder sensors.
   - Hardware timestamps bind sensor state and exposure position.
   - Sensor data accompanies every page image so software can distinguish a
     true blank page from a missed feed or failed exposure.

6. **Integrity and service**
   - Hardware identity, secure-boot/provisioning path, protected debug access,
     tamper input, and monotonic capture/session counter.
   - Board temperature, rail telemetry, brownout log, test points, and loopback
     or fixture access for manufacturing tests.
   - **TBD:** secure element/TPM choice, threat model, key-injection process,
     service authorization, and required audit retention.

## Why this can stand apart from phone and office-printer scanning

The differentiation is not raw megapixels. It is a controlled capture process:

- fixed geometry and calibrated lighting;
- encoder-synchronised exposure and two-sided capture;
- double-feed, jam, missing-page, and cover-open evidence;
- deterministic scan-quality gating before a booklet leaves the station;
- source-device attestation and a hash-linked page manifest;
- revision-aware rescans that preserve the original evidence.

These are targets for the complete hardware/software system, not capabilities
of this empty KiCad scaffold.

## Layout basis

- Start from the official CM5IO symbol, footprint, pin mapping, connector data,
  antenna keep-out, and power guidance.
- Four layers are only a baseline. Select four versus six layers after the
  camera, USB/Ethernet, board size, and fabricator stack-up are fixed.
- Define impedance from the selected fabricator's field-solver result. Do not
  copy the CM5IO reference trace widths onto a different stack-up.
- Keep MIPI lanes short, coupled, continuous over an unbroken reference plane,
  and away from switch nodes, motor phases, strobes, and board edges.
- Review power integrity, return-current paths, thermal rise, ESD paths, and
  connector mechanical loads before placement freeze.

