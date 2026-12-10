-- Gatherly initial schema and security migration
-- Apply with: supabase db push
-- The seven contract tables and their columns are preserved exactly.
-- event_staff is an additive support table for event-scoped staff authorization.

begin;

create extension if not exists pgcrypto with schema extensions;

do $$ begin
  create type public.profile_role as enum ('organizer', 'attendee', 'staff');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.event_ticket_type as enum ('free', 'paid');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.event_status as enum ('draft', 'published', 'cancelled');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.registration_status as enum ('pending', 'confirmed', 'waitlisted', 'rejected', 'cancelled');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.announcement_audience as enum ('all', 'confirmed', 'waitlisted');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.check_in_method as enum ('qr', 'manual');
exception when duplicate_object then null; end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  role public.profile_role not null default 'attendee',
  created_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.profiles(id) on delete restrict,
  title text not null,
  description text,
  banner_url text,
  category text,
  start_at timestamptz not null,
  end_at timestamptz not null,
  venue text,
  online_link text,
  capacity integer,
  ticket_type public.event_ticket_type not null default 'free',
  price numeric(12,2) not null default 0,
  registration_deadline timestamptz,
  status public.event_status not null default 'draft',
  created_at timestamptz not null default now(),
  constraint events_valid_time check (end_at > start_at),
  constraint events_valid_capacity check (capacity is null or capacity > 0),
  constraint events_valid_price check (price >= 0),
  constraint events_free_price check (ticket_type <> 'free' or price = 0)
);

create table if not exists public.registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status public.registration_status not null default 'pending',
  answers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint registrations_one_per_user_event unique (event_id, user_id),
  constraint registrations_answers_object check (jsonb_typeof(answers) = 'object')
);

create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null unique references public.registrations(id) on delete cascade,
  qr_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.check_ins (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null unique references public.tickets(id) on delete cascade,
  checked_in_at timestamptz not null default now(),
  checked_in_by uuid not null references public.profiles(id) on delete restrict,
  method public.check_in_method not null default 'qr'
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete restrict,
  subject text not null,
  body text not null,
  audience public.announcement_audience not null default 'all',
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rating integer not null,
  comment text,
  created_at timestamptz not null default now(),
  constraint feedback_rating_range check (rating between 1 and 5),
  constraint feedback_one_per_user_event unique (event_id, user_id)
);

-- Additive relation required to scope staff check-in access to assigned events.
create table if not exists public.event_staff (
  event_id uuid not null references public.events(id) on delete cascade,
  staff_id uuid not null references public.profiles(id) on delete cascade,
  assigned_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (event_id, staff_id)
);

create index if not exists events_organizer_id_idx on public.events(organizer_id);
create index if not exists events_public_listing_idx on public.events(status, start_at);
create index if not exists registrations_event_status_created_idx on public.registrations(event_id, status, created_at, id);
create index if not exists registrations_user_created_idx on public.registrations(user_id, created_at desc);
create index if not exists tickets_qr_code_idx on public.tickets(qr_code);
create index if not exists check_ins_checked_in_at_idx on public.check_ins(checked_in_at desc);
create index if not exists announcements_event_created_idx on public.announcements(event_id, created_at desc);
create index if not exists notifications_user_unread_created_idx on public.notifications(user_id, read, created_at desc);
create index if not exists feedback_event_idx on public.feedback(event_id);
create index if not exists event_staff_staff_idx on public.event_staff(staff_id, event_id);

-- Keep profile identity and role controlled by the auth/profile lifecycle.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_role text;
begin
  requested_role := coalesce(new.raw_user_meta_data ->> 'role', 'attendee');
  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, ''), '@', 1), 'Gatherly user'),
    coalesce(new.email, ''),
    case when requested_role = 'organizer' then 'organizer'::public.profile_role else 'attendee'::public.profile_role end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_gatherly on auth.users;
create trigger on_auth_user_created_gatherly
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and auth.uid() = old.id then
    if new.role is distinct from old.role or new.email is distinct from old.email or new.id is distinct from old.id then
      raise exception 'Profile role, email, and id cannot be changed by the profile owner';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_fields_trigger on public.profiles;
create trigger protect_profile_fields_trigger
before update on public.profiles
for each row execute function public.protect_profile_fields();

-- Tickets are issued exactly once when a registration becomes confirmed.
create or replace function public.issue_ticket_for_confirmed_registration()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'confirmed' then
    if tg_op = 'INSERT' or old.status is distinct from 'confirmed' then
      insert into public.tickets (registration_id, qr_code)
      values (new.id, encode(extensions.gen_random_bytes(24), 'hex'))
      on conflict (registration_id) do nothing;
    end if;
  end if;
  return new;
end;
$;

drop trigger if exists issue_ticket_after_registration_change on public.registrations;
create trigger issue_ticket_after_registration_change
after insert or update of status on public.registrations
for each row execute function public.issue_ticket_for_confirmed_registration();

-- Notify the attendee whenever the registration is first created or its status changes.
create or replace function public.notify_registration_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_title text;
begin
  if tg_op = 'INSERT' then
    select e.title into event_title from public.events e where e.id = new.event_id;
    insert into public.notifications (user_id, title, body)
    values (
      new.user_id,
      'Registration ' || new.status::text,
      'Your registration for "' || coalesce(event_title, 'an event') || '" is ' || new.status::text || '.'
    );
  elsif new.status is distinct from old.status then
    select e.title into event_title from public.events e where e.id = new.event_id;
    insert into public.notifications (user_id, title, body)
    values (
      new.user_id,
      'Registration ' || new.status::text,
      'Your registration for "' || coalesce(event_title, 'an event') || '" is ' || new.status::text || '.'
    );
  end if;
  return new;
end;
$;

drop trigger if exists registration_status_notification on public.registrations;
create trigger registration_status_notification
after insert or update of status on public.registrations
for each row execute function public.notify_registration_status();

-- Promotion is deterministic (oldest waitlisted first) and runs after a confirmed cancellation.
create or replace function public.promote_waitlisted_registration()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_registration_id uuid;
begin
  if old.status = 'confirmed' and new.status = 'cancelled' then
    -- register_for_event/cancel_registration lock this event row, serializing capacity changes.
    select r.id into next_registration_id
    from public.registrations r
    where r.event_id = new.event_id and r.status = 'waitlisted'
    order by r.created_at asc, r.id asc
    limit 1
    for update;

    if next_registration_id is not null then
      perform set_config('gatherly.registration_rpc', 'on', true);
      update public.registrations
      set status = 'confirmed'
      where id = next_registration_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists promote_waitlist_after_cancellation on public.registrations;
create trigger promote_waitlist_after_cancellation
after update of status on public.registrations
for each row
when (old.status = 'confirmed' and new.status = 'cancelled')
execute function public.promote_waitlisted_registration();

-- Prevent direct status manipulation. The RPCs set this transaction-local flag.
create or replace function public.guard_registration_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status
     and coalesce(current_setting('gatherly.registration_rpc', true), '') <> 'on' then
    raise exception 'Change registration status through the approved registration RPC functions';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_registration_status_trigger on public.registrations;
create trigger guard_registration_status_trigger
before update on public.registrations
for each row execute function public.guard_registration_status();

-- Transaction-safe registration: serialize on the event row before checking deadline/capacity.
create or replace function public.register_for_event(p_event_id uuid, p_answers jsonb default '{}'::jsonb)
returns public.registrations
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  target_event public.events%rowtype;
  result_registration public.registrations%rowtype;
  confirmed_count integer;
  new_status public.registration_status;
begin
  if current_user_id is null then
    raise exception 'You must be logged in to register' using errcode = '28000';
  end if;
  if jsonb_typeof(coalesce(p_answers, '{}'::jsonb)) <> 'object' then
    raise exception 'Answers must be a JSON object' using errcode = '22023';
  end if;

  select * into target_event
  from public.events
  where id = p_event_id
  for update;

  if not found or target_event.status <> 'published' then
    raise exception 'Event is not available for registration' using errcode = 'P0002';
  end if;

  if target_event.registration_deadline is not null and target_event.registration_deadline <= now() then
    new_status := 'rejected';
  else
    select count(*)::integer into confirmed_count
    from public.registrations
    where event_id = p_event_id and status = 'confirmed';

    if target_event.capacity is null or confirmed_count < target_event.capacity then
      new_status := 'confirmed';
    else
      new_status := 'waitlisted';
    end if;
  end if;

  insert into public.registrations (event_id, user_id, status, answers)
  values (p_event_id, current_user_id, new_status, coalesce(p_answers, '{}'::jsonb))
  returning * into result_registration;

  return result_registration;
exception
  when unique_violation then
    raise exception 'You have already registered for this event' using errcode = '23505';
end;
$$;

create or replace function public.cancel_registration(p_registration_id uuid)
returns public.registrations
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  target_registration public.registrations%rowtype;
  result_registration public.registrations%rowtype;
begin
  if current_user_id is null then
    raise exception 'You must be logged in' using errcode = '28000';
  end if;

  select r.* into target_registration
  from public.registrations r
  where r.id = p_registration_id and r.user_id = current_user_id
  for update;

  if not found then
    raise exception 'Registration not found' using errcode = 'P0002';
  end if;
  if target_registration.status not in ('confirmed', 'waitlisted', 'pending') then
    raise exception 'This registration cannot be cancelled' using errcode = '22023';
  end if;

  perform 1 from public.events e where e.id = target_registration.event_id for update;
  perform set_config('gatherly.registration_rpc', 'on', true);

  update public.registrations
  set status = 'cancelled'
  where id = p_registration_id
  returning * into result_registration;

  return result_registration;
end;
$$;

-- Staff check-in helper validates both assignment and ticket/event relationship.
create or replace function public.record_check_in(p_qr_code text, p_method public.check_in_method default 'qr')
returns public.check_ins
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  target_ticket public.tickets%rowtype;
  target_event_id uuid;
  result_checkin public.check_ins%rowtype;
  current_role public.profile_role;
begin
  if current_user_id is null then
    raise exception 'You must be logged in' using errcode = '28000';
  end if;

  select t.* into target_ticket
  from public.tickets t
  where t.qr_code = p_qr_code;

  if not found then
    raise exception 'Ticket not found' using errcode = 'P0002';
  end if;

  select r.event_id into target_event_id
  from public.registrations r
  where r.id = target_ticket.registration_id and r.status = 'confirmed';

  if target_event_id is null then
    raise exception 'Ticket is not valid for check-in' using errcode = '22023';
  end if;

  select p.role into current_role from public.profiles p where p.id = current_user_id;
  if not (
    current_role = 'organizer' and exists (
      select 1 from public.events e where e.id = target_event_id and e.organizer_id = current_user_id
    )
  ) and not (
    current_role = 'staff' and exists (
      select 1 from public.event_staff es where es.event_id = target_event_id and es.staff_id = current_user_id
    )
  ) then
    raise exception 'You are not assigned to check in attendees for this event' using errcode = '42501';
  end if;

  insert into public.check_ins (ticket_id, checked_in_by, method)
  values (target_ticket.id, current_user_id, coalesce(p_method, 'qr'))
  returning * into result_checkin;

  return result_checkin;
exception
  when unique_violation then
    raise exception 'This ticket has already been checked in' using errcode = '23505';
end;
$$;

-- RLS
alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.registrations enable row level security;
alter table public.tickets enable row level security;
alter table public.check_ins enable row level security;
alter table public.announcements enable row level security;
alter table public.notifications enable row level security;
alter table public.feedback enable row level security;
alter table public.event_staff enable row level security;

create policy "profiles_select_self" on public.profiles
for select to authenticated using (id = (select auth.uid()));
create policy "profiles_update_self" on public.profiles
for update to authenticated using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy "events_read_published_or_owned" on public.events
for select to anon, authenticated
using (status = 'published' or organizer_id = (select auth.uid()));
create policy "events_insert_own" on public.events
for insert to authenticated
with check (
  organizer_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'organizer')
);
create policy "events_update_own" on public.events
for update to authenticated
using (organizer_id = (select auth.uid()))
with check (
  organizer_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'organizer')
);
create policy "events_delete_own" on public.events
for delete to authenticated
using (
  organizer_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'organizer')
);

create policy "registrations_read_attendee_or_event_organizer" on public.registrations
for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.events e
    where e.id = registrations.event_id and e.organizer_id = (select auth.uid())
  )
);
-- Registration creation and status transitions are available only through the
-- transaction-safe SECURITY DEFINER RPCs below; this prevents capacity bypass.

create policy "tickets_read_own" on public.tickets
for select to authenticated
using (
  exists (
    select 1 from public.registrations r
    where r.id = tickets.registration_id and r.user_id = (select auth.uid())
  )
);

create policy "checkins_read_event_organizer_or_assigned_staff" on public.check_ins
for select to authenticated
using (
  exists (
    select 1
    from public.tickets t
    join public.registrations r on r.id = t.registration_id
    join public.events e on e.id = r.event_id
    where t.id = check_ins.ticket_id
      and (
        e.organizer_id = (select auth.uid())
        or exists (select 1 from public.event_staff es where es.event_id = e.id and es.staff_id = (select auth.uid()))
      )
  )
);
create policy "checkins_insert_event_organizer_or_assigned_staff" on public.check_ins
for insert to authenticated
with check (
  checked_in_by = (select auth.uid())
  and exists (
    select 1
    from public.tickets t
    join public.registrations r on r.id = t.registration_id
    join public.events e on e.id = r.event_id
    where t.id = check_ins.ticket_id
      and r.status = 'confirmed'
      and (
        (e.organizer_id = (select auth.uid()) and exists (
          select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'organizer'
        ))
        or exists (
          select 1 from public.event_staff es
          join public.profiles p on p.id = es.staff_id
          where es.event_id = e.id and es.staff_id = (select auth.uid()) and p.role = 'staff'
        )
      )
  )
);

create policy "announcements_read_relevant_attendees" on public.announcements
for select to authenticated
using (
  exists (
    select 1 from public.events e
    where e.id = announcements.event_id and e.organizer_id = (select auth.uid())
  )
  or exists (
    select 1 from public.registrations r
    where r.event_id = announcements.event_id
      and r.user_id = (select auth.uid())
      and (
        announcements.audience = 'all'
        or (announcements.audience = 'confirmed' and r.status = 'confirmed')
        or (announcements.audience = 'waitlisted' and r.status = 'waitlisted')
      )
  )
);
create policy "announcements_insert_organizer" on public.announcements
for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and exists (
    select 1 from public.events e
    where e.id = announcements.event_id and e.organizer_id = (select auth.uid())
  )
);

create policy "notifications_read_own" on public.notifications
for select to authenticated using (user_id = (select auth.uid()));
create policy "notifications_update_own" on public.notifications
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy "feedback_read_own" on public.feedback
for select to authenticated using (user_id = (select auth.uid()));
create policy "feedback_insert_own_confirmed_attendee" on public.feedback
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.registrations r
    where r.event_id = feedback.event_id
      and r.user_id = (select auth.uid())
      and r.status = 'confirmed'
  )
);

create policy "event_staff_read_own_or_organizer" on public.event_staff
for select to authenticated
using (
  staff_id = (select auth.uid())
  or exists (
    select 1 from public.events e
    where e.id = event_staff.event_id and e.organizer_id = (select auth.uid())
  )
);
create policy "event_staff_manage_by_organizer" on public.event_staff
for all to authenticated
using (
  exists (
    select 1 from public.events e
    where e.id = event_staff.event_id and e.organizer_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.events e
    where e.id = event_staff.event_id
      and e.organizer_id = (select auth.uid())
      and event_staff.assigned_by = (select auth.uid())
      and exists (select 1 from public.profiles p where p.id = event_staff.staff_id and p.role = 'staff')
  )
);

-- Grants: authenticated app users may read/write only where RLS permits; RPCs are explicit.
grant usage on schema public to anon, authenticated;
grant select on public.events to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.events to authenticated;
grant select on public.registrations to authenticated;
grant select on public.tickets to authenticated;
grant select, insert on public.check_ins to authenticated;
grant select, insert on public.announcements to authenticated;
grant select, update on public.notifications to authenticated;
grant select, insert on public.feedback to authenticated;
grant select, insert, update, delete on public.event_staff to authenticated;

revoke all on function public.register_for_event(uuid, jsonb) from public;
revoke all on function public.cancel_registration(uuid) from public;
revoke all on function public.record_check_in(text, public.check_in_method) from public;
grant execute on function public.register_for_event(uuid, jsonb) to authenticated;
grant execute on function public.cancel_registration(uuid) to authenticated;
grant execute on function public.record_check_in(text, public.check_in_method) to authenticated;

commit;
