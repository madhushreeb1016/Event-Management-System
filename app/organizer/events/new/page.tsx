"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

const initial = { title:"", description:"", category:"Technology", start:"", end:"", venue:"", online:"", capacity:"", ticket:"free", price:"0", deadline:"" };

export default function NewEventPage() {
  const [form, setForm] = useState(initial);
  const [banner, setBanner] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const router = useRouter();
  const update = (key: keyof typeof initial, value: string) => setForm(old => ({ ...old, [key]: value }));

  async function submit(status: "draft" | "published") {
    setError("");
    if (!form.title.trim()) return setError("Please enter an event title.");
    if (!form.start || !form.end || new Date(form.end) <= new Date(form.start)) return setError("End date and time must be after the start date and time.");
    if (!form.venue.trim() && !form.online.trim()) return setError("Add a venue or an online meeting link.");
    if (form.ticket === "paid" && Number(form.price) <= 0) return setError("Enter a ticket price greater than zero.");
    if (form.capacity && Number(form.capacity) < 1) return setError("Capacity must be at least 1.");
    setSaving(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setError("Your session has expired. Please sign in again."); setSaving(false); return; }
    let bannerUrl: string | null = null;
    if (banner) {
      const safeName = banner.name.replace(/[^a-zA-Z0-9._-]/g, "-");
      const path = user.id + "/" + crypto.randomUUID() + "-" + safeName;
      const { error: uploadError } = await supabase.storage.from("event-banners").upload(path, banner, { upsert: false });
      if (uploadError) { setError("Banner upload failed: " + uploadError.message + ". Apply the organizer dashboard migration first."); setSaving(false); return; }
      bannerUrl = supabase.storage.from("event-banners").getPublicUrl(path).data.publicUrl;
    }
    const { data, error: insertError } = await supabase.from("events").insert({
      organizer_id: user.id, title: form.title.trim(), description: form.description.trim() || null,
      banner_url: bannerUrl, category: form.category || null, start_at: new Date(form.start).toISOString(),
      end_at: new Date(form.end).toISOString(), venue: form.venue.trim() || null, online_link: form.online.trim() || null,
      capacity: form.capacity ? Number(form.capacity) : null, ticket_type: form.ticket as "free" | "paid",
      price: form.ticket === "paid" ? Number(form.price) : 0,
      registration_deadline: form.deadline ? new Date(form.deadline).toISOString() : null, status,
    }).select("id").single();
    setSaving(false);
    if (insertError) { setError(insertError.message); return; }
    router.push("/organizer");
    router.refresh();
  }

  return <div className="form-page">
    <div className="breadcrumb"><Link href="/organizer">← Back to events</Link><span>/</span> Create event</div>
    <div className="page-heading"><div><div className="eyebrow">EVENT MANAGEMENT</div><h1>Create an event</h1><p>Bring your idea to life. You can save a draft and publish it later.</p></div></div>
    <form className="panel event-form" onSubmit={e => e.preventDefault()}>
      <div className="form-section"><h2>Event details</h2><p>Start with the basics of your event.</p>
        <label className="field full">Event title <span>*</span><input maxLength={120} value={form.title} onChange={e=>update("title",e.target.value)} placeholder="e.g. The Future of Design Summit" required /></label>
        <label className="field full">Description<textarea rows={4} value={form.description} onChange={e=>update("description",e.target.value)} placeholder="Tell people what makes this event special..." /></label>
        <div className="form-two"><label className="field">Category<select value={form.category} onChange={e=>update("category",e.target.value)}><option>Technology</option><option>Business</option><option>Arts & Culture</option><option>Education</option><option>Community</option><option>Music</option><option>Sports</option><option>Other</option></select></label>
        <label className="field">Event banner<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setBanner(e.target.files?.[0] || null)} /><small>PNG, JPG or WebP · Max 5 MB</small></label></div>
      </div>
      <div className="form-section"><h2>Date & location</h2><p>Help attendees know when and where to join.</p>
        <div className="form-two"><label className="field">Start date & time <span>*</span><input type="datetime-local" value={form.start} onChange={e=>update("start",e.target.value)} required /></label><label className="field">End date & time <span>*</span><input type="datetime-local" value={form.end} onChange={e=>update("end",e.target.value)} required /></label></div>
        <div className="form-two"><label className="field">Venue<input value={form.venue} onChange={e=>update("venue",e.target.value)} placeholder="Address or venue name" /></label><label className="field">Online meeting link<input type="url" value={form.online} onChange={e=>update("online",e.target.value)} placeholder="https://..." /></label></div>
      </div>
      <div className="form-section"><h2>Tickets & registration</h2><p>Set your capacity, pricing, and registration close date.</p>
        <div className="form-two"><label className="field">Capacity<input type="number" min="1" value={form.capacity} onChange={e=>update("capacity",e.target.value)} placeholder="Unlimited" /></label><label className="field">Ticket type<select value={form.ticket} onChange={e=>update("ticket",e.target.value)}><option value="free">Free</option><option value="paid">Paid</option></select></label></div>
        {form.ticket === "paid" && <label className="field price-field">Ticket price (INR)<input type="number" min="1" step="0.01" value={form.price} onChange={e=>update("price",e.target.value)} /></label>}
        <label className="field deadline-field">Registration deadline<input type="datetime-local" value={form.deadline} onChange={e=>update("deadline",e.target.value)} /></label>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="form-footer"><span className="muted">You can edit event details later.</span><div className="form-actions"><Link className="secondary-button" href="/organizer">Discard</Link><button className="secondary-button" disabled={saving} onClick={()=>submit("draft")}>Save as draft</button><button className="primary-button" disabled={saving} onClick={()=>submit("published")}>{saving ? "Saving…" : "Publish event →"}</button></div></div>
    </form>
  </div>;
}