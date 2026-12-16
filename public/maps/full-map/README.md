# Strat Meet — Full Map Asset Intake

Upload the seven approved original map images into this directory. This PR is an asset-intake handoff only; it intentionally contains no application implementation, UI changes, database changes, migrations, or deployment.

## Required files

| Map | Exact filename |
|---|---|
| Alpine | `alpine.jpg` |
| Bermuda | `bermuda.png` |
| Kalahari | `kalahari.jpg` |
| Nexterra | `nexterra.jpg` |
| Purgatory | `purgatory.jpg` |
| Solara | `solara.jpg` |
| Bermuda Remastered | `bermuda-remastered.jpg` |

## Upload rules

- Keep each original image's bytes unchanged; do not re-encode, resize, crop, or recompress.
- Use the exact filenames above. The extension must match the actual file format.
- Keep Bermuda and Bermuda Remastered as separate assets.
- Do not add thumbnails, generated previews, Drone View assets, or unrelated files in this PR.
- After upload, verify every file opens and record its actual format, dimensions, and file size in the eventual implementation manifest.
- Do not use Git LFS for this intake unless repository limits make ordinary Git storage impossible; ask before changing the storage approach.

## Scope boundary

This PR only reserves the canonical asset location and provides the upload checklist. It does not authorize or include Full Map UI implementation, tactical tools, meeting logic, Supabase changes, or production deployment.
