import { ImageResponse } from "next/og"

export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          background: "#14120b",
          color: "#f4f1ea",
          padding: "72px",
        }}
      >
        <div style={{ fontSize: 28, letterSpacing: 6, textTransform: "uppercase", color: "#d7a15f" }}>HypeCast</div>
        <div style={{ fontSize: 84, marginTop: 16, lineHeight: 1 }}>60-second debate</div>
      </div>
    ),
    size,
  )
}
