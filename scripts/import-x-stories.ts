import { readFile } from "node:fs/promises"
import { ingestXStories, type XImportStory } from "../lib/collectors/x"

const file = process.argv[2]
if (!file) {
  console.error("Usage: npm run import:stories -- ./stories.json")
  process.exit(1)
}

const raw = JSON.parse(await readFile(file, "utf8")) as { stories?: XImportStory[] } | XImportStory[]
const stories = Array.isArray(raw) ? raw : raw.stories
if (!stories?.length) {
  console.error("The file needs a stories array, or it needs to be an array.")
  process.exit(1)
}

const imported = await ingestXStories(stories)
console.log(`Imported ${imported.length} X stories into ${process.env.HYPECAST_DATA_DIR || "the local data dir"}.`)
