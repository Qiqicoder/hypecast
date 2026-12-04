import type { Metadata } from "next"
import { Geist, Geist_Mono, Newsreader } from "next/font/google"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import "./globals.css"

const sans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
})

const mono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
})

const display = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
})

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "https://hypecast-zeta.vercel.app"),
  title: {
    default: "HypeCast",
    template: "%s · HypeCast",
  },
  description:
    "Reply @HypeCastAI under any X thread and hear both sides. Sisyphus covers what's new, Fern tells the story, and every claim links to its source.",
  authors: [{ name: "Ziying Qi" }],
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`dark ${sans.variable} ${mono.variable} ${display.variable}`}>
      <body className="antialiased">
        <div className="flex min-h-screen flex-col">
          <SiteHeader />
          {process.env.HYPECAST_PAUSED === "true" && (
            <p className="bg-primary/15 px-4 py-2 text-center text-sm">
              HypeCast is paused. Queued takes stay put, and new mentions wait.
            </p>
          )}
          <div className="flex-1">{children}</div>
          <SiteFooter />
        </div>
      </body>
    </html>
  )
}
