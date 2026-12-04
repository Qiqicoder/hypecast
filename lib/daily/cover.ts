export function coverSvg(input: { title: string; subtitle: string; keywords: string[] }): string {
  const hue = hash(input.title) % 360
  const words = input.keywords
    .map((word) => escapeXml(word))
    .filter(Boolean)
    .slice(0, 4)
  const chips = words
    .map(
      (word, index) =>
        `<text x="96" y="${760 + index * 64}" fill="#f4f1ea" font-size="36" font-family="Georgia, serif">${word}</text>`,
    )
    .join("")
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200">
  <rect width="1200" height="1200" fill="hsl(${hue} 28% 12%)"/>
  <rect x="72" y="72" width="1056" height="1056" fill="none" stroke="hsl(${hue} 42% 58%)" stroke-width="4"/>
  <text x="96" y="220" fill="hsl(${hue} 42% 68%)" font-size="28" font-family="Georgia, serif" letter-spacing="4">HYPECAST DAILY</text>
  <text x="96" y="420" fill="#f4f1ea" font-size="72" font-family="Georgia, serif">${escapeXml(input.title).slice(0, 60)}</text>
  <text x="96" y="520" fill="#c8c2b4" font-size="32" font-family="Georgia, serif">${escapeXml(input.subtitle)}</text>
  ${chips}
</svg>`
}

function hash(value: string): number {
  let total = 0
  for (const char of value) total = (total * 33 + char.charCodeAt(0)) % 360
  return total
}

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}
