import type { Metadata } from "next"
import { StoriesFeed } from "@/components/stories-feed"
import { getStoryFeed } from "@/lib/stories/feed"

export const metadata: Metadata = {
  title: "Today's desk",
  description: "AI stories with a short brief, and links to the sources.",
}

export const dynamic = "force-dynamic"

export default async function StoriesPage() {
  const feed = await getStoryFeed()
  return <StoriesFeed initial={feed} />
}
