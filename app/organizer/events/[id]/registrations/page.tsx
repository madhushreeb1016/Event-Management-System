"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Registration } from "@/lib/types";

type Row = Registration & { profiles?: { full_name: string; email: string } | null };
export default function RegistrationsPage() {
  const { id } = useParams<{ id: string }>();
  const supabase = useMemo(() => createClient(), []);
  const [rows,setRows] = useState<Row[]>([]);
  const [title,setTitle] = useState("Event registrations");
  const [loading,setLoading] = useState(true);
  const [search,setSearch] = useState("");
  const [status,setStatus] = useState("all");
  const [busy,setBusy] = useState("");
  const [error,setError] = useState("");

  async function load() {
    setLoading(true);
    const { data: event } = await supabase.from("events").select("title").eq("id",id).maybeSingle();
    if (event?.title) setTitle(event.title);
    const { data,error } = await (supabase as any).from("registrations").select("*, profiles(full_name,email)").eq("event_id",id).order("created_at",{ascending:false});
    setRows((data || []) as Row[]); setError(error?.message || ""); setLoading(false);
  }
  useEffect(()=>{load();},[id]);

  const filtered = rows.filter(r => (status === "all" || r.status === status) && ((r.profiles?.full_name || "").toLowerCase().includes(search.toLowerCase()) || (r.profiles?.email || "").toLowerCase().includes(search.toLowerCase())));
  async function decide(row: Row, next: "confirmed" | "rejected") {
    setBusy(row.id); setError("");
    const { error } = await supabase.rpc("organizer_update_registration_status", { p_registration_id: row.id, p_status: next });
    setBusy(""); if(error) setError(error.message); else load();
  }
  function exportCsv() {
    const escape = (v: string) => '"' + v.replace(/"/g,'""') + '"';
    const csv = [["Name","Email","Status","Ticket type","Registered at"], ...filtered.map(r=>[r.profiles?.full_name || "Attendee",r.profiles?.email || "",r.status,"Standard",new Date(r.created_at).toISOString()])].map(row=>row.map(v=>escape(String(v))).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));
    const a=document.createElement("a"); a.href=url; a.download="event-registrations.csv"; a.click(); URL.revokeObjectURL(url);
  }
  return <div><div className="breadcrumb"><Link href="/organizer">← Back to events</Link><span>/</span> Registrations</div>
    <div className="page-heading"><div><div className="eyebrow">ATTENDEE MANAGEMENT</div><h1>{title}</h1><p>Review attendee requests and keep your guest list up to date.</p></div><button className="secondary-button" onClick={exportCsv}>↓ Export CSV</button></div>
    <div className="stat-grid compact-stats"><div className="stat-card"><span className="stat-label">Total</span><strong>{rows.length}</strong></div><div className="stat-card"><span className="stat-label">Confirmed</span><strong>{rows.filter(r=>r.status==="confirmed").length}</strong></div><div className="stat-card"><span className="stat-label">Waitlisted</span><strong>{rows.filter(r=>r.status==="waitlisted").length}</strong></div><div className="stat-card"><span className="stat-label">Pending</span><strong>{rows.filter(r=>r.status==="pending").length}</strong></div></div>
    <section className="panel"><div className="panel-heading"><div><h2>Attendee list</h2><p>Search and filter registrations for this event.</p></div></div>
      {error && <div className="notice">{error}</div>}
      <div className="table-toolbar"><label className="search-box">⌕ <input placeholder="Search name or email..." value={search} onChange={e=>setSearch(e.target.value)} /></label><select className="filter-select" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option>{["pending","confirmed","waitlisted","rejected","cancelled"].map(s=><option key={s} value={s}>{s[0].toUpperCase()+s.slice(1)}</option>)}</select></div>
      {loading ? <div className="loading-state"><span className="spinner"/>Loading registrations…</div> : filtered.length===0 ? <div className="empty-state"><div className="empty-icon">♧</div><h3>No registrations found</h3><p>New attendee registrations will appear here.</p></div> :
      <div className="table-wrap"><table><thead><tr><th>ATTENDEE</th><th>REGISTERED</th><th>TICKET</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{filtered.map(r=><tr key={r.id}><td><div className="attendee-cell"><div className="avatar small">{(r.profiles?.full_name || "A").slice(0,1)}</div><div><b>{r.profiles?.full_name || "Attendee"}</b><span>{r.profiles?.email || r.user_id}</span></div></div></td><td>{new Date(r.created_at).toLocaleDateString()}</td><td>Standard</td><td><span className={"status status-"+r.status}>{r.status}</span></td><td><div className="row-actions">{(r.status==="pending" || r.status==="waitlisted") && <><button disabled={busy===r.id} onClick={()=>decide(r,"confirmed")}>Approve</button><button className="danger-text" disabled={busy===r.id} onClick={()=>decide(r,"rejected")}>Reject</button></>}</div></td></tr>)}</tbody></table></div>}
    </section>
  </div>;
}