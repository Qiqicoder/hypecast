import { Composer, type StoryHint } from "@/components/hc/composer"
import { getLatestReadyDaily } from "@/lib/daily/store"
import { SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site-copy"

export const dynamic = "force-dynamic"
const shareImage = { url: "/opengraph-image", width: 1200, height: 630, alt: SITE_TITLE }

export const metadata = {
  title: "Make a take",
  description: SITE_DESCRIPTION,
  openGraph: { title: SITE_TITLE, description: SITE_DESCRIPTION, images: [shareImage] },
  twitter: { card: "summary_large_image" as const, title: SITE_TITLE, description: SITE_DESCRIPTION, images: [shareImage] },
}

const X_POST = /^https:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status\/\d+/

/** Suggestions come from the latest Daily, so they are real and current, never placeholders. */
export default async function MakePage() {
  const daily = await getLatestReadyDaily().catch(() => null)
  const hints: StoryHint[] = (daily?.stories ?? []).slice(0, 5).map((story) => {
    const fromScript = (daily?.script?.lines ?? []).map((line) => line.sourceUrl ?? "").filter((url) => story.urls.includes(url))
    const post = [...story.urls, ...fromScript].find((url) => X_POST.test(url)) ?? null
    return { title: story.title, post }
  })
  return <Composer hints={hints} />
}
