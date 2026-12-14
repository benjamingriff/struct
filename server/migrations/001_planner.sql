begin;

create table planner_preferences (
  account_id text primary key,
  wake smallint not null,
  bed smallint not null,
  check (0 <= wake and wake < bed and bed <= 1440)
);

create table planner_chunks (
  account_id text not null,
  id text not null,
  title text not null,
  icon text not null,
  duration smallint not null check (duration between 1 and 1440),
  primary key (account_id, id)
);

-- One atomic snapshot per day. Blocks have their own IDs, details and completion,
-- with no live reference to a template or to tomorrow's preferences.
create table planner_days (
  account_id text not null,
  local_date date not null,
  revision integer not null check (revision > 0),
  wake smallint not null,
  bed smallint not null,
  blocks jsonb not null check (jsonb_typeof(blocks) = 'array'),
  primary key (account_id, local_date),
  check (0 <= wake and wake < bed and bed <= 1440)
);

commit;
