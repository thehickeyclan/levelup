begin;
create policy listing_dm_participant_threads on public.guild_threads
  as restrictive for select to anon, authenticated
  using (thread_type <> 'listing_dm' or auth.uid() = any(participant_ids));
create policy listing_dm_participant_messages on public.guild_messages
  as restrictive for select to anon, authenticated
  using (exists (
    select 1 from public.guild_threads t
    where t.id = guild_messages.thread_id
      and (t.thread_type <> 'listing_dm' or auth.uid() = any(t.participant_ids))
  ));
commit;
