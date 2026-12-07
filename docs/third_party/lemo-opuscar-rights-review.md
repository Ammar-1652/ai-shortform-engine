# Lemo-Opuscar rights review

The ClipForge V3.0 reference baseline is pinned to commit `439b98af08b04400f8fd8a8dd19cd773c0c96532`. The local acquisition is kept under the ignored work root and is not a production dependency. The pinned source tree digest is recorded in `lemo-opuscar.lock.json`.

The upstream `REUSE.toml` is file-specific. Its effective starting rules are:

- upstream code and configuration are MIT unless a later annotation overrides them;
- Markdown and image-generation prompts are CC BY-NC 4.0;
- posters, stills and gallery images are generally CC BY 4.0, subject to third-party material listed in each style's CREDITS;
- fonts, footage, photographs, maps, scientific data, models, textures and marks retain their individual licenses;
- excluded narration recordings and proprietary characters/marks are not admitted;
- third-party media may be studied only within its permitted scope and must not be treated as automatically reusable production evidence.

The inventory records the upstream style files and their hashes. It does not mark runtime reuse as cleared. A component or asset becomes production eligible only after its exact file path, license, attribution, modification status, dependency notices and intended use are reviewed and recorded. Production does not fetch the upstream repository at render time.

The first V3 implementation uses the pinned style documents as attributed guidance and adapts shared techniques into ClipForge's typed Remotion path. It does not copy demo films, narration, proprietary marks or unreviewed third-party assets.
