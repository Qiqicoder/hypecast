"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { LanguageToggle } from "@/components/language-toggle"
import { useContentLanguage } from "@/components/content-language"
import { cn } from "cn"

const links = [
  { href: "/", label: "Studio" },
  { href: "/stories", label: "Today's desk" },
]

export function SiteHeader() {
  const pathname = usePathname()
  const { language, setLanguage } = useContentLanguage()

  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/75 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 md:px-6">
        <Link href="/" className="mr-auto flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-primary/15 ring-1 ring-primary/40">
            <WaveMark />
          </span>
          <span>
            <span className="block font-heading text-lg leading-none tracking-tight">HypeCast</span>
            <span className="mt-1 block text-[11px] tracking-wide text-muted-foreground uppercase">
              AI news, two hosts
            </span>
          </span>
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          {links.map((link) => {
            const active = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href)
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "rounded-full px-3 py-1.5 transition-colors",
                  active ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {link.label}
              </Link>
            )
          })}
        </nav>
        <LanguageToggle value={language} onChange={setLanguage} />
      </div>
    </header>
  )
}

function WaveMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1" y="6" width="2" height="4" rx="1" fill="currentColor" className="text-host" />
      <rect x="4.5" y="3" width="2" height="10" rx="1" fill="currentColor" className="text-host" />
      <rect x="8" y="5" width="2" height="6" rx="1" fill="currentColor" className="text-foreground/80" />
      <rect x="11.5" y="2.5" width="2" height="11" rx="1" fill="currentColor" className="text-skeptic" />
    </svg>
  )
}
