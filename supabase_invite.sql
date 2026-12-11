-- ME Pass Admin : MODE INVITÉ
-- À exécuter APRÈS supabase_setup.sql : Supabase > SQL Editor > New query > Run.
-- Avant d'utiliser le mode invité, activez aussi : Authentication > Sign In / Providers > « Allow anonymous sign-ins ».

-- 1) Tables ---------------------------------------------------------------
create table if not exists public.invites (            -- le code à 6 chiffres de chaque administrateur
  owner_id   uuid primary key references auth.users(id) on delete cascade,
  code       text not null,
  updated_at timestamptz not null default now()
);
create unique index if not exists invites_code_key on public.invites(code);

create table if not exists public.guests (              -- les téléphones invités (comptes anonymes) liés à un administrateur
  guest_id   uuid primary key references auth.users(id) on delete cascade,
  owner_id   uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.invite_attempts (     -- anti-devinette : 5 mauvais codes = blocage 15 minutes
  user_id      uuid primary key,
  fails        int  not null default 0,
  locked_until timestamptz
);

alter table public.invites         enable row level security;
alter table public.guests          enable row level security;
alter table public.invite_attempts enable row level security;   -- aucune policy : accessible uniquement par les fonctions ci-dessous

-- 2) Règles d'accès -------------------------------------------------------
drop policy if exists "invites_select_own" on public.invites;
create policy "invites_select_own" on public.invites for select to authenticated using (auth.uid() = owner_id);

drop policy if exists "guests_select" on public.guests;
create policy "guests_select" on public.guests for select to authenticated using (auth.uid() = guest_id or auth.uid() = owner_id);

drop policy if exists "guests_delete_owner" on public.guests;
create policy "guests_delete_owner" on public.guests for delete to authenticated using (auth.uid() = owner_id);

-- un invité peut LIRE (jamais écrire) les données de son administrateur
drop policy if exists "app_data_guest_select" on public.app_data;
create policy "app_data_guest_select" on public.app_data for select to authenticated
  using (exists (select 1 from public.guests g where g.guest_id = auth.uid() and g.owner_id = app_data.user_id));

-- 3) Fonctions ------------------------------------------------------------
-- code à 6 chiffres unique (usage interne)
create or replace function public.gen_invite_code() returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  loop
    c := lpad((abs(('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 1000000)::text, 6, '0');
    exit when not exists (select 1 from public.invites where code = c);
  end loop;
  return c;
end $$;

-- l'administrateur crée / change son code
create or replace function public.rotate_invite_code() returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c text;
begin
  if me is null then raise exception 'not authenticated'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception 'forbidden'; end if;
  c := public.gen_invite_code();
  insert into public.invites(owner_id, code, updated_at) values (me, c, now())
    on conflict (owner_id) do update set code = excluded.code, updated_at = now();
  return c;
end $$;

-- l'invité entre le code : il est rattaché à l'administrateur, puis le code change (usage unique)
create or replace function public.redeem_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); att public.invite_attempts%rowtype; own uuid;
begin
  if me is null then raise exception 'not authenticated'; end if;
  select * into att from public.invite_attempts where user_id = me;
  if found and att.locked_until is not null and att.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked');
  end if;

  select owner_id into own from public.invites where code = btrim(p_code);
  if own is null or own = me then
    insert into public.invite_attempts(user_id, fails) values (me, 1)
      on conflict (user_id) do update set fails = public.invite_attempts.fails + 1;
    update public.invite_attempts set locked_until = now() + interval '15 minutes', fails = 0
      where user_id = me and fails >= 5;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  delete from public.invite_attempts where user_id = me;
  insert into public.guests(guest_id, owner_id) values (me, own)
    on conflict (guest_id) do update set owner_id = excluded.owner_id;
  update public.invites set code = public.gen_invite_code(), updated_at = now() where owner_id = own;   -- le code change
  return jsonb_build_object('ok', true, 'owner', own);
end $$;

-- l'invité demande : « suis-je toujours invité, et chez qui ? » (null = accès retiré)
create or replace function public.guest_owner() returns uuid
language sql stable security definer set search_path = public as $$
  select owner_id from public.guests where guest_id = auth.uid()
$$;

-- l'invité peut seulement AJOUTER (un membre ou un tononkalo), jamais modifier ni supprimer
create or replace function public.guest_add(p_key text, p_item jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare own uuid; cur jsonb;
begin
  select owner_id into own from public.guests where guest_id = auth.uid();
  if own is null then raise exception 'not a guest'; end if;
  if p_key not in ('coffre.data.v2', 'tono_added') then raise exception 'key not allowed'; end if;
  if jsonb_typeof(p_item) <> 'object' or pg_column_size(p_item) > 200000 then raise exception 'bad item'; end if;

  if p_key = 'coffre.data.v2' then
    if coalesce(p_item ->> 'id', '') = '' then raise exception 'missing id'; end if;
    p_item := (p_item - 'role' - 'photo') || jsonb_build_object('role', 'normal');   -- un invité ne peut jamais créer d'admin
  elsif coalesce(btrim(p_item ->> 'titre'), '') = '' then
    raise exception 'missing title';
  end if;

  select value into cur from public.app_data where user_id = own and key = p_key for update;
  if cur is null or jsonb_typeof(cur) <> 'array' then cur := '[]'::jsonb; end if;

  if p_key = 'coffre.data.v2' then
    if exists (select 1 from jsonb_array_elements(cur) x where x ->> 'id' = p_item ->> 'id') then return false; end if;
    cur := jsonb_build_array(p_item) || cur;                                           -- en tête de liste
  else
    if exists (select 1 from jsonb_array_elements(cur) x where lower(btrim(x ->> 'titre')) = lower(btrim(p_item ->> 'titre'))) then return false; end if;
    cur := cur || jsonb_build_array(p_item);                                           -- à la fin
  end if;

  insert into public.app_data(user_id, key, value, updated_at) values (own, p_key, cur, now())
    on conflict (user_id, key) do update set value = excluded.value, updated_at = now();
  return true;
end $$;

-- 4) Droits d'exécution ---------------------------------------------------
revoke all on function public.gen_invite_code()          from public, anon, authenticated;
revoke all on function public.rotate_invite_code()       from public, anon;
revoke all on function public.redeem_invite(text)        from public, anon;
revoke all on function public.guest_owner()              from public, anon;
revoke all on function public.guest_add(text, jsonb)     from public, anon;
grant execute on function public.rotate_invite_code()    to authenticated;
grant execute on function public.redeem_invite(text)     to authenticated;
grant execute on function public.guest_owner()           to authenticated;
grant execute on function public.guest_add(text, jsonb)  to authenticated;
