-- OAuth 2.0 user-context tokens for the @HypeCastAI bot.
-- Access tokens expire in about two hours. Each refresh returns a new
-- refresh token, and that new pair replaces this row.

create table if not exists public.x_bot_tokens (
  id text primary key,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table public.x_bot_tokens enable row level security;

-- No anon policies. The Next.js server uses the service role key.
