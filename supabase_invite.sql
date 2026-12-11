-- ME Pass Admin : MODE INVITÉ (code à 6 chiffres)
-- À coller dans Supabase > SQL Editor > New query, puis cliquer sur « Run ».
-- (À faire APRÈS supabase_setup.sql.)  Aucun réglage supplémentaire n'est nécessaire.

-- ---------- tables (aucune règle d'accès directe : tout passe par les fonctions plus bas) ----------
create table if not exists public.invite_codes (
  owner      uuid primary key references auth.users(id) on delete cascade,
  code       text not null,
  updated_at timestamptz not null default now()
);
create unique index if not exists invite_codes_code_key on public.invite_codes(code);

create table if not exists public.guests (
  token      text primary key,
  owner      uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.invite_attempts (
  id bigserial primary key,
  at timestamptz not null default now()
);

alter table public.invite_codes    enable row level security;
alter table public.guests          enable row level security;
alter table public.invite_attempts enable row level security;

-- ---------- outils internes ----------
create or replace function public._new_code() returns text
language sql volatile set search_path = public as $$
  select lpad((abs(('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 1000000)::text, 6, '0')
$$;

create or replace function public._guest_owner(p_token text) returns uuid
language sql stable security definer set search_path = public as $$
  select owner from public.guests where token = p_token
$$;

-- ---------- côté PROPRIÉTAIRE (compte connecté) ----------
create or replace function public.my_invite_code() returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select code into c from public.invite_codes where owner = auth.uid();
  if c is null then
    c := public._new_code();
    insert into public.invite_codes(owner, code) values (auth.uid(), c);
  end if;
  return c;
end $$;

create or replace function public.new_invite_code() returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  c := public._new_code();
  insert into public.invite_codes(owner, code) values (auth.uid(), c)
    on conflict (owner) do update set code = excluded.code, updated_at = now();
  return c;
end $$;

create or replace function public.revoke_guests() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  delete from public.guests where owner = auth.uid();
end $$;

-- ---------- côté INVITÉ (sans compte) ----------
-- Entrer le code : renvoie un jeton d'invité, et le code change aussitôt (usage unique).
create or replace function public.redeem_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o uuid; t text;
begin
  delete from public.invite_attempts where at < now() - interval '1 day';
  if (select count(*) from public.invite_attempts where at > now() - interval '10 minutes') >= 8 then
    return jsonb_build_object('error', 'locked');          -- trop d'essais ratés : on bloque 10 minutes
  end if;
  select owner into o from public.invite_codes where code = btrim(p_code) limit 1;
  if o is null then
    insert into public.invite_attempts default values;      -- (pas d'exception : l'essai raté doit rester enregistré)
    return jsonb_build_object('error', 'invalid');
  end if;
  t := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.guests(token, owner) values (t, o);
  update public.invite_codes set code = public._new_code(), updated_at = now() where owner = o;
  return jsonb_build_object('token', t);
end $$;

-- Lecture des données du propriétaire (liste, profil, tononkalo)
create or replace function public.guest_data(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o uuid;
begin
  o := public._guest_owner(p_token);
  if o is null then return null; end if;                    -- jeton retiré
  return coalesce((select jsonb_object_agg(key, value) from public.app_data
                    where user_id = o and key in ('coffre.data.v2','coffre.creator.v1','tono_added','tono_deleted','tono_edited')), '{}'::jsonb);
end $$;

-- AJOUT d'une entrée (l'invité ne peut ni modifier ni supprimer ; rôle toujours « normal »)
create or replace function public.guest_add_entry(p_token text, p_entry jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o uuid; arr jsonb; e jsonb;
begin
  o := public._guest_owner(p_token);
  if o is null then return null; end if;
  if jsonb_typeof(p_entry) <> 'object' or coalesce(p_entry->>'id', '') = '' then return null; end if;
  e := jsonb_set(p_entry, '{role}', '"normal"');
  select value into arr from public.app_data where user_id = o and key = 'coffre.data.v2' for update;
  if arr is null or jsonb_typeof(arr) <> 'array' then arr := '[]'::jsonb; end if;
  if exists (select 1 from jsonb_array_elements(arr) x where x->>'id' = e->>'id') then return arr; end if;
  arr := arr || jsonb_build_array(e);
  insert into public.app_data(user_id, key, value, updated_at) values (o, 'coffre.data.v2', arr, now())
    on conflict (user_id, key) do update set value = excluded.value, updated_at = now();
  return arr;
end $$;

-- ---------- droits d'exécution ----------
revoke all on function public._new_code()                  from public, anon, authenticated;
revoke all on function public._guest_owner(text)           from public, anon, authenticated;
revoke all on function public.my_invite_code()             from public, anon;
revoke all on function public.new_invite_code()            from public, anon;
revoke all on function public.revoke_guests()              from public, anon;
revoke all on function public.redeem_invite(text)          from public;
revoke all on function public.guest_data(text)             from public;
revoke all on function public.guest_add_entry(text, jsonb) from public;

grant execute on function public.my_invite_code()             to authenticated;
grant execute on function public.new_invite_code()            to authenticated;
grant execute on function public.revoke_guests()              to authenticated;
grant execute on function public.redeem_invite(text)          to anon, authenticated;
grant execute on function public.guest_data(text)             to anon, authenticated;
grant execute on function public.guest_add_entry(text, jsonb) to anon, authenticated;
