# Better G-Hub

**Mission: one app that takes control of the keyboards and mice most people use, and lets them customise everything, with no login, no telemetry and no background services.** Your devices, your settings, on your PC, and nothing else running or phoning home.

Today it controls the Logitech G915 keyboard and the MX Master 3 mouse without G HUB or Options+. It is built with Rust and Tauri and talks to the devices directly (HID++ 2.0 for Logitech). More devices are added by the people who own them; see [Add your keyboard or mouse](#add-your-keyboard-or-mouse).

![Home: the keyboard and mouse on the desk, with quick settings on the pad](screenshot.png)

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
| Linux, macOS | Not supported |

## Add your keyboard or mouse

Have a keyboard or mouse that is not listed, Logitech or any other brand? You can add it, with an AI coding assistant doing most of the work (Claude Opus 5.5 in Claude Code is recommended). [CONTRIBUTING.md](CONTRIBUTING.md) has the steps, a ready prompt to give the assistant, and the checklist to test it on your device. Fork, add it on a branch, open a pull request; no Git experience needed beyond those three steps. Not ready to do it yourself? [Open an issue](../../issues/new?template=new-device.md) with the device name.

## Features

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

**Mouse**
- DPI, SmartShift, ratchet or free spin, wheel direction.
- Thumb wheel: smooth or notched sideways scroll, Shift + scroll, zoom, volume, tabs, or your own two actions.
- Wheel click, mode, back, forward and gesture buttons are reassignable; the gesture button has a tap action and four directions.

**Actions** for keys, buttons and gestures: shortcuts, macros, typed text, mouse buttons, open an app, file or link, run a PowerShell command, switch profile or bank, DPI cycle, DPI while held, wheel mode, lights on/off.

**Profiles** that follow the app in front.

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

## Layout

| File | Role |
|---|---|
| `app/src/hid.rs` | Windows HID access |
| `app/src/hidpp.rs` | HID++ 2.0 requests and events |
| `app/src/g915.rs`, `mx3.rs` | Device drivers |
| `app/src/onboard.rs` | G915 profile memory: decode, encode, verified write |
| `app/src/lighting.rs` | Effects, presets, sleep animations, packets |
| `app/src/actions.rs`, `hooks.rs` | Output actions, keyboard hook |
| `app/src/eve.rs` | EVE Online event lights, read from the game's own log files; sends nothing |
| `app/src/engine.rs` | Threads and state |
| `app/src/main.rs` | Tauri shell |
| `app/src/bin/cli.rs` | Hardware test tool (`info`, `lights`, `mouse`, `engine`); `BGHUB_TRACE=1` prints raw traffic |
| `app/ui` | Interface; `npm run dev` runs it in a browser on fixture data |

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
