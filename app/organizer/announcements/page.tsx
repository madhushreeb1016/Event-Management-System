"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Announcement, Event } from "@/lib/types";

export default function AnnouncementsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [events,setEvents] = useState<Event[]>([]);
  const [history,setHistory] = useState<Announcement[]>([]);
  const [eventId,setEventId] = useState("");
  const [subject,setSubject] = useState("");
  const [body,setBody] = useState("");
  const [audience,setAudience] = useState<"all"|"confirmed"|"waitlisted">("all");
  const [loading,setLoading] = useState(true);
  const [sending,setSending] = useState(false);
  const [error,setError] = useState("");
  const [success,setSuccess] = useState("");

  async function load() {
    setLoading(true);
    const { data:{user} } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    const { data: eventData } = await supabase.from("events").select("*").eq("organizer_id",user.id).order("created_at",{ascending:false});
    const eventRows=(eventData||[]) as Event[]; setEvents(eventRows);
    const selected=eventId || eventRows[0]?.id || ""; if(selected) setEventId(selected);
    const { data: sent } = await supabase.from("announcements").select("*").in("event_id",eventRows.map(e=>e.id).length?eventRows.map(e=>e.id):["00000000-0000-0000-0000-000000000000"]).order("created_at",{ascending:false});
    setHistory((sent||[]) as Announcement[]); setLoading(false);
  }
  useEffect(()=>{load();},[]);

  async function send() {
    setError(""); setSuccess("");
    if(!eventId) return setError("Create an event before sending an announcement.");
    if(!subject.trim() || !body.trim()) return setError("Add both a subject and a message.");
    setSending(true);
    const { error } = await supabase.rpc("send_event_announcement",{p_event_id:eventId,p_subject:subject.trim(),p_body:body.trim(),p_audience:audience});
    setSending(false);
    if(error) { setError(error.message); return; }
    setSuccess("Announcement sent and in-app notifications created for the selected audience.");
    setSubject(""); setBody(""); load();
  }

  const eventName=(id:string)=>events.find(e=>e.id===id)?.title || "Event";
  return <div>
    <div className="page-heading"><div><div className="eyebrow">COMMUNITY UPDATES</div><h1>Announcements</h1><p>Keep your attendees in the loop with timely updates.</p></div></div>
    <div className="announcement-grid">
      <section className="panel composer"><div className="panel-heading"><div><h2>Write an announcement</h2><p>Your message will appear as an in-app notification.</p></div><span className="compose-icon">✉</span></div>
        <label className="field">Event<select value={eventId} onChange={e=>setEventId(e.target.value)}><option value="">Select an event</option>{events.map(e=><option key={e.id} value={e.id}>{e.title}</option>)}</select></label>
        <label className="field">Subject<input maxLength={140} value={subject} onChange={e=>setSubject(e.target.value)} placeholder="A quick update about your event" /></label>
        <label className="field">Message<textarea rows={7} maxLength={5000} value={body} onChange={e=>setBody(e.target.value)} placeholder="Share the details your attendees need to know..." /><small className="char-count">{body.length}/5000</small></label>
        <div className="audience-block"><b>Send to</b><div className="audience-options">{([{value:"all",label:"Everyone",detail:"All registrants"},{value:"confirmed",label:"Confirmed",detail:"Confirmed attendees"},{value:"waitlisted",label:"Waitlisted",detail:"People on the waitlist"}] as const).map(opt=><button type="button" key={opt.value} className={audience===opt.value?"audience-option selected":"audience-option"} onClick={()=>setAudience(opt.value)}><span className="radio-dot"/><span><b>{opt.label}</b><small>{opt.detail}</small></span></button>)}</div></div>
        {error&&<div className="form-error">{error}</div>}{success&&<div className="success-message">{success}</div>}
        <div className="composer-footer"><span className="muted">Notifications are sent immediately.</span><button className="primary-button" disabled={sending||loading||!events.length} onClick={send}>{sending?"Sending…":"Send announcement →"}</button></div>
      </section>
      <section className="panel history-panel"><div className="panel-heading"><div><h2>Sent history</h2><p>Your recent event updates.</p></div><span className="history-count">{history.length}</span></div>
        {loading?<div className="loading-state"><span className="spinner"/>Loading history…</div>:history.length===0?<div className="empty-state compact-empty"><div className="empty-icon">✉</div><h3>No announcements yet</h3><p>Messages you send will show up here.</p></div>:<div className="history-list">{history.map(item=><article className="history-item" key={item.id}><div className="history-top"><span className="audience-tag">{item.audience}</span><time>{new Date(item.created_at).toLocaleDateString(undefined,{month:"short",day:"numeric"})}</time></div><b>{item.subject}</b><span className="history-event">{eventName(item.event_id)}</span><p>{item.body}</p></article>)}</div>}
      </section>
    </div>
  </div>;
}