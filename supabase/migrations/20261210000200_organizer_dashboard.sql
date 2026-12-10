begin;

-- Organizer-only registration decisions. Capacity is checked while the event row is locked.
create or replace function public.organizer_update_registration_status(
  p_registration_id uuid,
  p_status public.registration_status
)
returns public.registrations
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  target_registration public.registrations%rowtype;
  target_event public.events%rowtype;
  confirmed_count integer;
  result_registration public.registrations%rowtype;
begin
  if current_user_id is null then
    raise exception 'You must be logged in' using errcode = '28000';
  end if;
  if p_status not in ('confirmed', 'rejected') then
    raise exception 'Only confirmed or rejected decisions are supported' using errcode = '22023';
  end if;

  select r.* into target_registration
  from public.registrations r
  where r.id = p_registration_id
  for update;
  if not found then
    raise exception 'Registration not found' using errcode = 'P0002';
  end if;

  select e.* into target_event
  from public.events e
  where e.id = target_registration.event_id
  for update;
  if not found or target_event.organizer_id <> current_user_id then
    raise exception 'You do not manage this event' using errcode = '42501';
  end if;
  if target_registration.status not in ('pending', 'waitlisted', 'confirmed') then
    raise exception 'This registration cannot be changed' using errcode = '22023';
  end if;

  if p_status = 'confirmed' and target_registration.status <> 'confirmed' then
    select count(*)::integer into confirmed_count
    from public.registrations r
    where r.event_id = target_registration.event_id and r.status = 'confirmed';
    if target_event.capacity is not null and confirmed_count >= target_event.capacity then
      raise exception 'Event capacity is full; attendee remains waitlisted' using errcode = '22023';
    end if;
  end if;

  perform set_config('gatherly.registration_rpc', 'on', true);
  update public.registrations
  set status = p_status
  where id = p_registration_id
  returning * into result_registration;
  return result_registration;
end;
$$;

-- One transaction creates the announcement and notification rows for its audience.
create or replace function public.send_event_announcement(
  p_event_id uuid,
  p_subject text,
  p_body text,
  p_audience public.announcement_audience default 'all'
)
returns public.announcements
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  target_announcement public.announcements%rowtype;
begin
  if current_user_id is null then
    raise exception 'You must be logged in' using errcode = '28000';
  end if;
  if length(trim(coalesce(p_subject, ''))) = 0 or length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'Subject and message are required' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.events e
    where e.id = p_event_id and e.organizer_id = current_user_id
  ) then
    raise exception 'You do not manage this event' using errcode = '42501';
  end if;

  insert into public.announcements (event_id, sender_id, subject, body, audience)
  values (p_event_id, current_user_id, trim(p_subject), trim(p_body), p_audience)
  returning * into target_announcement;

  insert into public.notifications (user_id, title, body)
  select distinct r.user_id, trim(p_subject), trim(p_body)
  from public.registrations r
  where r.event_id = p_event_id
    and (
      p_audience = 'all'
      or (p_audience = 'confirmed' and r.status = 'confirmed')
      or (p_audience = 'waitlisted' and r.status = 'waitlisted')
    );

  return target_announcement;
end;
$$;

revoke all on function public.organizer_update_registration_status(uuid, public.registration_status) from public;
revoke all on function public.send_event_announcement(uuid, text, text, public.announcement_audience) from public;
grant execute on function public.organizer_update_registration_status(uuid, public.registration_status) to authenticated;
grant execute on function public.send_event_announcement(uuid, text, text, public.announcement_audience) to authenticated;

-- Publicly readable event banners; uploads and mutations are limited to the owner's folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-banners', 'event-banners', true, 5242880, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

drop policy if exists "event_banners_public_read" on storage.objects;
create policy "event_banners_public_read" on storage.objects
for select to anon, authenticated
using (bucket_id = 'event-banners');

drop policy if exists "event_banners_owner_upload" on storage.objects;
create policy "event_banners_owner_upload" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'event-banners'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'organizer')
);

drop policy if exists "event_banners_owner_update" on storage.objects;
create policy "event_banners_owner_update" on storage.objects
for update to authenticated
using (bucket_id = 'event-banners' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'event-banners' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "event_banners_owner_delete" on storage.objects;
create policy "event_banners_owner_delete" on storage.objects
for delete to authenticated
using (bucket_id = 'event-banners' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;