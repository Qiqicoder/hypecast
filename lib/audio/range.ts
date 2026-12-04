export function rangedAudioResponse(
  audio: Buffer,
  request: Request,
  headers: Record<string, string>,
): { status: number; body: Uint8Array | null; headers: Record<string, string> } {
  const range = request.headers.get("range")
  const match = range ? /bytes=(\d+)-(\d*)/.exec(range) : null
  if (!match) {
    return { status: 200, body: new Uint8Array(audio), headers: { ...headers, "Content-Length": String(audio.length) } }
  }
  const start = Number(match[1])
  const end = match[2] ? Number(match[2]) : audio.length - 1
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= audio.length || end < start) {
    return {
      status: 416,
      body: null,
      headers: { "Content-Range": `bytes */${audio.length}`, "Accept-Ranges": "bytes" },
    }
  }
  const slice = audio.subarray(start, end + 1)
  return {
    status: 206,
    body: new Uint8Array(slice),
    headers: {
      ...headers,
      "Content-Range": `bytes ${start}-${end}/${audio.length}`,
      "Content-Length": String(slice.length),
    },
  }
}