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

The three hashes above are the stock Arch Linux packages, which is also why the
license paths recorded in `apps/renderer/scripts/caption-fonts.mjs` are under
`/usr/share/licenses`. Verified by downloading each package and hashing the file
it installs:

| Package | Version | File in package | Staged name | Verified SHA-256 |
|---|---|---|---|---|
| `ttf-dejavu` | `2.37+18+g9b5d1b2f-8` | `usr/share/fonts/TTF/DejaVuSans-Bold.ttf` | `clipforge-dejavu-bold.ttf` | matches pin |
| `noto-fonts` | `1:2026.12.01-1` | `usr/share/fonts/noto/NotoSansArabic-Bold.ttf` | `clipforge-noto-arabic-bold.ttf` | matches pin |
| `noto-fonts-cjk` | `20240730-1` | `usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc` | `clipforge-noto-cjk-bold.ttc` | matches pin |

Package downloads: `https://archlinux.org/packages/extra/any/ttf-dejavu/download/`,
`https://archlinux.org/packages/extra/any/noto-fonts/download/`,
`https://archlinux.org/packages/extra/any/noto-fonts-cjk/download/`.

Staging them for a local run without installing system packages:

```bash
mkdir -p /some/dir && cd /some/dir
for p in ttf-dejavu noto-fonts noto-fonts-cjk; do
  curl -sL -o "$p.pkg.tar.zst" "https://archlinux.org/packages/extra/any/$p/download/"
  tar --zstd -xf "$p.pkg.tar.zst"
done
mkdir -p staged
cp usr/share/fonts/TTF/DejaVuSans-Bold.ttf staged/clipforge-dejavu-bold.ttf
cp usr/share/fonts/noto/NotoSansArabic-Bold.ttf staged/clipforge-noto-arabic-bold.ttf
cp usr/share/fonts/noto-cjk/NotoSansCJK-Bold.ttc staged/clipforge-noto-cjk-bold.ttc
sha256sum staged/*   # must equal the pins in the table above
export CLIPFORGE_CAPTION_FONT_DIR=/some/dir/staged
```

The staging step still verifies every hash, so a wrong build fails loudly instead
of being substituted. Debian and Ubuntu packages are **not** the same builds:
`fonts-dejavu-core` 2.37-6 and 2.37-8 hash differently from the pin, and the
Noto CJK and Arabic files are packaged under different names there.
