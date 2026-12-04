# Cover art style

Source: HypeCast spec 05, section 7 (per-episode cover system), and spec 06 language policy. This file is the data contract for `cover_hook` and `cover_motif`.

Scripts, audio, and transcripts are English only. Cover text is English only.

## Fields

The script generator returns, and the episode API exposes:

| Field | Rules |
| --- | --- |
| `cover_hook` | 2 to 5 words, at most 28 characters (spaces and punctuation count). Must name this episode's subject or its tension: a named product, company, model or study, or the question the hosts argue about. A colon or question mark is allowed and kept (e.g. `MedGemma 2: who decides?`). No dates, no hashtags, no emoji. Generic teasers are rejected, case-insensitive, also as substrings: "Hear me out", "What if", "Who's in control", "Who is in control", "A different angle", "Big news", "Let's talk", "Think again", "Plot twist", "Hot take", "The big question", "Game changer", "You won't believe". |
| `cover_image_url` | Nullable. `/api/covers/{id}` when a rendered square PNG cover is stored for the episode or take, otherwise `null`. The wide 1200×600 version is `/api/covers/{id}?format=wide`. |
| `cover_motif` | One of the category enum values below. It selects the geometric motif behind the cat line art on the 1200×1200 cover. |

On `GET /api/episodes/:id` these are top-level `cover_hook`, `cover_motif` and `cover_image_url`, and the hook and motif are also stored on the script object as `coverHook` / `coverMotif`. On `GET /api/e/:id` they are `cover_hook`, `cover_motif` and `cover_image_url`.

If the model omits a field, the pipeline fills it: the hook is clipped from the title, and the motif is inferred from keywords in the title and story titles. A hook that matches a banned phrase is discarded and replaced by the clipped title (`lib/cover-art.ts`, `normalizeCoverHook`).

Visual style: the per-episode cover look is being redefined. The mesh / Fraunces / icon-chip direction (v3, 2026-12-03) was rejected. Until a new visual spec arrives, the backend only provides a pluggable seam: `renderCover()` in `lib/cover/renderer.ts` (no renderer registered, returns `null`), PNG storage at `{id}-cover.png` / `{id}-cover-wide.png` in the audio bucket, and `GET /api/covers/:id`.

## Motif enum

Spec 05 §7.2 asks for 6–8 fixed graphics keyed off the day's title (examples: model, chip, open source, agent, robot). This enum is those five plus compute, policy, and data:

| Value | Use when the episode is mainly about |
| --- | --- |
| `model` | Models, checkpoints, weights, named LLMs |
| `chip` | GPUs, TPUs, silicon, semiconductor news |
| `open_source` | Open-source or open-weight releases |
| `agent` | Agents, tool use, orchestration |
| `robot` | Robots, humanoids, embodied systems |
| `compute` | Clusters, data centers, training or inference scale |
| `policy` | Regulation, law, export controls, formal policy |
| `data` | Datasets, crawls, training corpora |

The frontend chooses the matching geometry. The backend only stores the category.

## What the cover looks like (spec 05)

Square 1200×1200. Top label, central line-art cats over one geometric motif, a short title (the hook, at most three lines in the renderer), and host marks for Sisyphus and Fern. Background rotates among three light fills. Do not use an image model to invent a new illustration per episode.
