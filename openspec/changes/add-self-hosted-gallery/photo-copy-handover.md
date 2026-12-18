# Gallery proposal handover for photo-copy

## Goal and environment

Supplement to photo-copy/handovers/gallery-v2.md for the devcontainer agent. The gallery proposal uses revision 5d858cc. This records the owner's design decisions and grants no deployment or migration authority.

## Evidence already checked

Comparison with bfbd53d confirmed all four fixture records lost only hasUnset. Retain that change. No cloud UNSET concept or derived marker is needed. Keep cloud Trash and workspace Trash independent.

## Settled contract

- Keep source identifiers, aliases, paths and approval local. Combine verified albums across workspaces for identical file IDs. Preserve contributions absent from another workspace. No implicit removals.
- Filter by inclusive original capture day. Preserve offset and fractional precision in data.date, retain UTC browseSK and keep dateOrigin coupled to the chosen date. Fixture 1 belongs to January 1 despite sorting on December 31 UTC. Preserve missing-date semantics.
- Use host-provided HEIC decoding and optional locally installed FFmpeg for posters. Do not bundle those binaries. Prefer a decodable frame at one second with first-frame fallback. Report absent tools and unsupported formats per rendition. Preserve originals and allow resumable repair.
- Retain lossless conditional writes, identity and generation checks, independent cloudTrashed, indexed facets and durable gallery receipt isolation. Keep the isolated v2 migration on hold until both writers and IAM isolation pass.

## Checks requested for approved integration

Return updated fixture results for offset boundaries, multi-workspace album union, absent decoders, stale Restore and receipt replay. Document producer dependency setup, permissions, resumable conversion and measured 50,000-item performance. Use the original handover for further results.
