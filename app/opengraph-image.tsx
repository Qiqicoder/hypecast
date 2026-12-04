import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { ImageResponse } from "next/og"
import { SITE_TITLE } from "@/lib/site-copy"

export const alt = SITE_TITLE
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

async function font(pkg: string, file: string) {
  return readFile(join(process.cwd(), "node_modules", pkg, "files", file))
}

export default async function OpenGraphImage() {
  const [serif, sans] = await Promise.all([
    font("@fontsource/bodoni-moda", "bodoni-moda-latin-600-normal.woff"),
    font("@fontsource/dm-sans", "dm-sans-latin-500-normal.woff"),
  ])

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#FAF9F5",
          color: "#22221F",
          padding: "88px 104px 92px",
        }}
      >
        <div
          style={{
            display: "flex",
            fontFamily: "DM Sans",
            fontSize: 26,
            fontWeight: 500,
            letterSpacing: "0.16em",
          }}
        >
          HypeCast
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            fontFamily: "Bodoni Moda",
            fontSize: 92,
            fontWeight: 600,
            lineHeight: 1.04,
            letterSpacing: "-0.03em",
          }}
        >
          <div style={{ display: "flex" }}>Less scrolling.</div>
          <div style={{ display: "flex" }}>More listening.</div>
        </div>
        <div
          style={{
            display: "flex",
            fontFamily: "DM Sans",
            fontSize: 28,
            fontWeight: 500,
            letterSpacing: "-0.01em",
            color: "#3F3F3A",
          }}
        >
          Just tag me. @HypeCastAI
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Bodoni Moda", data: serif, weight: 600, style: "normal" },
        { name: "DM Sans", data: sans, weight: 500, style: "normal" },
      ],
    },
  )
}
