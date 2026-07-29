# Optical and mechanical specification

## Image geometry

The target is an open A3 spread made from two A4 pages. Each camera images one
210 mm × 297 mm page.

Raspberry Pi's HQ camera uses the 4056 × 3040 Sony IMX477 sensor. With the page
oriented so 4056 pixels span 297 mm:

```text
long-edge sampling  = 4056 / 297 × 25.4 = 347 pixels/inch
short-edge sampling = 3040 / 210 × 25.4 = 368 pixels/inch
```

Allowing a 7% framing margin still leaves more than 320 pixels/inch. The
mechanical design shall therefore frame no more than 318 mm on the 4056-pixel
axis and 226 mm on the 3040-pixel axis.

The official 8 mm M12 lens is the V0.1 baseline. Final mast height must be set
from measured field of view on the assembled camera/lens combination; the
nominal starting point is 320–350 mm above the page. Do not release the
mechanical drawing from nominal lens data alone.

## Camera arrangement

- Two HQ M12 cameras, sensor planes coplanar within 0.5 mm.
- Optical axes normal to the platen within 0.3 degrees.
- Left and right cameras overlap 8–12 mm at the binding gutter.
- M12 focus rings receive a mechanical lock after calibration.
- Camera brackets include pitch/yaw shims; software warping is a residual
  correction, not a substitute for alignment.
- Camera and illumination cables use separate frame channels.
- Matte-black baffles prevent each lens seeing a bare LED emitter.

The two cameras should use Raspberry Pi's supported XVS synchronization method.
Both images must carry the same transaction and phase identifiers. Synchrony
must be verified with an LED timing target before accepting the build.

## Platen and book handling

- Non-contact capture; no glass is required for the first prototype.
- A neutral-grey, non-reflective platen with two hard datums fixes book
  position.
- Replaceable fiducial strip surrounds the document zone without covering the
  answer book.
- A dark, narrow gutter bridge reduces background visibility near the binding.
- Optional low-force transparent edge fingers may hold page corners; they must
  remain outside the guaranteed writing area.
- Page-turn clearance is at least 80 mm above the highest document point.
- The operator can reach the book without crossing the illuminated region.

## Lighting

Four independently controlled high-CRI bars form two directional pairs:

| Channel | Position | Primary purpose |
| --- | --- | --- |
| `LED_L_TOP` | above-left, shallow angle | left page base exposure |
| `LED_L_SIDE` | outer-left, shallow angle | erase/fold and gutter recovery |
| `LED_R_TOP` | above-right, shallow angle | right page base exposure |
| `LED_R_SIDE` | outer-right, shallow angle | erase/fold and gutter recovery |

Requirements:

- 4000–5000 K nominal CCT;
- CRI Ra at least 95 and R9 above 80;
- flicker-free constant-current drive during each exposure;
- linear polarizing film over each light bar;
- circular polarizer on each lens, rotated for maximum cross-polarized
  rejection;
- no pixel above the archival saturation threshold in the reference target;
- LED PCB temperature below the selected emitter manufacturer's rated limit
  with 20% current margin.

The three-phase burst is:

1. `LEFT_BIAS`: left pair at calibration current, right pair at fill current.
2. `RIGHT_BIAS`: right pair at calibration current, left pair at fill current.
3. `ALL_REFERENCE`: all four at a lower reference current.

The fused archival page uses glare-aware per-pixel selection from the first two
phases. The third phase is retained as an un-fused audit reference.

## Flatness sensing

Each page has one 8 × 8 time-of-flight head aimed at the page plane. A
calibration records the empty-platen distance matrix. During capture:

- subtract the current matrix from the calibration matrix;
- reject impossible, low-signal and wraparound cells;
- fit a robust page plane;
- compute peak-to-plane height, local gradient and gutter curvature;
- fail automatic geometry approval if the configured threshold is exceeded.

V0.1 uses the sensor to gate capture quality, not to reconstruct handwriting.
Every raw distance and signal-quality matrix is preserved in the manifest.

## Calibration artefact

A durable A3 calibration sheet shall include:

- high-contrast corner and gutter fiducials;
- millimetre grid and line-pair wedges;
- neutral patches and near-white patches;
- a 24-patch colour target or traceable equivalent;
- a device-readable calibration-sheet serial;
- a matte and a glossy glare patch.

Daily quick calibration checks geometry, focus, brightness and camera
synchrony. Full calibration is required after a camera, lens, light bar,
mounting arm or controller board is replaced.

