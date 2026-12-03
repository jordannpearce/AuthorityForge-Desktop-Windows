# Auto-updates

Installed copies (the direct-download installer) check for a new version 8 seconds after launch and
every 6 hours. When one exists, a banner offers **Update & restart**: the update downloads, installs
silently over the current version, and the app reopens — no uninstalling, and users stay signed in.
**Settings → Updates** shows the version and has **Check for updates**.

Microsoft Store copies don't include this — the Store updates them.

Updates are published as **GitHub Releases** of this repository. Each update is signed with the
updater key below, and the app refuses any update whose signature doesn't match (this is separate
from the Windows code-signing certificate in CODE_SIGNING.md — you want both).

## One-time setup: the updater key

On your PC (needs Node.js):

```powershell
npx @tauri-apps/cli signer generate -w "$env:USERPROFILE\.tauri\authorityforge.key"
```

Choose a password when asked. It creates two files:

- `authorityforge.key` — the **private** key. Keep it safe (password manager / backup). If it's lost,
  installed copies can't receive updates and users must reinstall once.
- `authorityforge.key.pub` — the **public** key.

Then in GitHub → this repo → **Settings → Secrets and variables → Actions**:

| Kind | Name | Value |
|---|---|---|
| Secret | `TAURI_SIGNING_PRIVATE_KEY` | the full contents of `authorityforge.key` |
| Secret | `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | the password you chose |
| Variable | `TAURI_UPDATER_PUBKEY` | the full contents of `authorityforge.key.pub` |

Builds made before this is set up can't update themselves; install the first updater-enabled version
manually once, and every version after that updates automatically.

## Publishing an update

1. Bump the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`
   (e.g. `1.5.0` → `1.5.1`) and commit.
2. Tag and push:
   ```bash
   git tag v1.5.1
   git push origin main v1.5.1
   ```
3. The **Build Windows app** workflow builds, signs, and publishes the GitHub Release with the
   installer, the `.msi`, and `latest.json`. Installed copies pick it up within 6 hours (or right away
   with **Check for updates**). The commit message becomes the release notes shown in the app.

The tag must match the version in `tauri.conf.json`, or the release step stops.
