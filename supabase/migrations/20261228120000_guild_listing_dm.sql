begin;
alter table public.guild_threads
  drop constraint guild_threads_thread_type_check,
  add constraint guild_threads_thread_type_check check (thread_type in (
    'listing_qa','listing_dm','offer','trade','order','dispute',
    'session','coach_inquiry','session_change','group_session')),
  add constraint listing_dm_pair check (thread_type <> 'listing_dm' or (
    not is_public and listing_id is not null and cardinality(participant_ids) = 2
    and participant_ids[1] is not null and participant_ids[2] is not null
    and participant_ids[1] <> participant_ids[2]
    and offer_id is null and trade_id is null and order_id is null
    and session_id is null and inquiry_parent_id is null and inquiry_coach_id is null));
create policy listing_dm_server_create on public.guild_threads
  as restrictive for insert to anon, authenticated with check (thread_type <> 'listing_dm');
create policy listing_dm_server_send on public.guild_messages
  as restrictive for insert to anon, authenticated with check (exists (
    select 1 from public.guild_threads t
    where t.id = guild_messages.thread_id and t.thread_type <> 'listing_dm'));
commit;
