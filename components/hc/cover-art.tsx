import React, { useId } from "react"
import { Asterisk } from "@/components/hc/brand-mark"
import type { CoverArtKind, CoverTheme } from "@/components/hc/episode-data"

const BG: Record<CoverTheme, string> = {
  orange: "#f58646",
  blue: "#668cf5",
  yellow: "#e7ed72",
  green: "#86bca3",
}

/**
 * Editorial cut-paper cover (spec 05 §5). No cats, no host names.
 * `variant="thumb"` drops the title so list thumbnails stay legible.
 */
export function CoverArt({
  title,
  theme,
  art,
  label = "HYPECAST DAILY",
  sticker,
  variant = "full",
  className = "",
}: {
  title: string
  theme: CoverTheme
  art: CoverArtKind
  label?: string
  sticker?: string
  variant?: "full" | "thumb"
  className?: string
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "")
  // Keep contrast: no blue planet on a blue page, no yellow sun on a yellow page.
  const kind: CoverArtKind = theme === "blue" && art === "orb" ? "hands" : theme === "yellow" && art === "hands" ? "orb" : art
  const words = title.trim().split(/\s+/)
  const last = words.pop() ?? ""
  return (
    <div
      className={`hc-cover ${className}`}
      style={{ ["--cover-bg" as string]: BG[theme], containerType: "inline-size" }}
      role="img"
      aria-label={`Cover: ${title}`}
    >
      {variant === "full" ? (
        <>
          <div className="hc-cover-top hc-d3" style={{ fontSize: "max(8px, 3cqw)" }}>
            <span>{label}</span>
            <Asterisk size={Math.round(16)} className="hc-cover-asterisk" />
          </div>
          <div className="hc-cover-title hc-d3" style={{ fontSize: words.join(" ").length <= 8 ? "14cqw" : words.join(" ").length <= 14 ? "12.5cqw" : "10.5cqw" }}>
            {words.join(" ")} {words.length ? <br /> : null}
            <em>{last}</em>
          </div>
        </>
      ) : null}
      <Art kind={kind} id={id} thumb={variant === "thumb"} />
      {variant === "full" && sticker ? (
        <span
          className="absolute right-[5%] bottom-[7%] z-[3] -rotate-[8deg] bg-paper px-[2.4cqw] py-[1.4cqw] tracking-[0.08em]"
          style={{ fontSize: "max(8px, 2.3cqw)" }}
        >
          {sticker}
        </span>
      ) : null}
    </div>
  )
}

function Art({ kind, id, thumb }: { kind: CoverArtKind; id: string; thumb: boolean }) {
  const filter = (
    <defs>
      <filter id={`paper-${id}`}>
        <feTurbulence type="fractalNoise" baseFrequency=".055" numOctaves="2" seed="3" result="noise" />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.8" />
      </filter>
    </defs>
  )
  // Thumbnails zoom into the main object so it still reads at 72 px.
  const viewBox = thumb ? (kind === "chairs" ? "20 150 460 340" : kind === "hands" ? "120 160 340 340" : "90 170 400 330") : "0 0 500 500"
  if (kind === "chairs") {
    return (
      <svg className="hc-cover-art" viewBox={viewBox} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {filter}
        <g className="hc-d1">
          <path className="beam" d="M286 198L81 480H446L322 195Z" fill="#faf9f5" />
        </g>
        <g className="hc-d2" filter={`url(#paper-${id})`}>
          <path d="M276 176L326 169L333 198L283 207Z" fill="#22221f" />
          <g className="chair-left" fill="#22221f">
            <path d="M42 321L126 295L156 365L181 352L202 398L105 438L83 390L62 395Z" />
            <path d="M82 390L106 385L121 473L108 477ZM173 401L188 395L204 460L190 464Z" />
            <path d="M61 331L121 313L141 364" fill="none" stroke="#f58646" strokeWidth="3" />
          </g>
          <g className="chair-right" fill="#22221f">
            <path d="M327 309L444 332L430 399L407 400L403 440L300 422L304 378L324 380Z" />
            <path d="M311 419L328 423L318 483L305 481ZM386 431L402 434L410 485L397 483Z" />
            <path d="M343 322L430 341L418 384" fill="none" stroke="#f58646" strokeWidth="3" />
          </g>
          <path d="M237 400L273 390L280 398L276 424L239 426Z" fill="#668cf5" />
          <path d="M257 423L252 468M231 470L277 470" stroke="#22221f" strokeWidth="5" />
        </g>
      </svg>
    )
  }
  if (kind === "hands") {
    return (
      <svg className="hc-cover-art" viewBox={viewBox} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {filter}
        <g className="hc-d1">
          <circle className="orb" cx="373" cy="325" r="108" fill="#e7ed72" />
        </g>
        <g className="hc-d2"><g className="cutout" filter={`url(#paper-${id})`}>
          <path d="M-20 391L67 336L155 377L183 319L225 291L243 303L222 338L243 315L259 329L242 358L270 343L282 362L243 412L186 440L110 437L48 486Z" fill="#faf9f5" />
          <path d="M290 499L282 419L318 364L328 294L342 286L353 296L351 338L365 294L382 290L390 304L374 356L397 324L415 324L421 341L396 386L405 368L425 371L430 389L399 444L399 500Z" fill="#22221f" />
        </g></g>
        <path className="spark hc-d3" d="M277 251L240 271L268 283L243 308" stroke="#f58646" strokeWidth="10" fill="none" />
      </svg>
    )
  }
  return (
    <svg className="hc-cover-art" viewBox={viewBox} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {filter}
      <g className="hc-d2"><g className="orb">
        <ellipse cx="295" cy="352" rx="158" ry="124" fill="#668cf5" transform="rotate(-28 295 352)" />
        <ellipse cx="295" cy="352" rx="180" ry="47" fill="none" stroke="#22221f" strokeWidth="20" transform="rotate(-28 295 352)" />
        <circle cx="295" cy="352" r="75" fill="#f58646" />
        <path d="M261 321L318 337L280 384Z" fill="#faf9f5" />
      </g></g>
      <g className="hc-d1"><g className="cutout" fill="#22221f">
        <path d="M70 253L79 277L105 279L84 295L89 321L68 307L45 319L52 293L32 276L59 275Z" />
        <path d="M427 201L432 217L449 219L436 229L438 246L424 236L409 242L415 227L404 215L420 214Z" />
      </g></g>
    </svg>
  )
}
