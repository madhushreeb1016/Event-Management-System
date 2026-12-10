# Gatherly backend setup (Member 1)

## 1. Environment

Copy `.env.example` to `.env.local` and fill in the Supabase project URL, anon/publishable key, and service-role key. Never expose `SUPABASE_SERVICE_ROLE_KEY` to browser code or commit real secrets.

Install the backend dependencies in the Next.js project:

```bash
npm install @supabase/supabase-js @supabase/ssr
npm install -D tsx
```

## 2. Apply the database migration

Link the Supabase project and apply migrations:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push
```

The migration creates the contract tables, enums, indexes, RLS policies, auth profile trigger, and event registration functions. It also adds `event_staff`, an additive junction table used to restrict staff check-in to events they are assigned to.

## 3. RPC functions

### Register for an event

```ts
const { data, error } = await supabase.rpc("register_for_event", {
  p_event_id: eventId,
  p_answers: { dietary: "vegetarian" },
});
``

The function locks the event row while checking the registration deadline and capacity. It returns a `registrations` row with `confirmed`, `waitlisted`, or `rejected` status. A confirmed registration automatically receives a unique QR ticket. Status changes create notifications.

### Cancel a registration

```ts
const { data, error } = await supabase.rpc("cancel_registration", {
  p_registration_id: registrationId,
});
``

Cancelling a confirmed registration promotes the oldest waitlisted attendee and issues their ticket.

### Record check-in

```ts
const { data, error } = await supabase.rpc("record_check_in", {
  p_qr_code: scannedQrToken,
  p_method: "qr", // or "manual"
});
``

Only the event organizer or staff member assigned through `event_staff` can check in a confirmed ticket.

## 4. Auth

- `/signup` creates an email/password account and captures attendee or organizer intent.
- `/login` signs in with email/password.
- The database trigger creates the matching `profiles` row. Public signup can create organizer or attendee roles; staff accounts should be provisioned by an administrator.
- Middleware protects `/organizer/*` for organizers and `/my-tickets/*` for authenticated users.

## 5. Seed data

Set `SEED_USER_PASSWORD` to a temporary password and run:

```bash
npx tsx scripts/seed.ts
``

The script creates 3 organizer accounts, 30 attendee accounts, 5 events, 30 registrations, auto-generated tickets for confirmed registrations, a few check-ins, and feedback. It uses the service-role key and must only run against a development/test Supabase project.

## 6. Frontend conventions

Import database types from `@/lib/types`. Use `createClient` from `@/lib/supabase/client` in Client Components and from `@/lib/supabase/server` in Server Components and route handlers.
