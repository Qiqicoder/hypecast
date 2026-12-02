"use client"

import { useEffect, useState } from "react"
import { TakeScreen } from "@/components/take-screen"
import type { PublicTake } from "@/lib/flash/public-take"

const TERMINAL = new Set(["ready", "replied", "failed", "skipped"])

export function TakeLive({ id, initial }: { id: string; initial: PublicTake }) {
  const [data, setData] = useState(initial)
  const [waitedMs, setWaitedMs] = useState(0)
  const terminal = Boolean(data.found && data.status && TERMINAL.has(data.status))

  useEffect(() => {
    if (terminal) return
    if (!data.found && waitedMs >= 15_000) return
    const timer = window.setInterval(() => {
      setWaitedMs((value) => value + 2000)
      void fetch(`/api/e/${id}`, { cache: "no-store" })
        .then((response) => response.json())
        .then((payload: PublicTake) => setData(payload))
        .catch(() => undefined)
    }, 2000)
    return () => window.clearInterval(timer)
  }, [id, terminal, data.found, waitedMs])

  return <TakeScreen data={data} waitedMs={data.found ? 0 : waitedMs} />
}
