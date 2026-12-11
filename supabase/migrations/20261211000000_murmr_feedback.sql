-- Murmr: in-app feedback / bug reports (feedback session, 2026-12-11).
-- Lives in the shared draper-home project, schema `murmr`. Only the
-- murmr-feedback Edge Function (service role) reads or writes this table;
-- the app never talks to it directly. RLS is on with no policies, so anon
-- and signed-in users get nothing.
create schema if not exists murmr;
grant usage on schema murmr to service_role;

create table if not exists murmr.feedback (
  id                  uuid primary key default gen_random_uuid(),
  created_at          timestamptz not null default now(),
  kind                text not null check (kind in ('bug', 'idea', 'other')),
  message             text not null check (char_length(message) between 1 and 5000),
  email               text check (email is null or char_length(email) <= 254),
  install_id          text not null check (char_length(install_id) between 8 and 64),
  -- Filled once Google sign-in ships (accounts-sync). Optional on purpose.
  user_id             uuid references auth.users (id) on delete set null,
  app_version         text check (char_length(app_version) <= 40),
  os                  text check (char_length(os) <= 120),
  diagnostics         jsonb,
  client_ip_hash      text,
  github_issue_number integer,
  github_issue_url    text,
  github_error        text
);

create index if not exists feedback_install_recent on murmr.feedback (install_id, created_at desc);
create index if not exists feedback_ip_recent on murmr.feedback (client_ip_hash, created_at desc);
create index if not exists feedback_no_issue on murmr.feedback (created_at) where github_issue_number is null;

alter table murmr.feedback enable row level security;
revoke all on murmr.feedback from anon, authenticated;
grant select, insert, update on murmr.feedback to service_role;
