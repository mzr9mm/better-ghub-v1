## What this adds

<!-- One device per pull request. Name it and how it connects (USB, receiver, Bluetooth). -->

## Hardware checklist

<!-- Results checked on the real device, against the Activity log in Settings. -->

```
Device / connection / firmware:
[ ] Connects; name, battery and firmware are right
[ ] Every key lights the right spot on screen
[ ] Effects and brightness
[ ] G-keys and M1-M3, if it has them
[ ] Remapped and ignored keys
[ ] Sleep and wake: settings come back
[ ] Unplug and replug
[ ] Quit hands the device back
```

## Checks

- [ ] `cd app/ui && npm run build`
- [ ] `cargo test --lib`
- [ ] No GPL code, no Logitech images or models, no settings or logs committed
- [ ] Made with an AI assistant: <!-- which one, or "no" -->
