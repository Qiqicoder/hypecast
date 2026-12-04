"use client"

import React from "react"
import { MotionConfig } from "motion/react"
import { AudioDockProvider } from "@/components/hc/audio-dock"

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <AudioDockProvider>{children}</AudioDockProvider>
    </MotionConfig>
  )
}
