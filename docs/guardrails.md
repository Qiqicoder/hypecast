# HypeCast guardrails: never fake understanding

Added 2026-12-07 (Ziying), after the off-topic zhangbei take: the X Article was not read, and the
episode was built from pixel-art replies under it.

## Rule

1. **If we can't read the source, say so and don't generate.** Before any script call, check that the
   original post's own body is readable: the post text, a quoted post, a linked article or the X Article
   body. Replies, related posts and image captions never stand in for an unreadable article. If the
   body is missing or too short (under 25 characters or 5 words after links and @handles are removed),
   the take is skipped. The single reply is:
   `@handle We couldn't read the full post on this one. It doesn't count toward your 3 today.`
   followed by the footer `Automated · built by @ziying_qi`. The job is logged with
   `error = source_unreadable: ...`, which shows in `flash_log.error`.
2. **After the script, check that it is on topic (no model call).** Take the script's 6 most frequent
   content words, weighted by how often they appear, and score the share that appears (5-letter prefix
   match) in the sources: the original post plus the gathered replies, related posts and image captions.
   A mix is scored per story chapter, against that story's own sources, and the lowest story score
   counts. Below 0.35, the take is not shipped. The single reply is:
   `@handle Our take on this one didn't stay on topic, so we didn't post it. It doesn't count toward your 3 today.`
   plus the footer. Logged as `error = off_topic: score ...`. Mock scripts (tests, local) skip this check.
3. **If an off-topic take ever ships:** fix the reader, redo the episode in place at the same link, and
   send no second reply. The owner handles outreach personally.

## Tuning (stored takes, 2026-12-07)

| Take | Sufficiency (own body) | On-topic score |
|---|---|---|
| 5f9f30f8 Lattice | pass | 0.75 |
| 32b94cfc $200 subscription | pass | 0.53 |
| b0948142 crypto crash | pass | 0.86 |
| dd2fffdc 3-story mix | pass | 0.88 / 0.88 / 1.00 |
| 816cfe64 2-story mix | pass | 0.88 / 0.69 |
| eee8671a zhangbei redo (article read) | pass | 0.87 |
| eee8671a zhangbei v1 (backup, article not read) | **fail** | 0.30 (would also fail) |

## Research context

Research (replies and related posts) still runs for every take before the sufficiency check. It costs
paid X reads: up to 1 batch lookup plus, per story, one conversation search (about 8 replies) and one
related-post search (about 5 posts), capped at 3 X calls per story and 5 per job. Do not expand it
without reporting the cost first.
