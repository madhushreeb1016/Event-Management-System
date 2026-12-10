# Organizer dashboard

The organizer frontend lives under \`app/organizer\` and uses the shared Supabase browser client and database types.

## Routes

- \`/organizer\` — organizer event overview, status filters, counts, duplicate and cancel actions.
- \`/organizer/events/new\` — create an event and save it as a draft or publish it.
- \`/organizer/events/[id]/edit\` — edit event details and replace its banner.
- \`/organizer/events/[id]/registrations\` — search, filter, approve/reject, and export registrations.
- \`/organizer/announcements\` — compose messages, choose an audience, and review sent history.

## Setup

1. Install dependencies with \`npm install\`.
2. Copy \`.env.example\` to \`.env.local\` and fill in the Supabase URL and anon/publishable key.
3. Link your Supabase project and apply both migrations with \`npx supabase db push\`.
4. Run \`npm run dev\`.

The second migration adds the \`event-banners\` Storage bucket and policies, plus two organizer RPCs:
- \`organizer_update_registration_status\` — capacity-aware approval/rejection with the existing registration status guard and ticket/notification triggers.
- \`send_event_announcement\` — inserts an announcement and notification rows for the selected audience in one transaction.

## Notes

- The frontend reads only the signed-in organizer's events. Existing RLS policies remain the source of authorization.
- The database contract does not include a ticket-type column on registrations, so the attendee table currently labels tickets as Standard.
- The existing RPCs for registration, cancellation, and check-in remain unchanged.
- Email delivery is not wired because this repository does not currently contain \`/lib/email\`; announcements create in-app notifications only. Add a provider-backed server-side email helper before enabling outbound email.
- If the Supabase project has not applied the organizer migration yet, event banner uploads and organizer approve/reject/announcement RPC calls will report the backend setup error instead of silently pretending to succeed.
