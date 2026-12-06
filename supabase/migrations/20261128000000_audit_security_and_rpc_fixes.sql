-- Audit security & RPC hardening fixes (2026-11-28)

-- 1. Pure helper functions for array element limits, text sanitization, and bottle-photo URL ownership
create or replace function public.text_array_elements_within_limit(
  p_arr text[],
  p_max_len int
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    bool_and(elem is not null and char_length(elem) <= p_max_len),
    true
  )
  from unnest(coalesce(p_arr, '{}'::text[])) as elem;
$$;

create or replace function public.sanitize_text_array(
  p_arr text[],
  p_max_items int,
  p_max_len int
)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    array(
      select val
      from (
        select
          nullif(
            left(
              btrim(regexp_replace(coalesce(x, ''), '[\x00-\x1F\x7F]', ' ', 'g')),
              p_max_len
            ),
            ''
          ) as val,
          ord
        from unnest(coalesce(p_arr, '{}'::text[])) with ordinality as t(x, ord)
      ) s
      where val is not null
      order by ord
      limit p_max_items
    ),
    '{}'::text[]
  );
$$;

create or replace function public.is_valid_user_bottle_photo_url(
  p_url text,
  p_user_id uuid
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    p_url is not null
    and p_user_id is not null
    and char_length(p_url) <= 1000
    and p_url !~ '\.\.'
    and (
      p_url ~ ('^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/(public|sign)/bottle-photos/' || p_user_id::text || '/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$')
      or p_url ~ ('^http://(127\.0\.0\.1|localhost)(:[0-9]+)?/storage/v1/object/(public|sign)/bottle-photos/' || p_user_id::text || '/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$')
      or p_url ~ ('^' || p_user_id::text || '/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$')
    );
$$;

-- 2. Deduplicate public.wines canonically, enforce unique canonical index, and bound array element lengths (#9)
do $$
begin
  -- Normalize existing array element lengths if any legacy outliers exist before adding CHECK
  update public.wines
     set varietals = public.sanitize_text_array(varietals, 25, 100),
         tasting_notes = public.sanitize_text_array(tasting_notes, 25, 100),
         food_pairings = public.sanitize_text_array(food_pairings, 25, 120)
   where not public.text_array_elements_within_limit(varietals, 100)
      or not public.text_array_elements_within_limit(tasting_notes, 100)
      or not public.text_array_elements_within_limit(food_pairings, 120);

  -- Repoint wine_logs from duplicate catalog rows to the oldest canonical wine_id
  with ranked as (
    select
      id,
      min(id) over (
        partition by lower(btrim(producer)), lower(btrim(name)), coalesce(vintage, 0)
      ) as canonical_id
    from public.wines
  ),
  dups as (
    select id, canonical_id
    from ranked
    where id <> canonical_id
  )
  update public.wine_logs wl
     set wine_id = d.canonical_id
    from dups d
   where wl.wine_id = d.id;

  -- Delete orphaned duplicate catalog rows in a separate statement after FK repointing
  with ranked as (
    select
      id,
      min(id) over (
        partition by lower(btrim(producer)), lower(btrim(name)), coalesce(vintage, 0)
      ) as canonical_id
    from public.wines
  ),
  dups as (
    select id
    from ranked
    where id <> canonical_id
  )
  delete from public.wines w
   using dups d
   where w.id = d.id;
end $$;

drop index if exists public.wines_lookup_idx;
create unique index if not exists wines_canonical_unique_idx
  on public.wines (lower(btrim(producer)), lower(btrim(name)), coalesce(vintage, 0));

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'wines_array_element_lengths_check'
  ) then
    alter table public.wines
      add constraint wines_array_element_lengths_check check (
        public.text_array_elements_within_limit(varietals, 100)
        and public.text_array_elements_within_limit(tasting_notes, 100)
        and public.text_array_elements_within_limit(food_pairings, 120)
      );
  end if;
end $$;

-- 3. Replace wine_logs_bounds_check_old (remove hardcoded project URL) and enforce per-user photo_url ownership (#22)
alter table public.wine_logs drop constraint if exists wine_logs_bounds_check_old;
alter table public.wine_logs drop constraint if exists wine_logs_bounds_check;

alter table public.wine_logs
  add constraint wine_logs_bounds_check check (
    (tasting_notes is null or char_length(tasting_notes) <= 4000)
    and (purchase_location is null or char_length(purchase_location) <= 200)
    and (price_paid is null or (price_paid >= 0 and price_paid <= 1000000))
    and (photo_url is null or char_length(photo_url) <= 1000)
    and public.text_array_elements_within_limit(flavor_tags, 60)
  );

create or replace function public.enforce_wine_logs_photo_ownership()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.photo_url is not null and (
    tg_op = 'INSERT'
    or new.photo_url is distinct from old.photo_url
    or new.user_id is distinct from old.user_id
  ) then
    if not public.is_valid_user_bottle_photo_url(new.photo_url, new.user_id) then
      raise exception 'Photo must belong to the signed-in user';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists wine_logs_enforce_photo_ownership_trg on public.wine_logs;
create trigger wine_logs_enforce_photo_ownership_trg
  before insert or update on public.wine_logs
  for each row
  execute function public.enforce_wine_logs_photo_ownership();

-- 4. Atomic save_confirmed_wine_and_log with p_status & p_flavor_tags (#9, #14)
drop function if exists public.save_confirmed_wine_and_log(
  bigint, text, text, int, text, text, text, text, text, text[], numeric,
  text, text, text, text, text[], text, text[], text, text, text,
  numeric, numeric, text, int, text, text
);

create or replace function public.save_confirmed_wine_and_log(
  p_wine_id bigint default null,
  p_producer text default null,
  p_name text default null,
  p_vintage int default null,
  p_wine_type text default 'red',
  p_region text default null,
  p_sub_region text default null,
  p_country text default null,
  p_appellation text default null,
  p_varietals text[] default '{}'::text[],
  p_abv numeric default null,
  p_body text default null,
  p_tannin text default null,
  p_acidity text default null,
  p_sweetness text default null,
  p_tasting_notes text[] default '{}'::text[],
  p_summary text default null,
  p_food_pairings text[] default '{}'::text[],
  p_serving_temp text default null,
  p_decant_time text default null,
  p_drinking_window text default null,
  p_rating numeric default null,
  p_price_paid numeric default null,
  p_purchase_location text default null,
  p_bottles_on_hand int default 1,
  p_personal_notes text default null,
  p_photo_url text default null,
  p_status text default 'cellar',
  p_flavor_tags text[] default '{}'::text[]
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_final_wine_id bigint;
  v_log_id bigint;
  v_clean_producer text;
  v_clean_name text;
  v_wine_type text;
  v_status text;
  v_bottles_on_hand int;
  v_rating numeric;
  v_flavor_tags text[];
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  v_clean_producer := left(btrim(regexp_replace(coalesce(p_producer, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 200);
  v_clean_name := left(btrim(regexp_replace(coalesce(p_name, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 200);

  if v_clean_producer = '' or v_clean_name = '' then
    raise exception 'Producer and wine name are required';
  end if;

  v_status := lower(btrim(coalesce(p_status, 'cellar')));
  if v_status not in ('cellar', 'tasted', 'wishlist') then
    raise exception 'Invalid status';
  end if;

  v_wine_type := lower(btrim(coalesce(p_wine_type, 'red')));
  if v_wine_type not in ('red', 'white', 'rose', 'sparkling', 'dessert', 'fortified', 'orange') then
    v_wine_type := 'red';
  end if;

  if p_photo_url is not null
     and not public.is_valid_user_bottle_photo_url(p_photo_url, v_user_id) then
    raise exception 'Photo must belong to the signed-in user';
  end if;

  if v_status <> 'cellar' then
    v_bottles_on_hand := 0;
  else
    v_bottles_on_hand := greatest(0, least(coalesce(p_bottles_on_hand, 1), 1000));
  end if;

  if v_status = 'wishlist' then
    v_rating := null;
    v_flavor_tags := '{}'::text[];
  else
    v_rating := p_rating;
    v_flavor_tags := public.sanitize_text_array(p_flavor_tags, 20, 60);
  end if;

  if p_wine_id is not null then
    select w.id
      into v_final_wine_id
      from public.wines w
     where w.id = p_wine_id
       and lower(btrim(w.producer)) = lower(v_clean_producer)
       and lower(btrim(w.name)) = lower(v_clean_name)
       and coalesce(w.vintage, 0) = coalesce(p_vintage, 0)
     limit 1;
  end if;

  if v_final_wine_id is null then
    select w.id
      into v_final_wine_id
      from public.wines w
     where lower(btrim(w.producer)) = lower(v_clean_producer)
       and lower(btrim(w.name)) = lower(v_clean_name)
       and coalesce(w.vintage, 0) = coalesce(p_vintage, 0)
     limit 1;
  end if;

  if v_final_wine_id is null then
    insert into public.wines (
      producer,
      name,
      vintage,
      wine_type,
      region,
      sub_region,
      country,
      appellation,
      varietals,
      abv,
      body,
      tannin,
      acidity,
      sweetness,
      tasting_notes,
      summary,
      food_pairings,
      serving_temp,
      decant_time,
      drinking_window,
      created_by
    )
    values (
      v_clean_producer,
      v_clean_name,
      p_vintage,
      v_wine_type,
      nullif(left(btrim(regexp_replace(coalesce(p_region, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 200), ''),
      nullif(left(btrim(regexp_replace(coalesce(p_sub_region, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 200), ''),
      nullif(left(btrim(regexp_replace(coalesce(p_country, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 100), ''),
      nullif(left(btrim(regexp_replace(coalesce(p_appellation, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 200), ''),
      public.sanitize_text_array(p_varietals, 20, 80),
      p_abv,
      nullif(left(btrim(regexp_replace(coalesce(p_body, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 50), ''),
      nullif(left(btrim(regexp_replace(coalesce(p_tannin, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 50), ''),
      nullif(left(btrim(regexp_replace(coalesce(p_acidity, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 50), ''),
      nullif(left(btrim(regexp_replace(coalesce(p_sweetness, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 50), ''),
      public.sanitize_text_array(p_tasting_notes, 20, 80),
      nullif(left(btrim(regexp_replace(coalesce(p_summary, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 2000), ''),
      public.sanitize_text_array(p_food_pairings, 20, 100),
      nullif(left(btrim(regexp_replace(coalesce(p_serving_temp, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 100), ''),
      nullif(left(btrim(regexp_replace(coalesce(p_decant_time, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 100), ''),
      nullif(left(btrim(regexp_replace(coalesce(p_drinking_window, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 100), ''),
      v_user_id
    )
    on conflict (lower(btrim(producer)), lower(btrim(name)), coalesce(vintage, 0)) do nothing
    returning id into v_final_wine_id;

    if v_final_wine_id is null then
      select w.id
        into v_final_wine_id
        from public.wines w
       where lower(btrim(w.producer)) = lower(v_clean_producer)
         and lower(btrim(w.name)) = lower(v_clean_name)
         and coalesce(w.vintage, 0) = coalesce(p_vintage, 0)
       limit 1;
    end if;
  end if;

  insert into public.wine_logs (
    user_id,
    wine_id,
    status,
    rating,
    price_paid,
    purchase_location,
    bottles_on_hand,
    flavor_tags,
    tasting_notes,
    photo_url
  )
  values (
    v_user_id,
    v_final_wine_id,
    v_status,
    v_rating,
    p_price_paid,
    nullif(left(btrim(regexp_replace(coalesce(p_purchase_location, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 200), ''),
    v_bottles_on_hand,
    v_flavor_tags,
    nullif(left(btrim(regexp_replace(coalesce(p_personal_notes, ''), '[\x00-\x1F\x7F]', ' ', 'g')), 4000), ''),
    p_photo_url
  )
  returning id into v_log_id;

  return v_log_id;
end;
$$;

revoke all on function public.save_confirmed_wine_and_log(
  bigint, text, text, int, text, text, text, text, text, text[], numeric,
  text, text, text, text, text[], text, text[], text, text, text,
  numeric, numeric, text, int, text, text, text, text[]
) from public, anon;

grant execute on function public.save_confirmed_wine_and_log(
  bigint, text, text, int, text, text, text, text, text, text[], numeric,
  text, text, text, text, text[], text, text[], text, text, text,
  numeric, numeric, text, int, text, text, text, text[]
) to authenticated;

-- 5. Restrict consume_ai_quota strictly to service_role and block direct client inserts on ai_scan_logs (#22)
drop function if exists public.consume_ai_quota(text, int);

create or replace function public.consume_ai_quota(
  p_user_id uuid,
  p_action text,
  p_max_per_hour int default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recent_count int;
  v_limit int;
begin
  if p_user_id is null then
    raise exception 'User ID is required';
  end if;

  if p_action not in ('scan', 'corky') then
    raise exception 'Invalid quota action';
  end if;

  v_limit := case when p_action = 'scan' then 25 else 40 end;

  perform pg_advisory_xact_lock(hashtext(p_user_id::text || ':' || p_action));

  select count(*)
    into v_recent_count
    from public.ai_scan_logs
   where user_id = p_user_id
     and action = p_action
     and created_at >= (now() - interval '1 hour');

  if v_recent_count >= v_limit then
    return false;
  end if;

  insert into public.ai_scan_logs (user_id, action)
  values (p_user_id, p_action);

  return true;
end;
$$;

revoke all on function public.consume_ai_quota(uuid, text, int) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, text, int) to service_role;

drop policy if exists "ai_scan_logs_insert_own" on public.ai_scan_logs;
revoke insert on public.ai_scan_logs from authenticated, anon;
