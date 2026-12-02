# Taking in contributions (maintainer notes)

Plain steps for when someone sends a pull request with a new device.

## The words

- **Fork**: their own copy of this repo on GitHub. They work there; nothing they do touches yours.
- **Branch**: a named line of work inside a repo (`add-g915-tkl`). `main` is the one the app is built from.
- **Pull request (PR)**: their request to bring one branch of their fork into your `main`. It shows every changed line, has a conversation, and updates when they push more commits.
- **Merge**: you accept it; their commits become part of `main`.

## When a PR comes in

1. **Read the description and the checklist.** No hardware results means it was not tried on a device: ask for them.
2. **Look at the changes** (Files changed tab). Things to stop:
   - G915 or MX Master 3 code changed in a way that is not needed for the new device;
   - writes to onboard memory;
   - images, logos or 3D models they did not make;
   - settings or logs (`config.json`, `log.txt`) committed.
3. **Try it on your own devices**, so nothing you rely on breaks. With the GitHub CLI:
   ```powershell
   gh pr checkout 12        # puts their branch on your PC
   cd app/ui; npm ci; npm run build; cd ..
   cargo test --lib; cargo build --release
   ```
   Run the build, check your keyboard and mouse, then go back with `git checkout main`.
4. **Ask for changes** in a review comment if needed. They push fixes to the same branch; the PR updates.
5. **Merge** with the green button on the PR page, choosing **Squash and merge**: the whole PR becomes one commit on `main` with their name on it.
6. Update your copy: `git checkout main` then `git pull`.

## Asking an assistant to review

Claude Code can review a PR for you: open it in this repo and ask "review pull request 12 against CONTRIBUTING.md, and tell me in plain words what it changes for my G915 and MX Master 3". `/code-review` does a structured review.

## If something goes wrong after a merge

Every merge can be undone: on GitHub, the merged PR has a **Revert** button that makes a new PR taking the change back out. Nothing is lost.
