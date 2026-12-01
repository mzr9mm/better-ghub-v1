# Contributing

Fork, branch, open a pull request against `main`. It is merged when the GitHub checks pass **and** the hardware checks below are filled in, because the automatic tests never touch a device.

## Rules

- Nothing that works on the G915 or the MX Master 3 may change behaviour. Ask the device which features it has (HID++ feature lookup) before testing for a model name.
- Never write to a device's permanent memory without a backup and a question first.
- Do not copy code from GPL projects (Solaar, logiops and others); this project is MIT. Reading them to learn the protocol is fine. Do not add Logitech's images.
- Commit nothing from `%APPDATA%\Better G-Hub`.

## Checks

```bash
cd app/ui && npm ci && npm run build
cd .. && cargo test --lib && cargo build
```

## Adding the MX Master 3S

The mouse driver is `app/src/mx3.rs`. It already opens the Bolt receiver (`C548`) and accepts any device that has the thumb wheel (`2150`) and DPI (`2201`) features. Nothing below has been confirmed on a 3S; measure it on yours.

1. Quit Options+ and Better G-Hub. Connect through the **Bolt receiver**. Bluetooth needs a new transport in `hid.rs` / `hidpp.rs` and belongs in a separate pull request.
2. From `app`, run `cargo run --bin bghub-cli -- mouse`. It sets DPI 1000 and some diverts, then puts DPI and wheel mode back. `BGHUB_TRACE=1` prints the raw traffic. Do not use `info`: it requires the keyboard.
3. Check these places:

| What | Where | Why |
|---|---|---|
| DPI limit | `mx3.rs` `set_dpi`, `config.rs` `sanitize`, sliders and steps in `App.tsx` and `controls.tsx` | Fixed at 200-4000. Read the range from the device instead of raising it for everyone |
| SmartShift | `mx3.rs` `wheel_mode`, `set_wheel_mode` | Falls back to `2111` when `2110` is missing; the fallback is untested |
| Battery | `mx3.rs` `battery`, `engine.rs` `on_mouse` | `1004` is read on connect, but its change events are not handled (only `1000`) |
| Buttons | `mx3.rs` `BUTTONS` | Control ids `52 53 56 C3 C4`; compare with what the 3S lists in `1B04` |
| Thumb wheel | `mx3.rs` `connect` | Step size is computed from the device's own answer |
| Name on screen | `App.tsx`, `Mouse.tsx` | "MX Master 3" is written in; the real name is already in the device state |

Settings must stay readable by both mice: new fields need a default (`#[serde(default)]`).

## Hardware checks for the pull request

Paste this with a result per line, checked against the Activity log in Settings rather than by feel:

```
Mouse / receiver / firmware:
[ ] Connects, name and battery are right
[ ] Each DPI value set is the value read back
[ ] Ratchet, free spin, SmartShift and its force
[ ] Main wheel reverse
[ ] Thumb wheel: smooth, notched, volume, custom, native
[ ] Each button: default, remapped, disabled
[ ] Gesture button: tap and four directions
[ ] Sleep and wake: settings come back
[ ] Unplug and replug the receiver
[ ] Quit hands the mouse back (buttons work as normal)
[ ] MX Master 3 and G915 retested by the maintainer
```
