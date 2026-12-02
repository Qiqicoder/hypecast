export function SiteFooter() {
  return (
    <footer className="border-t border-border/80">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs leading-relaxed text-muted-foreground md:px-6">
        <p>
          Designed and built by{" "}
          <a className="underline decoration-border underline-offset-2 hover:text-foreground" href="https://ziyingqi.framer.website/">
            Ziying Qi
          </a>
          .{" "}
          <a className="underline decoration-border underline-offset-2 hover:text-foreground" href="https://x.com/ziying_qi">
            X
          </a>
          . Voices in a finished episode are AI-generated.
        </p>
        <p>
          AGPL-3.0. The pipeline follows{" "}
          <a className="underline decoration-border underline-offset-2 hover:text-foreground" href="https://github.com/miantiao-me/hacker-podcast">
            hacker-podcast
          </a>
          . Dialogue patterns come from{" "}
          <a className="underline decoration-border underline-offset-2 hover:text-foreground" href="https://github.com/souzatharsis/podcastfy">
            podcastfy
          </a>{" "}
          and{" "}
          <a className="underline decoration-border underline-offset-2 hover:text-foreground" href="https://github.com/gabrielchua/open-notebooklm">
            open-notebooklm
          </a>
          .
        </p>
      </div>
    </footer>
  )
}
