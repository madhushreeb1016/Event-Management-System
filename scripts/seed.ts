import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.SEED_USER_PASSWORD;

if (!url || !serviceKey || !password) {
  throw new Error("Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SEED_USER_PASSWORD.");
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

async function createUser(email: string, fullName: string, role: "organizer" | "attendee") {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, role },
  });
  if (error) throw new Error(`Could not create ${email}: ${error.message}`);
  const id = data.user.id;
  const { error: profileError } = await supabase.from("profiles").upsert({
    id, email, full_name: fullName, role,
  });
  if (profileError) throw profileError;
  return id;
}

async function main() {
  const organizers: string[] = [];
  for (let i = 1; i <= 3; i++) {
    organizers.push(await createUser(
      `organizer${i}@gatherly-demo.test`,
      [ "Aarav Mehta", "Diya Rao", "Kabir Shah" ][i - 1],
      "organizer",
    ));
  }

  const attendees: string[] = [];
  for (let i = 1; i <= 30; i++) {
    attendees.push(await createUser(
      `attendee${String(i).padStart(2, "0")}@gatherly-demo.test`,
      `Demo Attendee ${i}`,
      "attendee",
    ));
  }

  const eventSpecs = [
    { title: "Design Futures Summit", category: "Design", days: 18, duration: 1, ticket_type: "paid", price: 499, organizer: 0, venue: "Innovation Hall" },
    { title: "Campus Code Sprint", category: "Technology", days: 35, duration: 1, ticket_type: "free", price: 0, organizer: 1, venue: "Computer Science Block" },
    { title: "Creative Careers Meetup", category: "Networking", days: -14, duration: 1, ticket_type: "free", price: 0, organizer: 2, venue: "The Commons" },
    { title: "Product Thinking Workshop", category: "Workshop", days: -45, duration: 1, ticket_type: "paid", price: 299, organizer: 0, venue: "Studio 2" },
    { title: "Future of AI Forum", category: "Technology", days: 60, duration: 2, ticket_type: "paid", price: 799, organizer: 1, venue: "Main Auditorium" },
  ] as const;

  const eventRows = eventSpecs.map((event, index) => ({
    organizer_id: organizers[event.organizer],
    title: event.title,
    description: `A Gatherly demo event: ${event.title}. Meet people, learn, and share ideas.`,
    category: event.category,
    start_at: daysFromNow(event.days),
    end_at: daysFromNow(event.days + event.duration),
    venue: event.venue,
    capacity: 100,
    ticket_type: event.ticket_type,
    price: event.price,
    registration_deadline: daysFromNow(event.days - 1),
    status: "published" as const,
    banner_url: null,
  }));

  const { data: events, error: eventError } = await supabase
    .from("events").insert(eventRows).select("id,title");
  if (eventError) throw eventError;
  if (!events) throw new Error("No events were returned.");

  const registrationRows = Array.from({ length: 30 }, (_, index) => ({
    event_id: events[index % events.length].id,
    user_id: attendees[index],
    status: index % 7 === 0 ? "waitlisted" : "confirmed",
    answers: { source: "Gatherly demo seed", interests: ["learning", "networking"] },
  }));

  const { data: registrations, error: registrationError } = await supabase
    .from("registrations").insert(registrationRows).select("id,event_id,user_id,status");
  if (registrationError) throw registrationError;

  const confirmed = (registrations ?? []).filter(row => row.status === "confirmed");
  const { data: tickets, error: ticketError } = await supabase
    .from("tickets").select("id,registration_id,qr_code")
    .in("registration_id", confirmed.map(row => row.id));
  if (ticketError) throw ticketError;

  const registrationById = new Map((registrations ?? []).map(row => [row.id, row]));
  const checkInRows = (tickets ?? []).slice(0, 4).map(ticket => {
    const registration = registrationById.get(ticket.registration_id);
    const eventIndex = events.findIndex(event => event.id === registration?.event_id);
    const assignedOrganizer = eventIndex >= 0 ? eventSpecs[eventIndex].organizer : 0;
    return {
      ticket_id: ticket.id,
      checked_in_by: organizers[assignedOrganizer],
      method: "manual" as const,
    };
  });
  if (checkInRows.length) {
    const { error } = await supabase.from("check_ins").insert(checkInRows);
    if (error) throw error;
  }

  const feedbackRows = confirmed.slice(0, 8).map((registration, index) => ({
    event_id: registration.event_id,
    user_id: registration.user_id,
    rating: 3 + (index % 3),
    comment: ["Great experience!", "Well organized.", "Loved meeting everyone."][index % 3],
  }));
  if (feedbackRows.length) {
    const { error } = await supabase.from("feedback").insert(feedbackRows);
    if (error) throw error;
  }

  console.log("Gatherly demo seed complete:", {
    organizers: organizers.length,
    attendees: attendees.length,
    events: events.length,
    registrations: registrations?.length ?? 0,
    tickets: tickets?.length ?? 0,
    checkIns: checkInRows.length,
    feedback: feedbackRows.length,
  });
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
