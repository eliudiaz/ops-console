create table if not exists runs (
  id text primary key,
  status text not null,
  cloud text not null,
  updated_at timestamptz not null default now(),
  document jsonb not null
);

create index if not exists runs_status_idx on runs (status);
create index if not exists runs_cloud_idx on runs (cloud);

create table if not exists app_meta (
  key text primary key,
  value text not null
);
