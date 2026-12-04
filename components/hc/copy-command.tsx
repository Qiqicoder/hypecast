"use client"

import React, { useState } from "react"

/** Copies an X command such as "@HypeCastAI mix". Never calls the server (public page, no auth). */
export function CopyCommand({
  command,
  label,
  disabled = false,
  primary = false,
}: {
  command: string
  label: string
  disabled?: boolean
  primary?: boolean
}) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        void navigator.clipboard
          ?.writeText(command)
          .then(() => {
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1500)
          })
          .catch(() => undefined)
      }}
      className={
        primary
          ? "rounded-full bg-ink px-5 py-2.5 text-[14px] font-medium text-paper transition-colors hover:bg-[#33332e] disabled:cursor-not-allowed disabled:opacity-40"
          : "rounded-full border border-line px-3 py-1 text-[12px] text-ink/70 transition-colors hover:text-ink disabled:opacity-40"
      }
    >
      {copied ? "Copied" : label}
    </button>
  )
}
