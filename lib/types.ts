export type ProfileRole = "organizer" | "attendee" | "staff";
export type EventTicketType = "free" | "paid";
export type EventStatus = "draft" | "published" | "cancelled";
export type RegistrationStatus = "pending" | "confirmed" | "waitlisted" | "rejected" | "cancelled";
export type AnnouncementAudience = "all" | "confirmed" | "waitlisted";
export type CheckInMethod = "qr" | "manual";
export interface Profile { id: string; full_name: string; email: string; role: ProfileRole; created_at: string; }
export interface Event {
  id: string; organizer_id: string; title: string; description: string | null; banner_url: string | null;
  category: string | null; start_at: string; end_at: string; venue: string | null; online_link: string | null;
  capacity: number | null; ticket_type: EventTicketType; price: number; registration_deadline: string | null;
  status: EventStatus; created_at: string;
}
export interface Registration { id: string; event_id: string; user_id: string; status: RegistrationStatus; answers: Record<string, unknown>; created_at: string; }
export interface Ticket { id: string; registration_id: string; qr_code: string; created_at: string; }
export interface CheckIn { id: string; ticket_id: string; checked_in_at: string; checked_in_by: string; method: CheckInMethod; }
export interface Announcement { id: string; event_id: string; sender_id: string; subject: string; body: string; audience: AnnouncementAudience; created_at: string; }
export interface Notification { id: string; user_id: string; title: string; body: string; read: boolean; created_at: string; }
export interface Feedback { id: string; event_id: string; user_id: string; rating: number; comment: string | null; created_at: string; }
export interface EventStaff { event_id: string; staff_id: string; assigned_by: string; created_at: string; }

export interface Database {
  public: {
    Tables: {
      profiles: { Row: Profile; Insert: Omit<Profile, "created_at"> & { created_at?: string }; Update: Partial<Omit<Profile, "id" | "created_at">>; Relationships: [] };
      events: { Row: Event; Insert: Omit<Event, "id" | "created_at"> & { id?: string; created_at?: string }; Update: Partial<Omit<Event, "id" | "organizer_id" | "created_at">>; Relationships: [] };
      registrations: { Row: Registration; Insert: Omit<Registration, "id" | "created_at"> & { id?: string; created_at?: string }; Update: Partial<Pick<Registration, "answers">>; Relationships: [] };
      tickets: { Row: Ticket; Insert: Omit<Ticket, "id" | "created_at"> & { id?: string; created_at?: string }; Update: never; Relationships: [] };
      check_ins: { Row: CheckIn; Insert: Omit<CheckIn, "id" | "checked_in_at"> & { id?: string; checked_in_at?: string }; Update: never; Relationships: [] };
      announcements: { Row: Announcement; Insert: Omit<Announcement, "id" | "created_at"> & { id?: string; created_at?: string }; Update: never; Relationships: [] };
      notifications: { Row: Notification; Insert: Omit<Notification, "id" | "created_at"> & { id?: string; created_at?: string }; Update: Partial<Pick<Notification, "read">>; Relationships: [] };
      feedback: { Row: Feedback; Insert: Omit<Feedback, "id" | "created_at"> & { id?: string; created_at?: string }; Update: never; Relationships: [] };
      event_staff: { Row: EventStaff; Insert: Omit<EventStaff, "created_at"> & { created_at?: string }; Update: never; Relationships: [] };
    };
    Views: Record<string, never>;
    Functions: {
      register_for_event: { Args: { p_event_id: string; p_answers?: Record<string, unknown> }; Returns: Registration };
      cancel_registration: { Args: { p_registration_id: string }; Returns: Registration };
      record_check_in: { Args: { p_qr_code: string; p_method?: CheckInMethod }; Returns: CheckIn };
      organizer_update_registration_status: { Args: { p_registration_id: string; p_status: Extract<RegistrationStatus, "confirmed" | "rejected"> }; Returns: Registration };
      send_event_announcement: { Args: { p_event_id: string; p_subject: string; p_body: string; p_audience?: AnnouncementAudience }; Returns: Announcement };
    };
    Enums: {
      profile_role: ProfileRole; event_ticket_type: EventTicketType; event_status: EventStatus;
      registration_status: RegistrationStatus; announcement_audience: AnnouncementAudience; check_in_method: CheckInMethod;
    };
    CompositeTypes: Record<string, never>;
  };
}
