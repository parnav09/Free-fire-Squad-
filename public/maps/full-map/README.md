# Strat Meet — Full Map Asset Intake

Upload the seven approved original map images into this directory. This PR is the asset intake for the Full Map gallery and its dedicated map overview pages. It intentionally excludes tactical editing tools, meeting workflow changes, live synchronization, database changes, and deployment.

## Canonical display order and official names

| Order | Display name | Exact filename |
|---:|---|---|
| 1 | Bermuda | `bermuda.png` |
| 2 | Purgatory | `purgatory.jpg` |
| 3 | Kalahari | `kalahari.jpg` |
| 4 | NexTerra | `nexterra.jpg` |
| 5 | Solara | `solara.jpg` |
| 6 | Alpine | `alpine.jpg` |
| 7 | Bermuda Remastered | `bermuda-remastered.jpg` |

The sequence above is the canonical order in the Squad OS Full Map gallery. Keep **Bermuda** and **Bermuda Remastered** as separate maps.

## Upload rules

- Upload all seven original images into this directory on this PR branch.
- Preserve each original image's bytes; do not re-encode, resize, crop, or recompress.
- Use the exact filenames above, and ensure each extension matches the actual file format.
- Do not add thumbnails, generated previews, Drone View assets, or unrelated files.
- After upload, verify every file opens and record its actual format, dimensions, file size, and SHA-256 in the implementation manifest.
- Do not use Git LFS unless ordinary Git storage is impossible; ask before changing the storage approach.

## Scope boundary

This PR will implement only the Full Map entry flow: the ordered seven-map gallery and a dedicated overview page for each selected map. It will not implement tactical editing tools, Start/End Meeting, live synchronization, Drone View, Supabase changes, or production deployment.
