"use client"

import React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { motion, useScroll, useTransform } from "motion/react"

const links = [
  { href: "/", label: "Daily", match: (path: string) => path === "/" || path.startsWith("/d") },
  { href: "/make", label: "Make a take", match: (path: string) => path.startsWith("/make") || path.startsWith("/e/") },
]

export function SiteHeader() {
  const pathname = usePathname()
  const { scrollY } = useScroll()
  const border = useTransform(scrollY, [0, 40], ["rgba(220,220,211,0)", "rgba(220,220,211,1)"])
  const bg = useTransform(scrollY, [0, 40], ["rgba(250,249,245,0)", "rgba(250,249,245,0.86)"])

  return (
    <motion.header
      className="hc-chrome sticky top-0 z-30 border-b pt-[env(safe-area-inset-top)] backdrop-blur-md"
      style={{ borderColor: border, backgroundColor: bg }}
    >
      <div className="mx-auto flex h-14 md:h-[68px] max-w-[1240px] items-center gap-3 px-4 md:gap-6 md:px-10">
        <Link href="/" className="group mr-auto inline-flex items-center gap-2" aria-label="HypeCast home">
          <span className="font-serif text-[26px] font-semibold tracking-[-0.06em] sm:text-[30px]">HypeCast</span>
          <span className="hc-spin hc-asterisk text-[24px] leading-none text-orange transition-transform group-hover:scale-110" aria-hidden="true">
            {"✳︎"}
          </span>
        </Link>
        <nav className="flex items-center gap-0.5 text-[15px] md:gap-1 md:text-[14px]">
          {links.map((link) => {
            const active = link.match(pathname)
            const pill = link.href === "/make"
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={
                  pill
                    ? `group ml-1 inline-flex items-center gap-2 rounded-full px-3.5 py-2.5 whitespace-nowrap sm:ml-2 sm:px-4 transition-colors ${active ? "bg-ink text-paper" : "bg-[#eeede6] hover:bg-[#e5e4dc]"}`
                    : "relative px-3 py-2"
                }
              >
                {link.label}
                {pill ? (
                  <span className="inline-block text-[16px] leading-none transition-transform duration-300 group-hover:rotate-90" aria-hidden="true">
                    +
                  </span>
                ) : null}
                {!pill && active ? (
                  <motion.span layoutId="nav-underline" className="absolute inset-x-3 -bottom-0.5 h-px bg-ink" />
                ) : null}
              </Link>
            )
          })}
        </nav>
      </div>
    </motion.header>
  )
}
