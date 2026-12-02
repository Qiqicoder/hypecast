import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

export function middleware(request: NextRequest) {
  const legacy = request.nextUrl.pathname.match(/^\/u\/[^/]+\/f\/([^/]+)\/?$/)
  if (legacy) {
    const url = request.nextUrl.clone()
    url.pathname = `/e/${legacy[1]}`
    return NextResponse.redirect(url, 301)
  }
  const response = NextResponse.next()
  response.headers.set("Cache-Control", "no-store")
  return response
}

export const config = {
  matcher: ["/u/:handle/f/:id", "/e/:path*", "/api/e/:path*"],
}
