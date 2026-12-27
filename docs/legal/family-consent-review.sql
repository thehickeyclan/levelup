-- REVIEW ONLY. No automatic migration. Verify roles, RLS, old app versions,
-- in-flight Stripe payments, reschedules, drop-ins and legal text in staging first.
begin;
alter table public.youth_wrestlers add column if not exists club text;
create table public.family_join_invites (
  athlete_id uuid primary key references public.youth_wrestlers(id) on delete cascade,
  primary_id uuid not null references public.users(id) on delete cascade,
  invite_key text unique not null, expires_at timestamptz not null
);
create table public.training_waiver_receipts (
  id uuid primary key default gen_random_uuid(),
  signer_id uuid not null, request_id uuid unique,
  capacity text not null check (capacity in ('self','guardian')),
  source text not null, waiver_version text not null,
  spots jsonb not null check (jsonb_array_length(spots)>0),
  agreement jsonb not null, accepted_at timestamptz not null default now()
);
alter table public.family_join_invites enable row level security;
alter table public.training_waiver_receipts enable row level security;
revoke all on public.family_join_invites, public.training_waiver_receipts from public, anon, authenticated;
revoke update, delete, truncate on public.training_waiver_receipts from service_role;
create index training_waiver_signer on public.training_waiver_receipts(signer_id,waiver_version);

-- The browser must not create additional parents directly. The server redeems
-- one email-bound invitation and checks the original primary before inserting.
revoke insert, update on public.youth_wrestler_parents from anon, authenticated;

-- Sharing training details cannot transfer ownership or replace an athlete ID.
create function public.keep_family_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.parent_id is distinct from old.parent_id or new.id is distinct from old.id)
      and current_user in ('authenticated','anon') then
    raise exception 'Owner changes require support';
  end if;
  return new;
end $$;
revoke all on function public.keep_family_owner() from public, anon, authenticated;
create trigger keep_family_owner before update of parent_id, id on public.youth_wrestlers
  for each row execute function public.keep_family_owner();

-- Require a matching server receipt even when a roster write skips the API.
-- SECURITY DEFINER is trigger-only. Never expose a callable receipt lookup.
create function public.check_training_receipt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='UPDATE' then
    if new.youth_wrestler_id is null and old.youth_wrestler_id is not null
       and not exists(select 1 from public.youth_wrestlers where id=old.youth_wrestler_id)
       then return new; end if;
    if (new.session_id,new.parent_id,new.youth_wrestler_id) is not distinct from
       (old.session_id,old.parent_id,old.youth_wrestler_id) then return new; end if;
  end if;
  if not exists (
    select 1 from public.training_waiver_receipts r
    join public.sessions s on s.id=new.session_id
    join public.youth_wrestlers y on y.id=new.youth_wrestler_id and y.active
    cross join lateral jsonb_array_elements(r.spots) v
    where r.signer_id=new.parent_id and r.waiver_version='2026-12-27-family-v1-draft'
      and (v->>'sessionId')::uuid=s.id and (v->>'athleteId')::uuid=y.id
      and (v->>'coachId')::uuid=s.athlete_id
      and (v->>'scheduledAt')::timestamptz=s.scheduled_datetime
      and ((r.capacity='self' and y.id=r.signer_id and y.parent_id is null)
        or (r.capacity='guardian' and (y.parent_id=r.signer_id or exists(
          select 1 from public.youth_wrestler_parents p
          where p.youth_wrestler_id=y.id and p.parent_id=r.signer_id))))
  ) then raise exception 'Current training consent required'; end if;
  return new;
end $$;
revoke all on function public.check_training_receipt() from public, anon, authenticated;
create trigger require_training_receipt before insert or update of
  session_id, parent_id, youth_wrestler_id on public.session_participants
  for each row execute function public.check_training_receipt();
commit;
