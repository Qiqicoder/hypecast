import type { Metadata } from "next"
import "@fontsource/bodoni-moda/500.css"
import "@fontsource/bodoni-moda/500-italic.css"
import "@fontsource/bodoni-moda/600.css"
import "@fontsource/bodoni-moda/600-italic.css"
import "@fontsource/dm-sans/400.css"
import "@fontsource/dm-sans/500.css"
import "@fontsource/dm-sans/600.css"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import { Providers } from "@/components/hc/providers"
import "./globals.css"

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "https://hypecast-zeta.vercel.app"),
  title: {
    default: "HypeCast",
    template: "%s · HypeCast",
  },
  description:
    "Reply @HypeCastAI under any X thread. Sisyphus explains what's actually new, Fern tells the story and asks the clarifying question, and every claim links to its source.",
  openGraph: {
    description: "Reply @HypeCastAI under any X thread. Sisyphus explains what's actually new, Fern tells the story and asks the clarifying question, and every claim links to its source.",
  },
  twitter: {
    description: "Reply @HypeCastAI under any X thread. Sisyphus explains what's actually new, Fern tells the story and asks the clarifying question, and every claim links to its source.",
  },
  authors: [{ name: "Ziying Qi" }],
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <Providers>
            <div className="flex min-h-screen flex-col">
              {process.env.HYPECAST_PAUSED === "true" && (
                <p className="bg-acid px-4 py-2 text-center text-[13px]">@HypeCastAI is paused on X. Episodes still play.</p>
              )}
              <SiteHeader />
              <div className="flex-1">{children}</div>
              <SiteFooter />
            </div>
        </Providers>
      </body>
    </html>
  )
}
