-- Road backend. Lives inside a Supabase project shared with another app, so every
-- object is prefixed with road_ and PostGIS is kept out of the public schema.
-- Safe to run more than once.

create extension if not exists postgis with schema extensions;

-- Every jolt a phone reports.
create table if not exists public.road_hits (
  id text primary key,
  device_id text not null,
  lat double precision not null,
  lng double precision not null,
  heading double precision not null default -1,
  speed double precision not null default 0,
  peak_g double precision not null,
  hit_at timestamptz not null,
  received_at timestamptz not null default now(),
  geog extensions.geography(Point, 4326)
    generated always as (extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography) stored
);
create index if not exists road_hits_geog_idx on public.road_hits using gist (geog);

-- One row per pothole, built from hits.
create table if not exists public.road_potholes (
  id uuid primary key default gen_random_uuid(),
  lat double precision not null,
  lng double precision not null,
  heading double precision not null default -1,
  severity int not null default 1,          -- 1 = moderate, 2 = severe
  hit_count int not null default 1,
  device_count int not null default 1,
  status text not null default 'open',      -- open | patched
  first_seen timestamptz not null default now(),
  last_hit timestamptz not null default now(),
  geog extensions.geography(Point, 4326)
    generated always as (extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography) stored
);
create index if not exists road_potholes_geog_idx on public.road_potholes using gist (geog);

-- Each new hit joins the pothole within 10 metres, or starts a new one.
create or replace function public.road_merge_hit()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  target uuid;
begin
  select p.id into target
  from road_potholes p
  where st_dwithin(p.geog, new.geog, 10)
  order by st_distance(p.geog, new.geog)
  limit 1;

  if target is null then
    insert into road_potholes (lat, lng, heading, severity, first_seen, last_hit)
    values (new.lat, new.lng, new.heading, case when new.peak_g >= 0.9 then 2 else 1 end, new.hit_at, new.hit_at);
  else
    update road_potholes p
    set hit_count = p.hit_count + 1,
        last_hit = greatest(p.last_hit, new.hit_at),
        severity = greatest(p.severity, case when new.peak_g >= 0.9 then 2 else 1 end),
        status = 'open',
        device_count = (
          select count(distinct h.device_id)
          from road_hits h
          where st_dwithin(h.geog, p.geog, 10)
        )
    where p.id = target;
  end if;
  return new;
end;
$$;

drop trigger if exists road_hits_merge on public.road_hits;
create trigger road_hits_merge
after insert on public.road_hits
for each row execute function public.road_merge_hit();

-- Potholes around a point, for the phone's nearby list.
-- While you are the only tester, min_devices stays at 1.
-- Raise it to 3 once several people are driving, so one phone's mistake never reaches the map.
create or replace function public.road_nearby_potholes(
  p_lat double precision,
  p_lng double precision,
  p_radius_m double precision default 5000,
  min_devices int default 1
)
returns table (
  id uuid,
  lat double precision,
  lng double precision,
  heading double precision,
  severity int,
  hit_count int,
  last_hit timestamptz
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select p.id, p.lat, p.lng, p.heading, p.severity, p.hit_count, p.last_hit
  from road_potholes p
  where p.status = 'open'
    and p.device_count >= min_devices
    and st_dwithin(p.geog, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, p_radius_m);
$$;

-- Phones may add hits and read potholes through the function above. Nothing else.
alter table public.road_hits enable row level security;
alter table public.road_potholes enable row level security;

drop policy if exists "phones can add road hits" on public.road_hits;
create policy "phones can add road hits" on public.road_hits for insert to anon, authenticated with check (true);

revoke all on public.road_hits from public, anon, authenticated;
revoke all on public.road_potholes from public, anon, authenticated;
grant insert on public.road_hits to anon, authenticated;

revoke all on function public.road_merge_hit() from public, anon, authenticated;
revoke all on function public.road_nearby_potholes(double precision, double precision, double precision, int) from public;
grant execute on function public.road_nearby_potholes(double precision, double precision, double precision, int) to anon, authenticated;
