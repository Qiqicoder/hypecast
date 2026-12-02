import type { Metadata } from "next"
import { PersonalPageView } from "@/components/personal-page"
import { getPersonalEpisode } from "@/lib/x/page-data"

export const dynamic = "force-dynamic"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string; date: string }>
}): Promise<Metadata> {
  const { handle, date } = await params
  return { title: `@${handle} · ${date}` }
}

export default async function UserDatePage({ params }: { params: Promise<{ handle: string; date: string }> }) {
  const { handle, date } = await params
  const data = await getPersonalEpisode(handle, date)
  return <PersonalPageView handle={handle} data={data} focusDate={date} />
}
