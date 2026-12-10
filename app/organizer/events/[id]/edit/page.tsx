"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Event } from "@/lib/types";

export default function EditEventPage() {
  const { id } = useParams<{id:string}>();
  const router = useRouter();
  const [event,setEvent] = useState<Event|null>(null);
  const [loading,setLoading] = useState(true);
  const [banner,setBanner] = useState<File|null>(null);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  useEffect(()=>{(async()=>{const {data,error}=await createClient().from("events").select("*").eq("id",id).maybeSingle();if(error)setError(error.message);setEvent(data as Event|null);setLoading(false);})();},[id]);
  async function save(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();if(!event)return;setError("");
    if(new Date(event.end_at)<=new Date(event.start_at))return setError("End date and time must be after the start date and time.");
    if(!event.venue?.trim()&&!event.online_link?.trim())return setError("Add a venue or online meeting link.");
    setSaving(true);
    const supabase=createClient();
    let bannerUrl=event.banner_url;
    if(banner){const {data:{user}}=await supabase.auth.getUser();if(!user){setError("Please sign in again.");setSaving(false);return;}const safeName=banner.name.replace(/[^a-zA-Z0-9._-]/g,"-");const objectPath=user.id+"/"+crypto.randomUUID()+"-"+safeName;const {error:uploadError}=await supabase.storage.from("event-banners").upload(objectPath,banner,{upsert:false});if(uploadError){setError(uploadError.message);setSaving(false);return;}bannerUrl=supabase.storage.from("event-banners").getPublicUrl(objectPath).data.publicUrl;}
    const {error}=await supabase.from("events").update({banner_url:bannerUrl,
      title:event.title,description:event.description,category:event.category,start_at:event.start_at,end_at:event.end_at,
      venue:event.venue,online_link:event.online_link,capacity:event.capacity,ticket_type:event.ticket_type,
      price:event.ticket_type==="paid"?event.price:0,registration_deadline:event.registration_deadline
    }).eq("id",id);
    setSaving(false);if(error){setError(error.message);return;}router.push("/organizer");router.refresh();
  }
  const change=(key:keyof Event,value:string|number|null)=>setEvent(old=>old?({...old,[key]:value}):old);
  const local=(value:string)=>{const d=new Date(value);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
  if(loading)return <div className="loading-state"><span className="spinner"/>Loading event…</div>;
  if(!event)return <div className="panel empty-state"><h3>Event not found</h3><Link href="/organizer">Back to dashboard</Link></div>;
  return <div className="form-page"><div className="breadcrumb"><Link href="/organizer">← Back to events</Link><span>/</span> Edit event</div>
    <div className="page-heading"><div><div className="eyebrow">EVENT MANAGEMENT</div><h1>Edit event</h1><p>Update the details of {event.title}.</p></div></div>
    <form className="panel event-form" onSubmit={save}>
      <div className="form-section"><h2>Event details</h2>
        <label className="field full">Event title <span>*</span><input required maxLength={120} value={event.title} onChange={e=>change("title",e.target.value)}/></label>
        <label className="field full">Description<textarea rows={4} value={event.description||""} onChange={e=>change("description",e.target.value)}/></label>
        <div className="form-two"><label className="field">Category<input value={event.category||""} onChange={e=>change("category",e.target.value)}/></label><label className="field">Replace banner<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setBanner(e.target.files?.[0]||null)}/><small>PNG, JPG or WebP · Max 5 MB</small></label></div>
      </div>
      <div className="form-section"><h2>Date & location</h2><div className="form-two">
        <label className="field">Start date & time<input type="datetime-local" required value={local(event.start_at)} onChange={e=>change("start_at",new Date(e.target.value).toISOString())}/></label>
        <label className="field">End date & time<input type="datetime-local" required value={local(event.end_at)} onChange={e=>change("end_at",new Date(e.target.value).toISOString())}/></label>
        <label className="field">Venue<input value={event.venue||""} onChange={e=>change("venue",e.target.value)}/></label>
        <label className="field">Online meeting link<input type="url" value={event.online_link||""} onChange={e=>change("online_link",e.target.value)}/></label>
      </div></div>
      <div className="form-section"><h2>Tickets & registration</h2><div className="form-two">
        <label className="field">Capacity<input type="number" min="1" value={event.capacity??""} onChange={e=>change("capacity",e.target.value?Number(e.target.value):null)}/></label>
        <label className="field">Ticket type<select value={event.ticket_type} onChange={e=>change("ticket_type",e.target.value)}><option value="free">Free</option><option value="paid">Paid</option></select></label>
        {event.ticket_type==="paid"&&<label className="field">Ticket price (INR)<input type="number" min="1" step="0.01" value={event.price} onChange={e=>change("price",Number(e.target.value))}/></label>}
        <label className="field">Registration deadline<input type="datetime-local" value={event.registration_deadline?local(event.registration_deadline):""} onChange={e=>change("registration_deadline",e.target.value?new Date(e.target.value).toISOString():null)}/></label>
      </div></div>
      {error&&<div className="form-error">{error}</div>}
      <div className="form-footer"><span className="muted">Current status: {event.status}</span><div className="form-actions"><Link className="secondary-button" href="/organizer">Discard</Link><button className="primary-button" disabled={saving}>{saving?"Saving…":"Save changes"}</button></div></div>
    </form>
  </div>;
}