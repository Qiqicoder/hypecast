import { NextResponse } from "next/server"
import { cronAuthorized } from "@/lib/x/cron"

export async function POST(request: Request) {
  const form = await request.formData()
  const secret = String(form.get("secret") ?? "")
  const ok = cronAuthorized(new Request("http://localhost/admin", { headers: { "x-cron-secret": secret } }))
  if (!ok) {
    return NextResponse.redirect(new URL("/admin?error=1", request.url), 303)
  }
  const response = NextResponse.redirect(new URL("/admin", request.url), 303)
  response.cookies.set("hypecast_admin", secret, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  })
  return response
}
