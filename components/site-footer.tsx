import React from "react"
export function SiteFooter() {
  return (
    <footer className="hc-chrome mx-auto w-full max-w-[1240px] px-5 md:px-10">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line py-7 text-[12px]">
        <p>
          Created by{" "}
          <a className="underline decoration-line underline-offset-4 hover:decoration-ink" href="https://x.com/ziying_qi">
            Ziying Qi
          </a>
        </p>
        <p className="text-muted-foreground">
          Voices and scripts are AI-generated. Claims link to their sources.{" "}
          <a className="underline decoration-line underline-offset-4 hover:text-ink" href="https://github.com/Qiqicoder/hypecast">
            Source (AGPL)
          </a>
        </p>
        <a className="underline decoration-line underline-offset-4 hover:decoration-ink" href="https://x.com/HypeCastAI">
          @HypeCastAI
        </a>
      </div>
    </footer>
  )
}
