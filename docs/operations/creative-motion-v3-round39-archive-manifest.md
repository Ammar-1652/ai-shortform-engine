# Round 39 archive manifest

Twelve films as delivered, each hashed from the file on disk on 2026-12-08 and paired with the
authorization it carries. Machine-readable twin: `creative-motion-v3-round39-archive-manifest.json`.

What each authorization establishes, stated plainly: it is a dimension-and-frame-count receipt for a
film that already existed. It was issued after the render in Round 39 and binds the staged direction
and scene files by hash, the frame count and the encoded artifact. It is not proof that the
authorization caused these bytes, and it is not a caption-clean claim: the caption check sampled two
frames of 182 (frames 91 and 181). Re-measured on every frame on 2026-12-08, eleven of the twelve
films are clean and `spacing-01-swiss-motion.mp4` is not: its three statement captions leave the
bottom of their declared region on frames 0 to 42, by up to 33.3 px. Section 10.11 of
`creative-motion-v3-round39-section10-consolidated.md` has the full table and the commands.

| archive file | sha256 | frames | size | fps | audio | authorization | direction |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `gps-01-swiss-motion.mp4` | `9c00236720a12ea38aa99d0f4a2ed56e338787cedd7922d278945ded3b15a339` | 182 | 1080x1920 | 30/1 | 0 | `142e6335-9a94-46a4-b5b9-ccfc49463738` | `direction-film-swiss-final9` |
| `gps-02-whiteboard.mp4` | `8a8f8dc5b209ceb6eb2ebc68f78c2200ecb1aa9085a1fb02f717c88d98294c21` | 182 | 1080x1920 | 30/1 | 0 | `7c4b6472-e384-473b-a687-98b8db1d052b` | `direction-film-whiteboard-final11` |
| `gps-03-iso-infographic.mp4` | `1aa23277ae5e3c4b78938c9b4375fc99a108a42bf730814e7b3e3f93f4e83b84` | 182 | 1080x1920 | 30/1 | 0 | `02a95241-43be-4c6e-b1c6-b7e47b244f17` | `direction-film-iso-final17` |
| `gps-04-dark-keynote.mp4` | `c36a8c6312c2679ee0eff0fa013a5b9aef16590679aea37e6748f17afdc87954` | 182 | 1080x1920 | 30/1 | 0 | `268e77fc-6785-45e5-8624-27b45a07b34d` | `direction-film-keynote-final21` |
| `gps-05-blueprint.mp4` | `140fa9e6121907ce612d87368d76b0606273689b4627ab5f82ab04bb22d05217` | 182 | 1080x1920 | 30/1 | 0 | `510c8859-8135-457f-8ee7-cd026eb80c29` | `direction-film-blueprint-final19` |
| `gps-06-pictogram-motion.mp4` | `73cf0685c17be3afbeeb0c2549b2b04838f8aa893f8de7a8d1e5e8ac063456fc` | 182 | 1080x1920 | 30/1 | 0 | `0a7099ce-fe49-4f2f-a341-f4b40a9dd70d` | `direction-film-pictogram-final10` |
| `spacing-01-swiss-motion.mp4` | `3e04f613cc4467e41631a5af6cb9c6961f84ebfd7634faab83e405184aa1f498` | 182 | 1080x1920 | 30/1 | 0 | `72a66856-3c26-40e8-b57e-2f98c26d12f9` | `direction-film-swiss-spacing-6` |
| `spacing-02-whiteboard.mp4` | `53492cc47915d4cc4ccd418aef2a55db814fff1928a5e72006024d5676344975` | 182 | 1080x1920 | 30/1 | 0 | `7fec4910-ed93-43ec-a97a-ba4cde6da73e` | `direction-film-whiteboard-spacing-9` |
| `spacing-03-iso-infographic.mp4` | `8b481ccecb78ec49b3e781df3814f58c4fde403f43a5d9c489213f2ef43b3eb5` | 182 | 1080x1920 | 30/1 | 0 | `7f228166-bc4b-41e2-83a4-da9e0af78d55` | `direction-film-iso-spacing-15` |
| `spacing-04-dark-keynote.mp4` | `84e96cd2e34637184640615508a2eac66d3699195244c3401bd4a9583ed3ccf2` | 182 | 1080x1920 | 30/1 | 0 | `9f188996-66de-442b-a772-0807ee5e8b7b` | `direction-film-keynote-spacing-18` |
| `spacing-05-blueprint.mp4` | `c3b8f3bcc53c88cd22dbb295f948a411b2d055bacbbf9b6cf0964371cdfa654e` | 182 | 1080x1920 | 30/1 | 0 | `0cab6314-1f7f-4b5e-8397-fae58e537faa` | `direction-film-blueprint-spacing-17` |
| `spacing-06-pictogram-motion.mp4` | `0a7b7e6aa28f146c2eeebbd1e89462326ba2f6043bb3ee93f8f37b1a6a3800b2` | 182 | 1080x1920 | 30/1 | 0 | `c3b3c95c-a6fd-4582-9737-a616ae210056` | `direction-film-pictogram-spacing-8` |

The authorization column records what the Round 39 receipt bound: frame count, width and height.
It does not establish that the authorization caused these bytes, and this manifest does not claim it.
Round 40 section 7 replaces that path with a pre-render authorization and an output receipt bound to it.
