# Better G-Hub

**Mission: one app that takes control of the keyboards and mice most people use, and lets them customise everything, with no login, no telemetry and no background services.** Your devices, your settings, on your PC, and nothing else running or phoning home.

Today it controls the Logitech G915 keyboard and the MX Master 3 mouse without G HUB or Options+. It is built with Rust and Tauri and talks to the devices directly (HID++ 2.0 for Logitech). More devices are added by the people who own them; see [Add your keyboard or mouse](#add-your-keyboard-or-mouse).

![Home: the keyboard and mouse on the desk](screenshot.png)

| Keyboard | Mouse |
|---|---|
| ![Keyboard page, Lighting tab](docs/screenshots/keyboard.png) | ![Mouse page, buttons with callouts](docs/screenshots/mouse.png) |

Unofficial. Not affiliated with, endorsed by or supported by Logitech or CCP Games. Their product names and trademarks are used only to say what this works with.

## What works with what

| Setup | Status |
|---|---|
| G915 full size, EU layout, cable, Lightspeed or Bluetooth | Tested |
| G915 full size, US layout | Should work; the Enter area on screen is wrong |
| G915 TKL, G815, G913, other keyboards | Not supported (only USB ids C33E and C541 are opened) |
| MX Master 3, Unifying receiver or Bluetooth | Tested |
| MX Master 3 or 3S, Bolt receiver | Receiver is opened and the features are looked up, **never tested** |
| MX Master 3S | Shown with its own 3D model in Pale Grey or Graphite; driven like the MX Master 3, **never tested** |
| G604 (Lightspeed or Bluetooth) | Recognised and shown in 3D, **view only**: no settings yet, never tested |
| Razer DeathStalker Chroma, DeathStalker Essential, DeathStalker V2 / V2 Pro / V2 Pro TKL | Recognised over USB (vendor 1532) and shown in 3D, **view only**: no lighting or keys yet, never tested |
| Linux, macOS | Not supported |

## Add your keyboard or mouse

Have a keyboard or mouse that is not listed, Logitech or any other brand? You can add it, with an AI coding assistant doing most of the work (Claude Opus 5.5 in Claude Code is recommended). [CONTRIBUTING.md](CONTRIBUTING.md) has the steps, a ready prompt to give the assistant, and the checklist to test it on your device. Fork, add it on a branch, open a pull request; no Git experience needed beyond those three steps. Not ready to do it yourself? [Open an issue](../../issues/new?template=new-device.md) with the device name.

## Features

**Desk**
- Home is a 3D desk: the connected keyboard and mouse stand on a felt pad, lit the way the owner balanced it in Blender, through a 50 mm lens.
- The model switches by itself to the device that is connected (G915 or DeathStalker; MX Master 3, MX Master 3S or G604), in its real finish: MX Master 3 in Mid Grey or Graphite, 3S in Pale Grey or Graphite, read from the mouse or chosen in Settings.
- Each device's name, link and battery are printed on the pad beside it; pointing at the name or the device makes the text glow and brings the device into the light.
- Plugging a charging cable in: the cable slides into the device's port and hangs with real weight and wobble (a rope simulation), a green ring runs over the pad, the device's light breathes green, and the device page says "Charging" with the level.
- The G915's Lightspeed or Bluetooth button lights up for the link in use.
- The header always holds the desk and each device (with its link and battery), so any page is one click away; each device's sections are tabs under it.

**Keyboard**
- Per-key colours, painted on a live picture of the keyboard, for each of M1, M2 and M3.
- 20 animations, including ones that answer key presses (ripple, shockwave, lightning, fireworks and more). Press effects can also be laid over any colours.
- Presets: ready-made ones, your own, favourites, and looks shared as text; previews play on hover.
- G1-G5 on three banks, and remapping of ordinary keys.
- Macro recording in the app or on the keyboard itself (MR, G-key, type, MR).
- Ignored keys per profile, such as the Windows key in games.
- Idle dimming and switch-off, with an old-TV animation.
- Onboard memory: read, back up, edit and restore the three stored profiles, preview what each plays, and send your G-key shortcuts and a lighting preset to it.
- Game mode keys: pick up to 16 keys the keyboard's own game mode button turns off.
- Game mode animations on the keyboard: starting revs the F row like a rev counter, launches a white-hot streak across the board and explodes out of WASD; stopping waves a chequered flag, clears the smoke and brings the lighting back. Played from the Game mode tab (the physical key is not hooked up yet).

**Mouse**
- DPI, SmartShift, ratchet or free spin, wheel direction.
- Thumb wheel: smooth or notched sideways scroll, Shift + scroll, zoom, volume, tabs, or your own two actions.
- Wheel click, mode, back, forward and gesture buttons are reassignable; the gesture button has a tap action and four directions.

**Actions** for keys, buttons and gestures: shortcuts, macros, typed text, mouse buttons, open an app, file or link, run a PowerShell command, switch profile or bank, DPI cycle, DPI while held, wheel mode, lights on/off.

**Profiles** that follow the app in front, or a locked profile (the padlock beside the profile list) that stays whatever app is in front, also after a restart.

**EVE Online lights**: damage, repairs, tackle, jumps and bounties shown on the keyboard. It only reads the game log files EVE writes; nothing is sent to the game, and the ready-made EVE profile has no macros. F1-F8 are marked as modules in the EVE profile only.

**App**: dark and light theme, tray, start with Windows, battery levels, and an activity log.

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

**Interface on fixture data** (`npm run dev` in `app/ui`, then open `http://localhost:1430`): the address can pick the devices and their state.

| Query | Effect |
|---|---|
| `?mouse=MX Master 3S` / `G604` | Which mouse is connected |
| `?kb=Razer DeathStalker Chroma` | Which keyboard is connected |
| `?link=usb` / `Bluetooth` | Keyboard link |
| `?charge=mouse,kb` | Devices start charging |
| `?placeholder` | Stand-in models, as for a device without its own |

In the browser console `window.__dev({ mouse: { battery: { percent: 50, charging: true, detail: '' } } })` changes the state live, for example to watch the cable plug in and the charge ring.

## 3D models

| Device | Model | In this repository |
|---|---|---|
| G915 | Built by us in Blender (`3d/work/13_g915_v2.py`) | No (generated into `app/ui/public/models/`) |
| MX Master 3 and 3S | One downloaded 3S model for both, with metal wheels and the official finishes as textures | No: licence of the download unknown |
| G604 | Downloaded model | No |
| DeathStalker Chroma | Rebuilt by us from Razer's layout drawing (460 x 214 x 16.5 mm), with the download's wrist rest texture | No |
| MX Keys S and MX Keys Mini | Built by us from Logitech's product shots and published sizes (430 x 132 x 20.5 mm, 296 x 132 x 21 mm); colourways Graphite, Black, Pale Grey, and Rose for the Mini (`3d/work-new/29_mx_keys.py`) | No |

### Pictures instead of 3D

The app shows the desk as pictures rendered in Blender, not as live 3D: far less memory and GPU. `3d/work-new/desk_scene_v2.blend` is the desk (geometry-nodes lawn, the pad 15% smaller with a geometry-nodes wave print, depth of field), lit only by a Poly Haven HDRI: Rogland Moonlit Night for the dark theme, Evening Meadow for the light one (both CC0). `3d/work-new/31_app_plates.py` renders every view into `app/ui/public/plates/`:

| Pass | Makes |
|---|---|
| `geo` | `plates_geo.json` (per view: size, a projection from the app's 3D coordinates to the picture, each key's outline per keyboard), legend masks, device silhouettes for Home |
| `dark`, `light` | The pictures: Home in layers (desk, each keyboard, each mouse finish, with shadows), keyboard views per keyboard, mouse views per finish |

```
blender -b desk_scene_v2.blend --python 31_app_plates.py -- geo
blender -b desk_scene_v2.blend --python 31_app_plates.py -- dark 96
blender -b desk_scene_v2.blend --python 31_app_plates.py -- light 96
```

`app/ui/src/StageImg.tsx` lays them over each page and draws what is live: the key lighting (each key's colour cut by the legend mask, plus a soft bleed), pressed and selected keys, clicks and painting, hover light around a device, and device states (asleep: dimmed with a searching ring; charging: a green ring, then breathing; Lightspeed, Unifying or Bluetooth: radio pulses in the link's colour; USB: a cable with light running in). Without `plates/` the app falls back to the 3D desk.

`app/ui/public/models/`, `app/ui/public/plates/` and the `3d/` work folder are kept out of git. Without them the app shows stand-ins: a keyboard built from its layout and a simple mouse shape, with the same lighting, clicks and labels. The Blender scripts that make and export the models are described in `3d/README.md` on the maintainer's machine.

## Layout

| File | Role |
|---|---|
| `app/src/hid.rs` | Windows HID access |
| `app/src/hidpp.rs` | HID++ 2.0 requests and events |
| `app/src/g915.rs`, `mx3.rs` | Device drivers; `mx3.rs` also names view-only mice (G604) |
| `app/src/onboard.rs` | G915 profile memory: decode, encode, verified write |
| `app/src/lighting.rs` | Effects, presets, sleep animations, packets |
| `app/src/actions.rs`, `hooks.rs` | Output actions, keyboard hook |
| `app/src/eve.rs` | EVE Online event lights, read from the game's own log files; sends nothing |
| `app/src/engine.rs` | Threads and state; recognises Razer keyboards (view only) |
| `app/src/main.rs` | Tauri shell |
| `app/src/bin/cli.rs` | Hardware test tool (`info`, `lights`, `mouse`, `engine`); `BGHUB_TRACE=1` prints raw traffic |
| `app/ui` | Interface; `npm run dev` runs it in a browser on fixture data |
| `app/ui/src/StageImg.tsx` | The desk as pre-rendered pictures with live lighting, clicks and device states |
| `app/ui/src/Stage3D.tsx` | The 3D desk (fallback): models, lights, cameras, labels, charge effects |
| `app/ui/src/Cable.ts` | Charging cable: rope simulation, plug-in animation |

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
- Error 5 on a lighting effect means software control was lost. Per-key colours are still accepted then but not shown, so the app asks every 4 s and takes control back.
- Setting effect 0 blanks the keys briefly. It is done once per connection, never as a periodic refresh.
- Version 1.0 cannot read settings that use the v1.1 animations (it sets the file aside).
- `GetLastInputInfo` can be slightly ahead of `GetTickCount`; compare signed, or the lights go off mid-typing.
- Logitech's LampArray service (`logi_lamparray_service`, starts with Windows even without G HUB) takes the G915's lighting control away. The app takes it back and logs it; `tools/lamparray-off.ps1` disables the service, `lamparray-on.ps1` undoes it.

## Licence

[MIT](LICENSE). The mouse drawing was made by hand with product photos as reference. Third-party packages keep their own licences (MIT, Apache-2.0, BSD, ISC, Zlib, Unicode-3.0, and MPL-2.0 for a few unmodified crates); see `app/Cargo.lock` and `app/ui/package-lock.json`.

Earlier versions in the git history contain a keyboard picture made from Logitech product photos. It is not covered by the MIT licence; do not reuse it.
