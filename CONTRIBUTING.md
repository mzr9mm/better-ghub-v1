# Contributing

**The mission:** one app that takes control of the keyboards and mice most people use and lets them customise everything, with **no login, no telemetry and no background services**. Every contribution has to keep that promise: nothing that needs an account, nothing that sends data anywhere, no service or helper that keeps running after the app quits.

Better G-Hub supports the devices its contributors own. If you have a keyboard or mouse that is not supported yet, you can add it, and an AI coding assistant can do most of the work with you. **Claude Opus 5.5 in Claude Code is recommended**; any assistant that can read a repository, run commands and edit files will do.

You do not need to know Git well. The steps below are the whole process.

## How a contribution gets in

```
your GitHub account                     the main repo (mzr9mm/better-ghub-v1)
  fork  ──── branch ──── commits ──── pull request ──── review ──── merge into main
```

1. **Fork** the repo: the Fork button on GitHub makes your own copy.
2. **Clone** your fork and make a **branch** named after the device:
   ```bash
   git clone https://github.com/<you>/better-ghub-v1
   cd better-ghub-v1
   git checkout -b add-g915-tkl
   ```
3. Do the work, with the assistant (next section). Commit as you go.
4. **Push** the branch to your fork and open a **pull request** against `main`:
   ```bash
   git push -u origin add-g915-tkl
   ```
   GitHub shows a "Compare & pull request" button. The pull request form has a checklist; fill it in.
5. The maintainer reviews it, may ask for changes (push more commits to the same branch, and the pull request updates itself), then merges it.

One device per pull request. Keep it small: a pull request that only adds a keyboard is quick to review; one that also restyles the app is not.

## Adding a keyboard with an AI assistant

Install the build tools first (see Build in the README), plug the keyboard in, and quit G HUB. Then open the assistant in the repo folder and give it this, with your keyboard's name filled in:

```text
I want to add support for my Logitech <keyboard name> to Better G-Hub. Read CONTRIBUTING.md,
README.md (especially "Facts measured on this hardware"), app/src/g915.rs, app/src/layout.rs,
app/src/hidpp.rs and app/src/hid.rs first.

Then, with me at the keyboard:
1. Find its USB product id (and the receiver's, if it is wireless) and list the HID++ features it
   reports with `cargo run --bin bghub-cli -- info` (BGHUB_TRACE=1 shows raw traffic).
2. Write its layout as a new table next to KEYS in layout.rs: key ids, labels, LED zone ids
   (0x8081), scan codes and positions in key units. Ask me to press keys and confirm LED ids by
   lighting one key at a time; never guess.
3. Open it in the keyboard driver by feature lookup, not by model name where possible. Keep the
   G915 behaving exactly as it does now.
4. Do not write the keyboard's onboard memory. Do not copy code from GPL projects.
5. Run `cargo test --lib`, `cd app/ui && npm run build`, and fill in the hardware checklist with
   results I confirm on the real keyboard.
Explain each change to me before you make it, in plain language.
```

What the work usually touches:

| What | Where |
|---|---|
| Product ids | `app/src/g915.rs` (`PID_*`), `hidpp.rs` (receivers) |
| Key positions and LED ids | `app/src/layout.rs` |
| Driver differences (no G-keys, other feature numbers) | `app/src/g915.rs`, chosen by the features the device reports |
| Name on screen | `app/ui/src/App.tsx` |
| 3D model (optional) | Without one, the app builds a stand-in keyboard from the layout (see "3D models" below). If you build a model, it must be your own work (no product photos or downloaded models with unclear licences) |

### Adding a mouse

The same flow. The driver is `app/src/mx3.rs`; it accepts any mouse with the thumb wheel (`2150`) and DPI (`2201`) features. Check the DPI range, SmartShift (`2110` or `2111`), battery (`1000` or `1004`) and the button control ids (`1B04`) against what your mouse reports.

## Other brands (Razer, Corsair, SteelSeries...)

Today the engine knows exactly two devices: `engine.rs` holds a `G915` and an `Mx3`. A device that does not speak Logitech's HID++ needs that opened up first, so the work comes in this order, each step its own pull request:

1. **Device traits.** Introduce a `Keyboard` and a `Mouse` trait (connect, battery, lighting frame, keys or buttons, DPI...) with the G915 and MX Master 3 as the first implementations. Behaviour on those two must not change; say so in the pull request and the maintainer retests them.
2. **Your device's driver** in its own file (`razer.rs`, `g604.rs`...), implementing those traits. Its protocol goes in the same file. Measure it on your device; record what you learn in a "Facts measured" list like the README's.
3. **Its layout.** A keyboard needs its own key table next to the G915's in `layout.rs`, and the app picks the table of the connected keyboard.

Protocol knowledge from GPL projects (OpenRazer, Solaar, libratbag, OpenRGB) may be read to learn how a device talks, but no code may be copied: write it fresh. A vendor's own software must not be needed at runtime; quit it while testing.

## 3D models

A device without a model gets a stand-in: a plain keyboard built from its layout (lighting, clicks and callouts all work on it) or a simple mouse shape. Dev builds show the stand-ins with `?placeholder` in the address. Do not add models you did not make; the maintainer adds real models later. A real keyboard model uses the same names as the stand-in: a group per key named by its key id, a material `Cap`, a material `led_<id>` for the lit legend, and a `Deck`.

## Rules

- Keep the mission: no account, no telemetry, no background service, no network calls.
- Nothing that works on a supported device may change behaviour.
- Never write to a device's permanent memory without a backup and a question first.
- Do not copy code from GPL projects (Solaar, logiops and others); this project is MIT. Reading them to learn the protocol is fine. Do not add Logitech's images, logos or models.
- Commit nothing from `%APPDATA%\Better G-Hub` (your settings and logs).
- New settings fields need a default (`#[serde(default)]`) so older settings still load.

## Checks

```bash
cd app/ui && npm ci && npm run build
cd .. && cargo test --lib && cargo build
```

## Hardware checklist

Paste this into the pull request with a result per line, checked against the Activity log in Settings:

```
Device / connection (USB, receiver, Bluetooth) / firmware:
[ ] Connects; name, battery and firmware are right
[ ] Every key lights the right spot on screen (paint a few, compare)
[ ] Effects and brightness
[ ] G-keys and M1-M3, if it has them
[ ] Remapped and ignored keys
[ ] Sleep and wake: settings come back
[ ] Unplug and replug
[ ] Quit hands the device back (it works as normal)
[ ] Nothing left running after quit (Task Manager), no network traffic
[ ] G915 and MX Master 3 retested by the maintainer
```
