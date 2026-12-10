"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Event } from "@/lib/types";

type EventRow = Event & { registrations?: { count: number }[] };

function Status({ value }: { value: string }) {
  return <span className={"status status-" + value}>{value}</span>;
}

export default function OrganizerHome() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const supabase = useMemo(() => createClient(), []);

  async function load() {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setEvents([]); setLoading(false); return; }
    const { data, error } = await (supabase as any).from("events").select("*, registrations(count)").eq("organizer_id", user.id).order("created_at", { ascending: false });
    if (error) setNotice(error.message);
    setEvents((data || []) as EventRow[]);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  const visible = events.filter(e => (filter === "all" || e.status === filter) && e.title.toLowerCase().includes(query.toLowerCase()));
  const registrations = events.reduce((sum, e) => sum + (e.registrations?.[0]?.count || 0), 0);
  const published = events.filter(e => e.status === "published").length;

  async function duplicateEvent(event: Event) {
    setBusy(event.id); setNotice("");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from("events").insert({
      organizer_id: user.id, title: event.title + " (Copy)", description: event.description,
      banner_url: event.banner_url, category: event.category, start_at: event.start_at, end_at: event.end_at,
      venue: event.venue, online_link: event.online_link, capacity: event.capacity,
      ticket_type: event.ticket_type, price: event.price, registration_deadline: event.registration_deadline, status: "draft",
    });
    setBusy(""); setNotice(error ? error.message : "Event duplicated as a draft."); load();
  }

  async function cancelEvent(event: Event) {
    if (!window.confirm("Cancel “" + event.title + "”? Attendees may be notified separately.")) return;
    setBusy(event.id);
    const { error } = await supabase.from("events").update({ status: "cancelled" }).eq("id", event.id);
    setBusy(""); setNotice(error ? error.message : "Event cancelled."); load();
  }

  return <div>
    <div className="page-heading"><div><div className="eyebrow">YOUR WORKSPACE</div><h1>Good things happen here.</h1><p>Here's what's happening with your events.</p></div><Link className="primary-button" href="/organizer/events/new">＋ Create event</Link></div>
    {notice && <div className="notice">{notice}<button onClick={() => setNotice("")}>×</button></div>}
    <section className="stat-grid">
      <div className="stat-card"><span className="stat-label">Total events</span><strong>{loading ? "—" : events.length}</strong><span className="stat-foot">Across your workspace</span><span className="stat-icon violet">▦</span></div>
      <div className="stat-card"><span className="stat-label">Published events</span><strong>{loading ? "—" : published}</strong><span className="stat-foot">Currently live</span><span className="stat-icon green">↗</span></div>
      <div className="stat-card"><span className="stat-label">Registrations</span><strong>{loading ? "—" : registrations}</strong><span className="stat-foot">Across all your events</span><span className="stat-icon orange">♧</span></div>
    </section>
    <section className="panel">
      <div className="panel-heading"><div><h2>Your events</h2><p>Manage, track, and grow your experiences.</p></div><Link className="text-link" href="/organizer/events/new">＋ New event</Link></div>
      <div className="table-toolbar"><label className="search-box">⌕ <input placeholder="Search events..." value={query} onChange={e => setQuery(e.target.value)} /></label><select value={filter} onChange={e => setFilter(e.target.value)} className="filter-select"><option value="all">All statuses</option><option value="published">Published</option><option value="draft">Draft</option><option value="cancelled">Cancelled</option></select></div>
      {loading ? <div className="loading-state"><span className="spinner" />Loading your events…</div> : visible.length === 0 ? <div className="empty-state"><div className="empty-icon">✦</div><h3>{events.length ? "No matching events" : "Your next big thing starts here"}</h3><p>{events.length ? "Try another search or status filter." : "Create an event and bring your community together."}</p>{!events.length && <Link className="primary-button" href="/organizer/events/new">Create your first event</Link>}</div> :
      <div className="table-wrap"><table><thead><tr><th>EVENT</th><th>DATE</th><th>REGISTRATIONS</th><th>STATUS</th><th></th></tr></thead><tbody>{visible.map(event => <tr key={event.id}><td><div className="event-cell">{event.banner_url ? <img src={event.banner_url} alt="" /> : <div className="event-thumb">{(event.category || "E").slice(0,1)}</div>}<div><b>{event.title}</b><span>{event.category || "Uncategorized"}</span></div></div></td><td><span className="date-cell">{new Date(event.start_at).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}</span></td><td><b>{event.registrations?.[0]?.count || 0}</b><span className="muted-inline"> registered</span></td><td><Status value={event.status} /></td><td><div className="row-actions"><Link href={"/organizer/events/" + event.id + "/edit"}>Edit</Link><Link href={"/organizer/events/" + event.id + "/registrations"}>Registrations</Link><button disabled={busy === event.id} onClick={() => duplicateEvent(event)}>Duplicate</button>{event.status !== "cancelled" && <button className="danger-text" disabled={busy === event.id} onClick={() => cancelEvent(event)}>Cancel</button>}</div></td></tr>)}</tbody></table></div>}
    </section>
  </div>;
}