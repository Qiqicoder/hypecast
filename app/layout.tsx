import type { Metadata } from "next"
import { SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site-copy"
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
    default: SITE_TITLE,
    template: "%s · HypeCast",
  },
  description: SITE_DESCRIPTION,
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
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
