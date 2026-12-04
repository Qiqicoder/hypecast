# Cover art style (v4: bright cut-paper on a soft blend)

Source: Ziying's cover production guide (palette-from-ziying.md) and cover-art-style-v4.md, approved by Ziying on 2026-12-03 10:23 PM PT (title weight Bodoni Moda 700; reference sample `v4-gen/out/dec2_square_1600.png`). Replaces the rejected v3 mesh / Fraunces / icon-chip direction.

Scripts, audio, and transcripts are English only. Cover text is English only.

## Fields

The script generator returns, and the episode API exposes:

| Field | Rules |
| --- | --- |
| `cover_hook` | 2 to 5 words, at most 28 characters (spaces and punctuation count). Must name this episode's subject or its tension: a named product, company, model or study, or the question the hosts argue about. A colon or question mark is allowed and kept (e.g. `MedGemma 2: who decides?`). No dates, no hashtags, no emoji. Generic teasers are rejected, case-insensitive, also as substrings: "Hear me out", "What if", "Who's in control", "Who is in control", "A different angle", "Big news", "Let's talk", "Think again", "Plot twist", "Hot take", "The big question", "Game changer", "You won't believe". |
| `cover_image_url` | Nullable. `/api/covers/{id}` (v4 cover, 1600×1600 PNG) when a rendered cover is stored for the episode or take, otherwise `null`. Other exports: `/api/covers/{id}?format=thumb` (400×400) and `/api/covers/{id}?format=og` (1200×630). Old `?format=square` / `?format=wide` map to `cover` / `og`. |
| `cover_motif` | One of Ziying's section 3 values below. It selects the cut-paper motif on the cover. |

On `GET /api/episodes/:id` these are top-level `cover_hook`, `cover_motif` and `cover_image_url`, and the hook and motif are also stored on the script object as `coverHook` / `coverMotif`. On `GET /api/e/:id` they are `cover_hook`, `cover_motif` and `cover_image_url`.

If the model omits a field, the pipeline fills it: the hook is clipped from the title, and the motif is inferred from keywords in the title and story titles. A hook that matches a banned phrase is discarded and replaced by the clipped title (`lib/cover-art.ts`, `normalizeCoverHook`).

## 1. In one line

A **bright, soft background** in 2 of Ziying's colors (a subtle Superhuman-style blend, or a flat field when that's cleaner), a **large charcoal Roboto Serif ExtraBold (800) title top-left** with no shadow or outline, the small DM Sans 600 kicker `HYPECAST DAILY` plus ✳ top-right, and **one cut-paper charcoal motif** from her section 3 library in the lower part, with at most one small contrast-color object.

## 2. What changed from v3

| v3 (rejected) | v4 |
|---|---|
| Dark mesh from a derived "second tier" (median L* ≈ 47-53) | Bright blend from her palette, colors at their own lightness or lighter (median L* ≈ 64-81) |
| Cream title with a soft dark halo | Charcoal `#22221F` title, **no shadow, glow or outline** |
| Frosted icon chips (quote-mark logo + glyph) | Removed. Cut-paper charcoal motif restored (section 3 of her guide) |
| Fraunces / later Bodoni Moda 700 | **Roboto Serif ExtraBold 800** (2026-12-03: Bodoni hairline horizontals were too thin to read), kicker **DM Sans 600** |
| Dark tone guard | Removed. Never darken |

## 3. Palette (her guide, section 2)

| Name | Hex | Role | Charcoal text contrast |
|---|---|---|---|
| Orange 鲜橙 | `#F58646` | background / object | 6.4:1 |
| Cornflower 矢车菊蓝 | `#668CF5` | background / object | 5.0:1 |
| Acid 酸黄 | `#E7ED72` | background / object | 12.7:1 |
| Sage 灰绿 | `#86BCA3` | background | 7.4:1 |
| Peach 土桃 | `#F2B295` | small accent only, no large pink areas | 8.8:1 |
| Ivory 象牙白 | `#FAF9F5` | beam, paper slip | n/a |
| Charcoal 炭黑 | `#22221F` | main silhouette, title text | n/a |

Rules kept from her guide:
- Background comes from Orange, Cornflower, Acid, Sage. **No two neighboring episodes share a background color.**
- 2-3 main colors per cover. Charcoal is the main silhouette, plus one contrast-color small object: orange background → blue; blue → yellow or orange; yellow → blue and orange; sage → orange and blue.
- Her two favorite mocks are the blue hand (`Who's in control?`) and the acid ringed planet (`What if?`). Match their style.

## 4. Background: bright, soft blend

- **Blend of 2 colors** (occasionally 3) from the palette, each **at its own lightness or lightened toward Ivory**. **Never darken**: no tone guard, no dark vignette, no dark middle.
- Blend in OKLab so the middle of the blend stays clean, not muddy.
- Large, soft fields anchored in opposite corners (e.g. top-left one color, bottom-right the other), softly blurred. Seeded per episode (`sha256(episode_id|colors|size)`), so re-renders are identical.
- **Fine grain only**: monochrome noise, sigma ≈ 1.4 (0-255 scale). Her guide's "light screen-print grain".
- **Pairs that stay clean**: Acid + Sage, Orange + Peach (Peach light), Cornflower + a lightened Cornflower, Sage + Ivory, Acid + Ivory.
- **Pairs to avoid**: Cornflower + Acid (the middle turns pale green-grey), Cornflower + Peach (lavender-grey middle).
- **Flat field** is fine when it reads cleaner (her mocks are flat). Use the flat option for very busy motifs.

Sample backgrounds:
- Dec 2: Acid `#E7ED72` top-left → Sage `#86BCA3` bottom-right.
- Dec 3: Cornflower `#668CF5` → Cornflower lightened 30% toward Ivory.

## 5. Typography (her guide, section 4)

| Role | Font | Settings |
|---|---|---|
| Title (hook) | **Roboto Serif ExtraBold 800** | optical size 144 (display). Charcoal `#22221F`. One word may be italic (Roboto Serif ExtraBold Italic 800). Line-height ≈ 0.9. Top-left. Low stroke contrast, sturdy horizontals (readable when the 1600 cover is shown at 400 px). Replaced Bodoni Moda 700 on 2026-12-03 after Ziying found its hairlines too thin. Comparison of Young Serif, Roboto Serif 800 and Source Serif 4 Black: `cover-art/font-compare/`. |
| Kicker `HYPECAST DAILY` | **DM Sans 600** | uppercase, tracking +0.14em, charcoal. Takes: `HYPECAST TAKE`. |
| Top-right ✳ | drawn mark | charcoal, as in her mocks |

- **No shadow, glow, outline or stroke on any text.**
- **Safe margin 7-9%** on all sides. Samples use 8%.
- Title size on the 1600 px square: about 210-220 px (13-14% of the width). It's limited by the longest line fitting inside the margins.
- Bodoni Moda 700 was tried and rejected (2026-12-03 11:04 PM PT): its hairline horizontals were too thin to read. The title face is now a low-contrast heavy serif, not a shadow or outline on Bodoni.

## 6. Motif: cut-paper charcoal object (her guide, section 3)

The icon chips are gone. Each cover gets **one cut-paper motif** chosen by `cover_motif`, from her fixed library:

| `cover_motif` | Object | Metaphor |
|---|---|---|
| `launch` | spotlight + empty stage / microphone | debut |
| `debate` | two armchairs facing each other | conversation, different angles |
| `agents` | reaching hand + spark / remote | who's in control |
| `compute` | stacked blocks, plug, lightning | energy |
| `open` | key, open door or window, opened box | openness |
| `policy` | fence, scales, traffic cone | boundaries |
| `research` | ringed planet, telescope, ladder | far away |
| `business` | coin stack, hot-air balloon | betting |

- Max 3 objects per cover. Charcoal main silhouette + at most **one small contrast-color object**.
- If the same category appears two days running, change the object or the viewpoint.
- **Samples** are drawn in code as simple, clean cut-paper silhouettes (Dec 2: ringed planet; Dec 3: two armchairs + small table lamp). **Production uses the image model** per spec 05 (text-free illustration); the template then overlays title and kicker.
- **Overlap rules (her section 4):** an object may cover at most the last letter or the period of the title (like the lamp over the period in `out.`). It must never cover a whole word. In her mocks `contr?` was hidden by the hand and `minds` cut by the bottom edge, and both became unreadable when small.

Sample motif choices:
- **Dec 2, "Claude Use Wellbeing Study"** → `research` → ringed planet: cornflower planet, charcoal ring, one small charcoal sparkle. Meaning: a study looking out at something far off and asking whether it's real.
- **Dec 3, "Google releases MedGemma 2 for clinical tools"** → `debate` → two armchairs facing each other with a small acid table lamp between them. Meaning: two sides on "who decides?" (clinician vs model; the episode notes hospitals take on the liability). `launch` (spotlight) was tried and rejected: the beam crossed the title.

## 7. Layouts

### 7.1 Square cover, 1600 × 1600 (her section 5)
```
┌────────────────────────────────┐  margin 8% (128 px)
│ HYPECAST DAILY              ✳  │  DM Sans 600, ~38 px
│                                │
│ Claude study:                  │  Roboto Serif ExtraBold 800, charcoal,
│ real signal?                   │  2 lines, top-left
│                                │
│                                │
│          [cut-paper motif]     │  lower ~40%, charcoal + 1 accent
└────────────────────────────────┘
```

### 7.2 OG, 1200 × 630 (her section 5: left = cover, right = title and date)
```
┌───────────────────────┬──────────────────────────┐
│ [square cover, 630²]  │ DEC 3, 2026              │
│  kicker, hook,        │                          │
│  motif                │ Google releases          │
│                       │ MedGemma 2 for           │  episode title,
│                       │ clinical tools           │  Roboto Serif ExtraBold 800
└───────────────────────┴──────────────────────────┘
```
- One continuous background across both halves (no seam).
- The left square repeats the hook, so the right side carries the **full episode title**. This is the duplication her guide's section 7 asks Ziying about ("use one title per episode?"). If she unifies them, the right side can drop the title or use a short subtitle.

### 7.3 Thumbnail, 400 × 400 (her section 5)
Same illustration, **no title**, main object enlarged and centered. Used in lists at 72-112 px.

### 7.4 Files
WebP for cover/thumb/og; the OG image also as JPEG for X compatibility (her section 5).

## 8. Hook rules

1. **2-5 words, max 28 characters** (spaces and punctuation count). 2 lines on the square cover.
2. **About this episode**: names the subject (product, company, model, study) or the tension the hosts argue about.
3. Question mark and colon allowed. No dates, no hashtags, no emoji, no "HypeCast".
4. At most one italic word: the tension word.
5. **Banned generic teasers** (also as substrings): "Hear me out", "What if", "Who's in control", "A different angle", "Big news", "Let's talk", "Think again", "Plot twist", "Hot take", "Game changer", "The big question". Her mocks use these phrases, but she asked to restrict them.

| Real episode / story | Good hook | Bad hook |
|---|---|---|
| Dec 2: *Claude Use Wellbeing Study* | `Claude study: real signal?` | `Hear me out.` |
| Dec 3: *Google releases MedGemma 2 for clinical tools* | `MedGemma 2: who decides?` | `Who's in control?` |
| Dec 3 story: *MiniMax launches M4, with open weights still to come* | `MiniMax M4: open weights?` | `What if?` |
| Dec 3 story: *OpenEuroLLM releases fully open Prelude 9B* | `Prelude 9B: open, for real` | `Big news in AI` |

## 9. Minimal-cover takeaways (research before designing v4)

Looked at show and episode art from Search Engine, 99% Invisible (incl. its "100 Objects" series), The Daily (NYT), Lenny's Podcast, and Ben's Bites / Every / Platformer post covers.

- **One flat, bright color field + one object.** Search Engine (red/green cut shapes), 99% Invisible's "100 Objects" (cream field, one illustrated object, one title block) and Lenny's (peach) all read instantly at small sizes. [Search Engine](https://podcasts.apple.com/us/podcast/search-engine/id1614253637), [99% Invisible](https://podcasts.apple.com/us/podcast/99-invisible/id394775318), [100 Objects #26](https://99percentinvisible.org/?p=48744), [Lenny's](https://podcasts.apple.com/us/podcast/lennys-podcast-product-career-growth/id1627920305).
- **The object is literal and specific.** A purity ring, an AOL disc, a window frame: you can name it. Decorative icons with no referent (like the v3 chips) don't earn their space. [100 Objects #22 AOL Disc](https://99percentinvisible.org/?p=48719).
- **Lots of empty space around the type; the title is the first read.** The Daily uses a bright blue-to-yellow gradient with just its wordmark. Clean type with air feels premium, not plain. [The Daily](https://podcasts.apple.com/us/podcast/the-daily/id1200361736).
- **Fixed frame, changing content.** Lenny's keeps the peach ground and script wordmark and swaps the guest; 99pi's series keeps the bands and swaps the object. The series is recognizable while each episode differs. Ben's Bites post covers use sparse line drawings on white. [Ben's Bites](https://www.bensbites.com/), [Every Sunday Digest](https://every.substack.com/p/the-sunday-digest-strap-in).
- **Small marks stay tiny.** A kicker and one small symbol (✳) are enough branding. No extra badges, chips or labels. Design guides agree: one focal point, at least ~8% margin, and a check at thumbnail size ([Nvoka type-led cover brief](https://nvoka.com/library/nvoka-type-led-podcast-cover-art-without-a-photo), [Podmuse 2026 guide](https://www.podmuse.com/post/podcast-cover-art-design)).

Note: an X search for image posts from podcast/newsletter accounts returned mostly screenshots and memes, not designed covers, so the references above come from podcast feeds and newsletter archives.

## 10. Do / don't

| Do | Don't |
|---|---|
| Bright backgrounds from her palette, at own lightness or lighter | Dark mesh, dark vignette, tone guard |
| Soft, subtle blend in OKLab, or a flat field | Muddy middle (Cornflower + Acid, Cornflower + Peach) |
| Charcoal Roboto Serif ExtraBold 800 title, top-left, 7-9% margin | Cream text on mid-tone, text shadow, glow, outline |
| One cut-paper charcoal motif from her section 3 + at most one accent object | Icon chips, quote-mark chips, meaningless glyphs |
| Object overlaps at most the last letter / period | Object covering a whole word or cut by the edge |
| Hook about this episode, 2-5 words, ≤ 28 chars | "Hear me out.", "What if?", other generic teasers |
| Fine grain at most | Heavy noise, streaks |

## 11. Critical review of the v4 samples

- **Bright?** Yes. Background lightness L* ≈ 87 (Dec 2) and 62 (Dec 3). The v3 mesh had a median of ≈ 47-53 including its dark areas.
- **Clean?** Yes. Two colors, fine grain, one motif, no chips.
- **Readable?** Charcoal on the backgrounds: min 8.5:1 (Dec 2), 4.95:1 (Dec 3). At 96 px both square hooks are readable. Bodoni's hairlines were later judged too thin; the title face is now Roboto Serif ExtraBold 800.
- **Does the object mean something?** Dec 2 planet = research/far-off study: yes, and it echoes her favorite acid-planet mock. Dec 3 two armchairs = two sides on "who decides?": yes, and it echoes her orange chairs mock. The code-drawn chairs are simpler and blockier than her mock's chairs; production art from the image model should match the mock more closely.
- **OG:** the right-side episode title is small (≈ 56 px) because the right half is only 570 px wide, and it repeats "MedGemma 2" from the left cover.


## Ziying approved v4 (12/3 10:23 PM PT)
- Title weight was Bodoni Moda 700 (600 hairlines too thin at small sizes). No shadow or outline.
- Reference sample: v4-gen/out/dec2_square_1600.png (acid to sage blend with the ringed planet). She loves this one.

## Title face update (12/3 11:04 PM PT)
- Ziying: Bodoni's horizontals are still too thin, the type is hard to read; please change the face. She also asked to use Grok for motif images and what it costs.
- Default title face is now **Roboto Serif ExtraBold 800** (+ ExtraBold Italic for the one italic word), chosen as the most legible of three OFL candidates at 400 px. The comparison (Young Serif Regular, Roboto Serif 800, Source Serif 4 Black) is at `/workspace/hypecast-notes/cover-art/font-compare/`.

## Backend implementation (pipeline-owned)

- Renderer: `lib/cover/v4-renderer.ts` (`V4CoverRenderer`), registered on the seam with `registerV4CoverRenderer()` (`lib/cover/register.ts`) from the daily publish path.
- Background: `lib/cover/background.ts` (OKLab blend, Pillow-compatible blur/resize in `lib/cover/pil.ts`, numpy-compatible seeded RNG in `lib/cover/nprng.ts`). Color rotation by date: `lib/cover/palette-rotation.ts`.
- Text: glyph paths from bundled OFL fonts in `assets/fonts/` (Roboto Serif ExtraBold 800 + italic, DM Sans 600) via fontkit (`lib/cover/text.ts`), so no system fonts are needed on Vercel.
- Motif: one image-model call per episode (`lib/cover/motif-image.ts`), chroma-keyed to transparency and cached as `{id}-motif.png` (+ `{id}-motif.json` with prompt/provider/model/style). Provider is `COVER_MOTIF_PROVIDER=xai|gemini`; if unset, xAI (`grok-imagine-image-2.0`, $0.04 / 1K low image) is used when `XAI_API_KEY` is set, otherwise Gemini (`gemini-3.1-flash-lite-image`). If the call fails, quota is exhausted, or the key is missing, the bundled static motif for the enum is used (`lib/cover/static-motifs.ts`). Publishing is never blocked. `COVER_MOTIF_IMAGE=off` disables model calls.
- Exports and storage (audio bucket, plus local `data/covers`): `{id}-cover.png` 1600×1600, `{id}-thumb.png` 400×400, `{id}-og.png` 1200×630. Served by `GET /api/covers/:id?format=cover|thumb|og`.
