# Better G-Hub v1.1

Native Windows controller for the Logitech G915 (cable or Lightspeed) and MX Master 3 (Unifying or Bolt). Rust + Tauri v2, React UI.

![Lighting page](screenshot.png)

Unofficial. Not affiliated with Logitech. Tested on one G915 (EU Enter, full left Shift) and one MX Master 3; writing the keyboard's onboard memory has not been tried on hardware yet.

Run `better-ghub.exe` (keep `WebView2Loader.dll` beside it). Settings: `%APPDATA%\Better G-Hub\config.json`. G HUB and Options+ must not run at the same time; the app offers to stop them.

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
| `tools/keyboard_picture.py` | Builds the keyboard picture in `app/ui/src/assets` from two Logitech product photos |
| `app/ui` | Interface; `npm run dev` runs it in a browser on fixture data |

## Build

Needs Rust (stable, `x86_64-pc-windows-gnu` with MinGW) and Node.js. `WebView2Loader.dll` is produced next to the exe.

```bash
cd app/ui && npm install && npm run build
cd .. && cargo test --lib && cargo build --release
```

Output lands in `C:\bghub2_target\release` (the GNU linker breaks on paths with spaces).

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
- The keyboard picture is made from Logitech's product photos. Replace it before any public release.
- Logitech's LampArray service (`logi_lamparray_service`, starts with Windows even without G HUB) takes the G915's lighting control away. The app takes it back and logs it; `tools/lamparray-off.ps1` disables the service, `lamparray-on.ps1` undoes it.
