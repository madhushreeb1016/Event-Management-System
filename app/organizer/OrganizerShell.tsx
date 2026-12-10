"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const links = [
  { href: "/organizer", label: "Overview", icon: "▦" },
  { href: "/organizer/events/new", label: "Create event", icon: "+" },
  { href: "/organizer/announcements", label: "Announcements", icon: "✉" },
];

export default function OrganizerShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [name, setName] = useState("Organizer");
  const [email, setEmail] = useState("");
  const [unread, setUnread] = useState(0);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !active) return;
      const { data } = await supabase.from("profiles").select("full_name,email").eq("id", user.id).maybeSingle();
      if (active) {
        setName(data?.full_name || user.email?.split("@")[0] || "Organizer");
        setEmail(data?.email || user.email || "");
      }
      const { count } = await supabase.from("notifications").select("*", { count: "exact", head: true }).eq("user_id", user.id).eq("read", false);
      if (active) setUnread(count || 0);
    }
    load();
    return () => { active = false; };
  }, []);

  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="org-frame">
      <aside className="org-sidebar">
        <Link href="/organizer" className="brand"><span className="brand-mark">g</span><span>gatherly</span></Link>
        <div className="side-caption">WORKSPACE</div>
        <nav className="side-nav">
          {links.map(item => <Link key={item.href} href={item.href} className={path === item.href || (item.href === "/organizer" && path.startsWith("/organizer/events/") && path !== "/organizer/events/new") ? "side-link active" : "side-link"}><span className="side-icon">{item.icon}</span>{item.label}</Link>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card"><span className="help-icon">✦</span><b>Need a hand?</b><p>Make your next event a success.</p><a href="mailto:support@gatherly.example">Contact support ↗</a></div>
          <div className="profile-mini"><div className="avatar">{name.slice(0,1).toUpperCase()}</div><div className="profile-copy"><b>{name}</b><span>Organizer</span></div><button className="dots" onClick={() => setMenu(!menu)} aria-label="Open user menu">···</button>{menu && <div className="user-menu"><span>{email}</span><button onClick={signOut}>Sign out</button></div>}</div>
        </div>
      </aside>
      <main className="org-main">
        <header className="org-header"><div className="mobile-brand"><span className="brand-mark">g</span> gatherly</div><div className="header-spacer" /><button className="icon-button notification-button" title="Unread notifications">♧{unread > 0 && <i>{unread}</i>}</button><button className="header-user" onClick={() => setMenu(!menu)}><span className="avatar small">{name.slice(0,1).toUpperCase()}</span><span>{name}</span><span>⌄</span></button>{menu && <div className="header-menu"><span>{email}</span><button onClick={signOut}>Sign out</button></div>}</header>
        <div className="org-content">{children}</div>
      </main>
    </div>
  );
}