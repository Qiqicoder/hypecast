import { listAlerts } from "@/lib/flash/store"
import { hypecastPaused, pacificDay } from "@/lib/flash/limits"
import { usageFor } from "@/lib/flash/store"
import { cronAuthorized } from "@/lib/x/cron"
import { cookies } from "next/headers"

export const dynamic = "force-dynamic"

export default async function AdminPage() {
  const jar = await cookies()
  const cookie = jar.get("hypecast_admin")?.value ?? ""
  const headerOk = cronAuthorized(new Request("http://localhost/admin", { headers: { "x-cron-secret": cookie } }))
  if (!headerOk) {
    return (
      <main className="mx-auto max-w-md px-4 py-16">
        <h1 className="font-heading text-3xl">Admin</h1>
        <p className="mt-3 text-sm text-muted-foreground">Enter the cron secret. It stays in an httpOnly cookie.</p>
        <form className="mt-6 flex flex-col gap-3" action="/api/admin/session" method="post">
          <input
            className="rounded-xl border border-border bg-card px-3 py-2 text-sm"
            name="secret"
            type="password"
            autoComplete="current-password"
            required
          />
          <button className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground" type="submit">
            Open
          </button>
        </form>
      </main>
    )
  }

  const day = pacificDay(new Date())
  const usage = await usageFor(day)
  const alerts = (await listAlerts()).filter((alert) => alert.day === day)
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 md:px-6">
      <h1 className="font-heading text-4xl">Today</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {day} Pacific. {hypecastPaused() ? "Replies are paused." : "Replies are on."}
      </p>
      <dl className="mt-6 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
        <Stat label="Replies" value={usage.replies} />
        <Stat label="Reads" value={usage.reads} />
        <Stat label="Audio" value={usage.audio} />
        <Stat label="Users" value={usage.users.length} />
      </dl>
      <h2 className="mt-8 text-sm font-medium">Alerts</h2>
      {alerts.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No cap alert today.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {alerts.map((alert) => (
            <li key={alert.id} className="rounded-xl bg-card px-4 py-3 text-sm ring-1 ring-foreground/10">
              {alert.message}
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-heading text-2xl">{value}</dd>
    </div>
  )
}
