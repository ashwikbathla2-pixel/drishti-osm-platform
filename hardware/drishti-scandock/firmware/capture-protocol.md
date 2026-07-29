# Capture-controller protocol

## Design goals

- Human actions cannot leave a static LED command active.
- The host cannot obtain a valid signature without completing the measured
  capture sequence.
- Every fault returns the hardware to `SAFE_OFF`.
- Repeated commands are idempotent within one transaction nonce.
- Unknown commands, stale sequence numbers and malformed payloads are rejected.

## Transport

V0.1 uses SPI0, mode 0, 4 MHz, host as controller. A frame is:

```text
magic[2]       = 0x44 0x53
version[1]     = 0x01
message_type[1]
payload_len[2] = little endian, maximum 1024
sequence[4]    = little endian
payload[n]
crc32c[4]      = header and payload
```

The electrical interrupt `MCU_IRQ_N` tells the host that a response or event is
queued. `MCU_FAULT_N` is a separate fail-safe summary and never depends on SPI
being healthy.

## State machine

```mermaid
stateDiagram-v2
    [*] --> SAFE_OFF
    SAFE_OFF --> SELF_TEST: rails valid
    SELF_TEST --> READY: tests pass
    SELF_TEST --> FAULT: test fails
    READY --> ARMED: ARM(nonce, profile)
    ARMED --> MEASURE_FLATNESS: host heartbeat valid
    MEASURE_FLATNESS --> PHASE_LEFT: geometry pass
    PHASE_LEFT --> PHASE_RIGHT: frame acknowledgement
    PHASE_RIGHT --> PHASE_ALL: frame acknowledgement
    PHASE_ALL --> SIGNABLE: frame acknowledgement
    SIGNABLE --> READY: SIGN_MANIFEST(digest)
    ARMED --> SAFE_OFF: timeout or cancel
    MEASURE_FLATNESS --> SAFE_OFF: quality fail
    PHASE_LEFT --> SAFE_OFF: timeout or interlock
    PHASE_RIGHT --> SAFE_OFF: timeout or interlock
    PHASE_ALL --> SAFE_OFF: timeout or interlock
    FAULT --> SELF_TEST: authenticated service reset
```

LED PWM can be non-zero only in a `PHASE_*` state. Every phase has a hard
deadline and must be acknowledged by the host. Any state transition not listed
above is invalid.

## Commands

| Command | Host payload | Controller response |
| --- | --- | --- |
| `GET_STATUS` | none | state, rails, temperatures, interlocks, firmware ID |
| `RUN_SELF_TEST` | challenge | signed diagnostic summary |
| `ARM` | nonce, profile ID, expected calibration ID | transaction ID or reason |
| `READ_FLATNESS` | transaction ID | two matrices and quality flags |
| `START_PHASE` | transaction ID, phase ID | actual current and timing |
| `ACK_FRAME` | phase ID, left/right image digests | next allowed phase |
| `CANCEL` | transaction ID, reason | final safe-off telemetry |
| `SIGN_MANIFEST` | canonical manifest SHA-256 | signature, device cert ID, counter |
| `GET_EVENT_LOG` | cursor, limit | hash-linked controller events |

`SIGN_MANIFEST` is accepted only in `SIGNABLE`, with the same nonce and image
digests acknowledged during the three phases.

## Canonical manifest

Use deterministic CBOR for the signed payload. Required fields:

```text
schema_version
device_certificate_id
capture_sequence
transaction_nonce
host_build_id
mcu_build_id
calibration_profile_id
calibration_sheet_serial
utc_started
monotonic_started_us
camera_left_serial
camera_right_serial
phase[] {
  phase_id
  commanded_current_ma[4]
  measured_rail_mv
  measured_rail_ma
  temperature_c[4]
  image_left_sha256
  image_right_sha256
}
flatness_left_mm[64]
flatness_right_mm[64]
flatness_quality_flags
fused_left_sha256
fused_right_sha256
quality_metrics
quality_decision
previous_revision_manifest_sha256 | null
```

Image files are not sent to the secure element. The host hashes them and the
secure element signs the canonical manifest digest. Server ingest must
recompute every image hash, validate the device certificate and reject a
capture-sequence rollback.

## Timing defaults

| Timer | V0.1 default | Failure action |
| --- | ---: | --- |
| host heartbeat | 100 ms period, 300 ms timeout | hardware LED gate off |
| armed without phase | 2 s | cancel transaction |
| maximum light phase | 250 ms | hardware LED gate off |
| frame acknowledgement | 750 ms | cancel transaction |
| full transaction | 5 s | cancel transaction |

All defaults are compile-time ceilings and remotely configurable values may
only reduce them.

