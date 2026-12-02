"use client"

import React, { useState } from "react"

export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="rounded-full border border-border px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground"
      onClick={() => {
        void navigator.clipboard.writeText(url).then(() => {
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1500)
        })
      }}
    >
      {copied ? "Copied" : "Copy link"}
    </button>
  )
}
