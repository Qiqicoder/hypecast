/**
 * X Articles (long-form posts). The post's own `text` is only a t.co link to x.com/i/article/...,
 * and the body lives in the `article` object, which the API returns when tweet.fields includes
 * `article`. Use the article title and body as the source text.
 */
export interface RawArticle {
  title?: string
  plain_text?: string
  preview_text?: string
}

/** Title + full body of an X Article, or null when the post is not an article. */
export function articleSourceText(article: RawArticle | null | undefined): string | null {
  if (!article) return null
  const title = article.title?.trim() ?? ""
  const body = article.plain_text?.trim() || article.preview_text?.trim() || ""
  if (!title && !body) return null
  if (title && body && !body.startsWith(title)) return `${title}\n\n${body}`
  return body || title
}
