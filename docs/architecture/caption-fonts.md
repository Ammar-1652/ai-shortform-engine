# Caption font dependencies

The clean Hero and Advanced Hero recipes use only locally staged, pinned font
files. The renderer never requests a remote font. Before a production bundle,
the Node staging step copies these files into that run's public staging
directory and verifies the SHA-256 listed here; a missing file, symlink, or
changed hash fails the render.

| Staged file | Purpose | SHA-256 | License evidence |
|---|---|---|---|
| `clipforge-dejavu-bold.ttf` | Latin and general fallback | `b5d64817b6331723b5e59eaaa6db90057cbed58e9733f65687f110638192359f` | `/usr/share/licenses/ttf-dejavu/LICENSE` (Bitstream Vera / DejaVu license) |
| `clipforge-noto-cjk-bold.ttc` | Japanese/CJK glyph coverage | `faa5f3656a78b2e2d450d27fe8382c778bc2b6bb5ea29c986664a6a435056ceb` | `/usr/share/licenses/noto-fonts-cjk/LICENSE` (SIL Open Font License) |
| `clipforge-noto-arabic-bold.ttf` | Arabic shaping and glyph coverage | `4e5462d2e8be880317b9f49b5b2da109ddb6a3563d91cc604b67f3535832a555` | `/usr/share/licenses/noto-fonts/LICENSE` (SIL Open Font License) |

`CLIPFORGE_CAPTION_FONT_DIR` may point to a directory containing files with
these exact staged names for a controlled local installation. It cannot bypass
hash verification. The three hashes are carried in the render input/profile
fingerprint, so changing a font creates a new artifact identity and invalidates
old QA, final review, and delivery evidence.

The opt-in `concat-editorial-v1` motion style stages an additional local pack
of Hanken Grotesk, Anton, Space Grotesk, and Noto Sans Arabic UI files. Their
individual licenses, upstream commit, and hashes are recorded in
[the Concat motion asset provenance note](concat-motion-assets.md). The style
does not copy or execute Concat's AGPL Rust/WGSL effects.

The opt-in `quran-editorial-v1` style adds the locally licensed
`AmiriQuran.ttf` file (SIL Open Font License, SHA-256
`8fa95faaf7bd18b71789f6f57312003e30c5029218a035e5baf613a0222ab82d`). The
production staging script reads it from `CLIPFORGE_QURAN_FONT_DIR` and still
hash-checks it before rendering; it never downloads a font at render time.
Use this style only for reviewed canonical Quran captions, not as evidence that
an ASR transcript or pronunciation is correct.

## Where the pinned builds come from

Every font is addressed by an exact version or commit in `configs/fonts/fonts.lock.json`, which records the
staged name, the SHA-256, the byte size, the original source and version, the license and notice, the language
coverage and the packs (production profiles) that use it. `scripts/bootstrap_fonts.py` is the supported way to
put those files on a machine: it refuses a mutable `latest`-style endpoint, checks the artifact hash before
anything is extracted, and checks each font hash before and after staging.

| Staged name | Exact source | Artifact | File in artifact |
|---|---|---|---|
| `clipforge-dejavu-bold.ttf` | `ttf-dejavu` `2.37+18+g9b5d1b2f-8` | `https://archive.archlinux.org/packages/t/ttf-dejavu/ttf-dejavu-2.37%2B18%2Bg9b5d1b2f-8-any.pkg.tar.zst` (sha256 `d46da489e776dd3d74def85d6d613509db408e9de7a7e3445c63832fd3798e65`) | `usr/share/fonts/TTF/DejaVuSans-Bold.ttf` |
| `clipforge-noto-cjk-bold.ttc` | `noto-fonts-cjk` `20240730-1` | `https://archive.archlinux.org/packages/n/noto-fonts-cjk/noto-fonts-cjk-20240730-1-any.pkg.tar.zst` (sha256 `bab25db69704a9055a7b5f608a6ec921ea0b15aa54e1e35ae4d83aa1c0970662`) | `usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc` |
| `clipforge-noto-arabic-bold.ttf` | `notofonts/arabic` release `NotoSansArabic-v2.013` | `https://github.com/notofonts/arabic/releases/download/NotoSansArabic-v2.013/NotoSansArabic-v2.013.zip` (sha256 `1301aceaea84c501cf2e6dcfb3182e2328c8eae5725817fcb239672bda7154f1`) | `NotoSansArabic/hinted/ttf/NotoSansArabic-Bold.ttf` |

The Arabic pin is the **hinted** build from the upstream release, not the Arch `noto-fonts` package: the
unhinted file in the same archive hashes to `5ccd1a89…` and does not match the pin. Verified by downloading each
artifact and hashing the member file:

| Staged name | Verified SHA-256 |
|---|---|
| `clipforge-dejavu-bold.ttf` | `b5d64817b6331723b5e59eaaa6db90057cbed58e9733f65687f110638192359f` |
| `clipforge-noto-cjk-bold.ttc` | `faa5f3656a78b2e2d450d27fe8382c778bc2b6bb5ea29c986664a6a435056ceb` |
| `clipforge-noto-arabic-bold.ttf` | `4e5462d2e8be880317b9f49b5b2da109ddb6a3563d91cc604b67f3535832a555` |

Staging them for a local run without installing system packages:

```bash
python scripts/bootstrap_fonts.py fetch --artifacts /tmp/font-artifacts
tar --zstd -xf /tmp/font-artifacts/ttf-dejavu-2.37+18+g9b5d1b2f-8-any.pkg.tar.zst -C /tmp/font-artifacts
tar --zstd -xf /tmp/font-artifacts/noto-fonts-cjk-20240730-1-any.pkg.tar.zst -C /tmp/font-artifacts
unzip -q /tmp/font-artifacts/NotoSansArabic-v2.013.zip -d /tmp/font-artifacts
python scripts/bootstrap_fonts.py stage --pack core --from /tmp/font-artifacts --dest /some/dir/staged
python scripts/bootstrap_fonts.py verify-only --pack core --dest /some/dir/staged
export CLIPFORGE_CAPTION_FONT_DIR=/some/dir/staged
```

The staging step still verifies every hash at render time, so a wrong build fails loudly instead of being
substituted. Debian and Ubuntu packages are **not** the same builds: `fonts-dejavu-core` 2.37-6 and 2.37-8 hash
differently from the pin, and the Noto CJK and Arabic files are packaged under different names there.

## Open item

`AmiriQuran.ttf` is pinned by hash and license in the lock, but the exact upstream artifact that produced that
build was never recorded. The lock marks it `unrecorded` with a note, `fetch` skips it, and `stage` still
verifies it if the file is present. Recording its source is owed before the Quran style can claim a
reproducible bootstrap.
