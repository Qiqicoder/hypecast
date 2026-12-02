export interface XReferencedTweet {
  type: "replied_to" | "quoted" | "retweeted"
  id: string
}

export interface XUser {
  id: string
  username: string
  name?: string
  createdAt?: string
  profileImageUrl?: string
  protected?: boolean
}

export interface XPost {
  id: string
  text: string
  authorId: string
  conversationId: string
  createdAt: string
  referencedTweets?: XReferencedTweet[]
  author?: XUser
  visibility?: "public" | "protected"
}

export interface MentionsPage {
  posts: XPost[]
  users: XUser[]
  newestId?: string
}

export interface XReply {
  id: string
  inReplyTo: string
  text: string
}

export interface XClient {
  getMentions(sinceId?: string): Promise<MentionsPage>
  getPost(id: string): Promise<XPost | null>
  searchConversation(conversationId: string, max?: number): Promise<XPost[]>
  replyTo(postId: string, text: string): Promise<XReply>
}

export type MentionStatus =
  | "queued"
  | "built"
  | "skipped_not_reply"
  | "skipped_young"
  | "skipped_no_avatar"
  | "skipped_duplicate"
  | "skipped_quota"
  | "unsubscribed"

export interface XUserRecord {
  xUserId: string
  handle: string
  plan: "free"
  createdAt: string
  unsubscribedAt?: string
}

export interface MentionRecord {
  postId: string
  xUserId: string
  conversationId: string
  status: MentionStatus
  createdAt: string
  ackText?: string
}

export interface PersonalEpisode {
  id: string
  xUserId: string
  date: string
  audioUrl: string
  transcriptJson: import("@/lib/types").Script
}
