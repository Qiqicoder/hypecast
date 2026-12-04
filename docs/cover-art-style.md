# Cover art style

Source: HypeCast spec 05, section 7 (per-episode cover system), and spec 06 language policy. This file is the data contract for `cover_hook` and `cover_motif`.

Scripts, audio, and transcripts are English only. Cover text is English only.

## Fields

The script generator returns, and the episode API exposes:

| Field | Rules |
| --- | --- |
| `cover_hook` | 2–4 words, at most 24 characters. A plain noun phrase from the episode or take title. No trailing punctuation, no date, no question mark. |
| `cover_motif` | One of the category enum values below. It selects the geometric motif behind the cat line art on the 1200×1200 cover. |

On `GET /api/episodes/:id` these are top-level `cover_hook` and `cover_motif`, and they are also stored on the script object as `coverHook` / `coverMotif`. On `GET /api/e/:id` they are `cover_hook` and `cover_motif`.

If the model omits a field, the pipeline fills it: the hook is clipped from the title, and the motif is inferred from keywords in the title and story titles.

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
