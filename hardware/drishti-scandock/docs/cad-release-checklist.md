# Engineering Gates

Passing this checklist requires recorded evidence, not a verbal “looks good”.

## Gate 0 — requirements freeze

- [ ] Scanner mechanism and paper sizes are fixed.
- [ ] Capture choice (dual area-scan or CIS line-scan) is fixed.
- [ ] Sensor modules and FFC pinouts are frozen with manufacturer drawings.
- [ ] CM5 variant, cooling, storage, wireless policy, and antenna mode are fixed.
- [ ] Input power, motor, illumination, camera, USB, and margin loads are budgeted.
- [ ] Safety, tamper, service, and regulatory requirements are written.

## Gate 1 — schematic review

- [ ] Official CM5 symbol/pinout is imported with provenance.
- [ ] Every rail has min/typ/max load, sequence, tolerance, and decoupling analysis.
- [ ] Boot, recovery, watchdog, debug lockout, and safe shutdown are defined.
- [ ] External ports have ESD/surge protection and a discharge-current path review.
- [ ] Motor/LED faults cannot pull the CM5 rail out of specification.
- [ ] Test points and manufacturing-test interfaces are present.
- [ ] Independent peer review is complete.
- [ ] KiCad 9 ERC report has no unexplained errors or warnings.

## Gate 2 — PCB and mechanical review

- [ ] Board outline, mounting holes, keep-outs, enclosure, optics, and cable motion
      are checked in a shared mechanical assembly.
- [ ] CM5 antenna and cooler clearances match the selected module configuration.
- [ ] Fabricator-approved stack-up and controlled-impedance geometries are recorded.
- [ ] MIPI/USB/Ethernet/PCIe constraints are assigned and measured.
- [ ] Differential pairs have continuous reference planes and return paths.
- [ ] Switch nodes, motor phases, and LED currents are separated from acquisition.
- [ ] Copper current capacity and component/connector temperature rise are reviewed.
- [ ] Creepage, clearance, solder-mask slivers, annular rings, and edge clearances
      meet the fabricator and applicable safety requirements.
- [ ] KiCad 9 DRC, schematic/PCB parity, and 3D collision reviews are complete.

## Gate 3 — fabrication release

- [ ] Approved AVL/BOM includes exact manufacturer part numbers and lifecycle status.
- [ ] Footprints are checked against current manufacturer drawings, pin by pin.
- [ ] Gerbers, drill files, IPC netlist, positions, paste, assembly drawings, and BOM
      are regenerated from the tagged release.
- [ ] Gerbers are independently viewed, drill spans checked, and fab notes approved.
- [ ] CM5 connector placement is measured against the official mechanical drawing.
- [ ] Prototype quantity and rework/bring-up plan are approved.

## Gate 4 — prototype validation

- [ ] Current-limited bring-up is complete; all rails and sequences are measured.
- [ ] Brownout, power interruption, E-stop/interlock, jam, and stalled-motor tests pass.
- [ ] MIPI image errors are measured across cable, temperature, and strobe conditions.
- [ ] Thermal test covers sustained CM5 load plus maximum illumination and transport.
- [ ] ESD pre-compliance and conducted/radiated emissions pre-scan are complete.
- [ ] Calibration target confirms geometry, focus, illumination, color/contrast,
      duplex registration, and handwriting/graph readability across the full page.
- [ ] Double-feed, missing-page, blank-page, crop, blur, and rescan evidence paths pass.
- [ ] A failure-analysis log and hardware revision decision are signed off.

