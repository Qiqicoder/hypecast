# Music licenses

The placeholder beds in `public/audio/` are original procedural tones written for HypeCast. They are not recordings of anyone else's music. There is no third-party source URL.

| File | What it is | Author | License |
| --- | --- | --- | --- |
| `public/audio/intro.mp3` | About 3.2s quiet two-note pad used before the open | HypeCast | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `public/audio/sting.mp3` | About 0.45s rising tone between voiced groups | HypeCast | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `public/audio/outro.mp3` | About 2.4s closing pad after the last line | HypeCast | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

Generated as 24 kHz, 16-bit, mono sine waves with a short fade, then encoded to 128 kbps constant-bitrate MP3. You can reuse them commercially under CC0.

To swap them without a code change, upload replacements to the `hypecast-audio` bucket at `music/intro.mp3`, `music/sting.mp3`, and `music/outro.mp3`. The worker uses a Storage object when it is there, and these files when it is not. Levels are in `config/podcast-format.json`. See `AGENTS.md`.
