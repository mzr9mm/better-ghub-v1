# Better G-Hub

**Mission: one app that takes control of the keyboards and mice most people use, and lets them customise everything, with no login, no telemetry and no background services.** Your devices, your settings, on your PC, and nothing else running or phoning home.

Today it controls the Logitech G915 keyboard and the MX Master 3 mouse without G HUB or Options+. It is built with Rust and Tauri and talks to the devices directly (HID++ 2.0 for Logitech). More devices are added by the people who own them; see [Add your keyboard or mouse](#add-your-keyboard-or-mouse).

- [Features](#features)
- [Screenshots](#screenshots)
- [Changelog](#changelog)

Unofficial. Not affiliated with, endorsed by or supported by Logitech or CCP Games. Their product names and trademarks are used only to say what this works with.

## Features

**Home**
- One card for each connected keyboard and mouse, with its battery, link (Lightspeed, Unifying, Bluetooth or cable) and the settings that matter at a glance.
- The picture follows the connected model and can be swapped by hand: G915 as a live drawing with the real key colours; MX Master 3 in Mid Grey or Graphite and MX Master 3S in Pale Grey or Graphite (read from the mouse or chosen in Settings); MX Keys S, MX Keys Mini and DeathStalker drawn from their key rows; G604 as a studio render.
- Devices that are recognised but not driven yet say so on their card ("View only").
- Release devices hands both back to their own memory; Take control picks them up again.
- The header always holds Home and each device with its link and battery, so any page is one click away; each device's sections are tabs under it.
- Dark only, no 3D: about 430 MB with WebView2, under 1% CPU, no GPU load at rest, a 10 MB exe.

**Keyboard**
- Per-key colours, painted on a live picture of the keyboard, for each of M1, M2 and M3. Battery, link, firmware and lighting rate sit under the board.
- 20 animations, including ones that answer key presses (ripple, shockwave, lightning, fireworks and more). Press effects can also be laid over any colours.
- Presets: ready-made ones, your own, favourites, and looks shared as text; previews play on hover.
- G1-G5 on three banks, and remapping of ordinary keys.
- Macro recording in the app or on the keyboard itself (MR, G-key, type, MR).
- Ignored keys per profile, such as the Windows key in games.
- Idle dimming and switch-off, with an old-TV animation.
- Onboard memory: read, back up, edit and restore the three stored profiles, preview what each plays, and send your G-key shortcuts and a lighting preset to it.
- Game mode: pick up to 16 keys and any of G1-G5 that do nothing while it is on, per profile. Start and stop it from the Game mode tab or from any key or G-key set to "Game mode on / off" (Pause, for example); that key always keeps working. While it is on, the whole keyboard is white at half strength and the turned-off keys are red. Starting revs the F row, launches a white-hot streak and explodes out of WASD; stopping waves a chequered flag.
- The keyboard's own game mode button still turns off the chosen keys by itself, but it sends nothing to the PC, so it cannot turn off G-keys or change the lighting.

**Mouse**
- A picture of the mouse with each setting in a callout beside the part it belongs to: wheel click, mode, back, forward, gesture button and thumb wheel; on Point and scroll, the pointer speed, wheel and thumb wheel.
- DPI with a slider over the range the mouse reports, SmartShift, ratchet or free spin, wheel direction.
- Thumb wheel: smooth or notched sideways scroll, Shift + scroll, zoom, volume, tabs, or your own two actions.
- The gesture button has a tap action and four directions.
- Battery, link, firmware, pointer range and the colour finish sit under the picture.

**Actions** for keys, buttons and gestures, in one picker with a single search over three lists (Commands, Keys, Macros) whose groups fold open and closed: shortcuts, macros, typed text, mouse buttons, open an app, file or link, run a PowerShell command, switch profile or bank, DPI cycle, DPI while held, wheel mode, lights on/off, game mode on/off, a native microphone mute, Teams, Zoom, Meet, Game Bar and Steam shortcuts, and F13-F19 for Discord or OBS.

**Profiles** that follow the app in front, or a locked profile (the padlock beside the profile list) that stays whatever app is in front, also after a restart.

**App**: tray, start with Windows, Bluetooth for both devices, charging shown as it happens, and an activity log.

## Screenshots

![Home: a card for each connected device](docs/screenshots/home.png)

| Another keyboard and mouse | Keyboard, Lighting |
|---|---|
| ![Home with a Razer DeathStalker (view only) and an MX Master 3S in Pale Grey](docs/screenshots/home-other.png) | ![Keyboard page: live board, device facts under it, lighting and idle cards](docs/screenshots/keyboard.png) |

| Mouse, Buttons | Action picker |
|---|---|
| ![Mouse page: callouts at each button, device strip under the picture, inspector on the right](docs/screenshots/mouse.png) | ![Action picker searching "vol" across Commands, Keys and Macros](docs/screenshots/picker.png) |

## What works with what

| Setup | Status |
|---|---|
| G915 full size, EU layout, cable, Lightspeed or Bluetooth | Tested |
| G915 full size, US layout | Should work; the Enter area on screen is wrong |
| G915 TKL, G815, G913, other keyboards | Not supported (only USB ids C33E and C541 are opened) |
| MX Master 3, Unifying receiver or Bluetooth | Tested |
| MX Master 3 or 3S, Bolt receiver | Receiver is opened and the features are looked up, **never tested** |
| MX Master 3S | Pictured in Pale Grey or Graphite; driven like the MX Master 3, **never tested** |
| G604 (Lightspeed or Bluetooth) | Recognised and pictured, **view only**: no settings yet, never tested |
| Razer DeathStalker Chroma, DeathStalker Essential, DeathStalker V2 / V2 Pro / V2 Pro TKL | Recognised over USB (vendor 1532) and pictured, **view only**: no lighting or keys yet, never tested |
| MX Keys S, MX Keys Mini | Pictures only (pick them under Picture on Home); not recognised yet |
| Linux, macOS | Not supported |

## Add your keyboard or mouse

Have a keyboard or mouse that is not listed, Logitech or any other brand? You can add it, with an AI coding assistant doing most of the work (Claude Opus 5.5 in Claude Code is recommended). [CONTRIBUTING.md](CONTRIBUTING.md) has the steps, a ready prompt to give the assistant, and the checklist to test it on your device. Fork, add it on a branch, open a pull request; no Git experience needed beyond those three steps. Not ready to do it yourself? [Open an issue](../../issues/new?template=new-device.md) with the device name.

## Before you run it

- Quit G HUB and Options+ first (the app offers to stop them). They fight over the same devices.
- **Writing the keyboard's onboard memory has not been tried on hardware.** The app backs up first and reads back, but treat it as experimental.
- Some games forbid macros or remapping. Check the rules of the game.
- Macros, key remaps and profiles need the app running. Quitting hands the devices back to their own memory.
- Builds are not signed, so Windows SmartScreen may warn.

Settings, log and backups live in `%APPDATA%\Better G-Hub`. `log.txt` starts fresh at every launch and can name controls you pressed and apps in front, so read it before posting it. `config.json` holds your macros and typed texts; do not share it.

## Build

There is no download yet; build it from source. You need Windows 10 or 11 with WebView2, a current Node.js (22 or newer), and stable Rust with `x86_64-pc-windows-gnu` and MinGW.

```bash
cd app/ui && npm ci && npm run build
cd .. && cargo test --lib && cargo build --release
```

The result is `C:\bghub2_target\release\better-ghub.exe` (the GNU linker breaks on paths with spaces). Keep `WebView2Loader.dll` from the same folder beside it.

To work on the interface without any hardware, run `npm run dev` in `app/ui`.

## Testing

**Rust** (in `app/`): `cargo test --lib` runs the unit tests: HID++ packets, lighting frames and packets, the game mode animations (every frame covers every key and ends on the lighting), onboard memory encode/decode, config upgrades and more.

To look at the game mode animations as a contact sheet without a keyboard:

```bash
SHEET=game_sheet.ppm cargo test --release --lib game_sheet -- --ignored
```

**On hardware**: `cargo run --release --bin bghub-cli -- info` (also `lights`, `mouse`, `engine`); `BGHUB_TRACE=1` prints the raw HID++ traffic. The app's own log, `%APPDATA%\Better G-Hub\log.txt`, records each step (connections, links, profile switches, charging started or stopped, game mode animations).

**Interface on fixture data** (`npm run dev` in `app/ui`, then open `http://localhost:1430`): the address can pick the devices and their state. The screenshots in this README are taken this way.

| Query | Effect |
|---|---|
| `?mouse=MX Master 3S` / `G604` | Which mouse is connected |
| `?kb=Razer DeathStalker Chroma` | Which keyboard is connected |
| `?link=usb` / `Bluetooth` | Keyboard link |
| `?charge=mouse,kb` | Devices start charging |

In the browser console `window.__dev({ mouse: { battery: { percent: 50, charging: true, detail: '' } } })` changes the state live, for example to see a device start charging.

## Pictures

Every device picture is flat and drawn in code, except one:

| Device | Picture |
|---|---|
| G915 | Live drawing from the key layout (`Keyboard.tsx`), lit with the real key colours |
| MX Master 3 and 3S | Drawn by hand (`Mouse.tsx`), in the official finishes |
| MX Keys S, MX Keys Mini, DeathStalker | Built from rows of key caps (`DeviceArt.tsx`) |
| G604 | A studio render of a downloaded model (`3d/work-new/32_card_g604.py`, Cycles), kept out of git in `app/ui/public/art/` because the model's licence is unknown. Without it the card shows a plain mouse icon |

The 3D desk of earlier versions (three.js, then Blender-rendered pictures of a desk) was dropped on 3 December 2026: it cost memory and GPU for decoration. The `3d/` work folder with the Blender models and scripts stays on the maintainer's machine.

## Layout

| File | Role |
|---|---|
| `app/src/hid.rs` | Windows HID access |
| `app/src/hidpp.rs` | HID++ 2.0 requests and events |
| `app/src/g915.rs`, `mx3.rs` | Device drivers; `mx3.rs` also names view-only mice (G604) |
| `app/src/onboard.rs` | G915 profile memory: decode, encode, verified write |
| `app/src/lighting.rs` | Effects, presets, sleep animations, packets |
| `app/src/actions.rs`, `hooks.rs` | Output actions, keyboard hook |
| `app/src/engine.rs` | Threads and state; recognises Razer keyboards (view only) |
| `app/src/main.rs` | Tauri shell |
| `app/src/bin/cli.rs` | Hardware test tool (`info`, `lights`, `mouse`, `engine`); `BGHUB_TRACE=1` prints raw traffic |
| `app/ui` | Interface; `npm run dev` runs it in a browser on fixture data |
| `app/ui/src/App.tsx` | Pages: Home cards, keyboard and mouse tabs, profiles, settings |
| `app/ui/src/devices.ts`, `DeviceArt.tsx` | Which model stands for each connected device, and its picture |
| `app/ui/src/Keyboard.tsx`, `Mouse.tsx` | The live G915 drawing and the MX Master drawing with callouts |
| `app/ui/src/controls.tsx`, `assign.ts` | The action picker (search, Commands, Keys, Macros) and its lists |
| `tools/measure.ps1`, `compare.ps1` | RAM, CPU and GPU of the app and its WebView2, and an old-vs-new comparison |

## Facts measured on this hardware

- The G915 handles one command at a time and silently drops any that arrive while it answers. Never pipeline.
- G-key divert is feature 8010 function **2**. Function 1 only reads the layout.
- 4522 is "disable keys", not lighting.
- 8071 software control is set with `[1, 3, 5]`. With activity notifications on (`7`) the keyboard repeats them endlessly, and answering makes it oscillate.
- Raw Input and a low-level keyboard hook clash in one process: the hook is not called while our own window is focused. Tauri registers raw input by default, so `device_event_filter(Always)` is required.
- Lighting commands are occasionally refused with error 5, mostly on Lightspeed; they are repeated after 15 ms.
- Replies can arrive after a timeout, so the software id rotates per request.
- Physical layout: tall Enter, `\` beside it, full-width left Shift, no extra ISO key.
- Onboard profiles: sectors 1-3, 255 bytes, CRC-CCITT in the last two, timeouts little-endian. The custom per-key map is outside these sectors and cannot be read or rewritten.
- 4522 alone did not stop the Win key, so ignored keys are also blocked by the keyboard hook.
- The G915's game mode button sends nothing over HID++ or as a key (raw capture, four presses): only its LED and the keyboard's own key blocking change, so the app cannot follow it.
- Error 5 on a lighting effect means software control was lost. Per-key colours are still accepted then but not shown, so the app asks every 4 s and takes control back.
- Setting effect 0 blanks the keys briefly. It is done once per connection, never as a periodic refresh.
- Version 1.0 cannot read settings that use the v1.1 animations (it sets the file aside).
- `GetLastInputInfo` can be slightly ahead of `GetTickCount`; compare signed, or the lights go off mid-typing.
- Logitech's LampArray service (`logi_lamparray_service`, starts with Windows even without G HUB) takes the G915's lighting control away. The app takes it back and logs it; `tools/lamparray-off.ps1` disables the service, `lamparray-on.ps1` undoes it.

## Changelog

Newest first. Dates are when the work landed on `main`.

### 3 December 2026: game mode with G-keys
- Game mode can turn off G1-G5 one by one, as well as up to 16 keys, per profile. Click them on the board in the Game mode tab.
- Game mode is started from the tab's Start button or from a new "Game mode on / off" action on any key or G-key; the key that switches it is never blocked. While it is on, the keyboard is white at half strength with the turned-off keys in red, and the start and stop animations play.
- The keyboard's own game mode button was checked with a raw capture: it sends nothing to the PC, so G-keys and lighting follow only the app's game mode.
- EVE Online event lights removed, and a short-lived Dota 2 lighting experiment (Valve's Game State Integration) dropped: game integrations are gone. EVE and Dota profiles already made stay as ordinary profiles.

### 3 December 2026: back to basics
- The 3D desk, the grass and mouse pad scene and the light theme are gone. Home is one card per connected device, with a picture that follows the detected model and can be swapped.
- New G604 picture, rendered in Blender; MX Keys S, MX Keys Mini and DeathStalker drawn from key rows; the DeathStalker brightened.
- Action picker: one search over everything, three lists (Commands, Keys, Macros) instead of five, groups that fold, the current one open.
- Mouse page: Point and scroll uses the picture with callouts too; battery, link, firmware, pointer range and colour moved under the picture. Keyboard facts moved under the board; tighter spacing throughout.
- Devices that are only recognised say "Recognised only" on their Home card instead of showing settings that are not sent to them.
- Measured against the 3D build, both started fresh: memory 470 to 427 MB, CPU 2.1% to under 1%, GPU 14% to about 0%, exe 53 to 10 MB. `tools/measure.ps1` and `compare.ps1` do the measuring.
- README: feature list, new screenshots, this changelog.

### 3 December 2026: pictures instead of live 3D
- The desk drawn from pictures rendered in Blender, with live key colours, hover light and link, charge and cable effects over them; three.js kept only as a fallback. Replaced the same day by the cards above.
- MX Keys S and MX Keys Mini pictured.

### 3 December 2026: 3D desk, charging, profile lock
- Device models switch with the connected device: MX Master 3 and 3S in their official finishes; G604 and Razer DeathStalker keyboards recognised and shown view only.
- Charging cable with rope physics, a plug-in animation and a charge ring; charge state read every 5 s and logged.
- Profile lock that holds whatever app is in front, also after a restart.
- Game mode start and stop animations on the keyboard, with tests and a contact sheet.

### 2 December 2026: Bluetooth, assignments, game mode, contributors
- Bluetooth for the G915 and MX Master 3; any Logitech Bluetooth id is tried.
- DPI slider over the range the mouse reports; the mouse colour read from the mouse; firmware versions shown.
- Assignments with microphone mute, Teams, Zoom, Meet, Game Bar and Steam shortcuts, F13-F19 for Discord and OBS, gesture sets.
- Game mode tab: up to 16 keys the keyboard's own game mode button turns off.
- Contributor guide with a prompt for adding a device with an AI assistant, issue and pull request templates, the mission statement.

### 1 December 2026: public release
- MIT licence, the repository made public, GitHub checks (interface build, tests, app build).
- Keyboard picture drawn in code instead of made from product photos.
- EVE module colours on F1-F8 only in the EVE profile.

### 1 December 2026: v1.1.0
- Lighting holds up: control is taken back when the keyboard drops it, other programs' lighting commands are detected and undone, no periodic effect reset, false idle readings ignored.
- Nine new animations, key-press layers, and a gallery with saved and shared looks.
- EVE Online event lights, read from the game's own logs.
- Redesigned interface with cards and an inspector; MX Master 3 redrawn.
- Scripts to turn Logitech's LampArray service off and back on.

### 30 November 2026: v1.0.0
- First version: a native controller for the G915 and MX Master 3 with per-key lighting, G-keys and M banks, macros, remaps, gestures, the thumb wheel and per-app profiles.

## Licence

[MIT](LICENSE). The mouse drawing was made by hand with product photos as reference. The G604 render is not part of the repository. Third-party packages keep their own licences (MIT, Apache-2.0, BSD, ISC, Zlib, Unicode-3.0, and MPL-2.0 for a few unmodified crates); see `app/Cargo.lock` and `app/ui/package-lock.json`.

Earlier versions in the git history contain a keyboard picture made from Logitech product photos. It is not covered by the MIT licence; do not reuse it.
