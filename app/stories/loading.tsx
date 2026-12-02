export default function StoriesLoading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 md:px-6 md:py-12">
      <div className="h-4 w-28 rounded bg-muted" />
      <div className="mt-4 h-12 w-2/3 max-w-xl rounded bg-muted" />
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-64 rounded-2xl bg-card ring-1 ring-foreground/10" />
        ))}
      </div>
    </main>
  )
}
