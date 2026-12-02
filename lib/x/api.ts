export function xApiBase(): string {
  return (process.env.X_API_BASE_URL?.trim() || "https://api.x.com").replace(/\/$/, "")
}
