import type { Metadata } from "next"
import { PersonalPageView } from "@/components/personal-page"
import { getPersonalPage } from "@/lib/x/page-data"

export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const { handle } = await params
  return { title: `@${handle}` }
}

export default async function UserPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params
  const data = await getPersonalPage(handle)
  return <PersonalPageView handle={handle} data={data} />
}
