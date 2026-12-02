import { permanentRedirect } from "next/navigation"

export default async function LegacyTakeRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  permanentRedirect(`/e/${id}`)
}
