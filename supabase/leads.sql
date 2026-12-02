-- Leads from the portfolio contact form.
-- The site uses the public anon key, so anon may only INSERT, with basic validation.

create table if not exists public.leads (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name       text not null check (char_length(name) between 1 and 120),
  email      text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  service    text check (service in ('scraping', 'extension', 'website', 'other')),
  budget     text check (budget is null or budget in ('<100', '100-300', '300-1000', '1000+')),
  message    text not null check (char_length(message) between 10 and 4000),
  source     text check (source is null or char_length(source) <= 200),
  status     text not null default 'new' check (status in ('new', 'replied', 'won', 'lost', 'spam'))
);

create index if not exists leads_created_at_idx on public.leads (created_at desc);

alter table public.leads enable row level security;

drop policy if exists "anon can submit leads" on public.leads;
create policy "anon can submit leads"
  on public.leads
  for insert
  to anon
  with check (status = 'new');

grant insert (name, email, service, budget, message, source) on public.leads to anon;

-- Optional: get notified about new leads.
-- Dashboard → Database → Webhooks → on INSERT into public.leads → your Telegram bot / email function.
