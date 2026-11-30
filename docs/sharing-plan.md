# Sharing plan (Windows first)

Saved 2026-11-30. On hold until v1 has had real-world use. Linux and macOS may follow later.

## State of v1

| Setup | Status |
|---|---|
| G915 full-size, EU layout, cable or Lightspeed | Tested |
| G915 full-size, US layout | Probably works; on-screen Enter area is wrong |
| G915 TKL, G815, G913, other keyboards | Not supported (only USB IDs C33E and C541) |
| MX Master 3, Unifying receiver | Tested |
| MX Master 3, Bolt receiver | In the code, never tested |
| MX Master 3, Bluetooth | Not supported |

## Before sharing

1. Daily use of v1. Win-key fix and Lightspeed retry still unconfirmed. Onboard writing stays off in public builds until tested.
2. Detection by device features; show only what is supported; unknown models read-only.
3. Installer: shortcut, uninstaller, WebView2 if missing.
4. Warn before stopping G HUB / Options+ (may affect headsets, webcams). Autostart-off optional and undoable.
5. "Report a problem" button: models, firmware, features, recent errors; no names, paths, macros or typed text. Logs must survive restarts.
6. Check for new versions.

## Trust

- Code signing; unsigned builds will probably trigger SmartScreen and antivirus.
- Public source, with a license chosen first (none yet).
- New name ("G HUB" is Logitech's). Keep "works with Logitech devices, unofficial".
- Warn that some anti-cheats may not allow macros.

## Rollout

1. About two weeks of own daily use.
2. Private beta, 3-5 people: include a US layout, a Bolt receiver and a clean Windows PC.
3. Public beta on GitHub Releases: signed installer, source, list of tested / experimental / unsupported devices.
4. A model counts as "tested" only after an owner completes a guided check.

Not chosen: web-only version. A WebHID page can do settings and onboard profiles, but not macros, gestures, remaps, per-app profiles or background lighting.
- Replace `app/ui/src/assets` (made from Logitech's product photos) with an own photo or drawing; it is in the app for personal use only.
