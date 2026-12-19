"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { AtSign, FileBarChart, MessageSquareText, CreditCard, UserCheck, LayoutDashboard, Users, ScanLine, CalendarRange, FileText, Star, Mic2, Settings, UserCog, Inbox, Bell, LogOut, Menu, X, ExternalLink, ClipboardCheck, MapPinned, UserPlus, Building2, Presentation, LayoutGrid, Send, Image as ImageIcon, UtensilsCrossed, Mail, HandHeart, BadgeCheck, BookOpen } from "lucide-react";
import { can, DEPT_ROLE_LABEL, ROLE_LABEL, type Perm } from "@/lib/permissions";
import { cn } from "@/lib/utils";

const ITEMS: { href: string; label: string; I: any; p: Perm | Perm[] }[] = [
  { href: "/admin", label: "Overview", I: LayoutDashboard, p: "dashboard" },
  { href: "/admin/registrations", label: "Registrations", I: Users, p: "registrations" },
  { href: "/admin/onsite", label: "Onsite Desk", I: UserPlus, p: "registrations.edit" },
  { href: "/admin/checkin", label: "Check-in", I: ScanLine, p: "checkin" },
  { href: "/admin/workshops", label: "Workshop Programme", I: ClipboardCheck, p: "workshops" },
  { href: "/admin/venues", label: "Venues & Map", I: MapPinned, p: "venues" },
  { href: "/admin/attendance", label: "Workshop Attendance", I: UserCheck, p: "attendance" },
  { href: "/admin/participants", label: "Workshop Participants", I: Users, p: "participants" },
  { href: "/admin/sessions", label: "Sessions & Programme", I: CalendarRange, p: "sessions" },
  { href: "/admin/dept", label: "My Department", I: Building2, p: ["dept.abstracts", "dept.sessions", "dept.flyers", "dept.guests"] },
  { href: "/admin/dept/abstracts", label: "Abstract Review", I: FileText, p: "dept.abstracts" },
  { href: "/admin/dept/sessions", label: "Session Agenda", I: Presentation, p: "dept.sessions" },
  { href: "/admin/dept/flyers", label: "Session Flyers", I: ImageIcon, p: "dept.flyers" },
  { href: "/admin/dept/guests", label: "Guest Approvals", I: BadgeCheck, p: "dept.guests" },
  { href: "/admin/abstracts", label: "Abstracts", I: FileText, p: "abstracts" },
  { href: "/admin/programme", label: "Scientific Programme", I: LayoutGrid, p: "programme" },
  { href: "/admin/invitations", label: "Invitations", I: Send, p: "invitations" },
  { href: "/admin/emails", label: "Automated Emails", I: Mail, p: "emails" },
  { href: "/admin/volunteers", label: "Volunteers", I: HandHeart, p: "volunteers" },
  { href: "/admin/departments", label: "Departments", I: Building2, p: "departments" },
  { href: "/admin/flyers", label: "Flyer Review", I: ImageIcon, p: "flyers" },
  { href: "/admin/catering", label: "Catering Headcounts", I: UtensilsCrossed, p: "catering" },
  { href: "/admin/feedback", label: "Live Feedback", I: Star, p: "feedback" },
  { href: "/admin/content", label: "Speakers & Committee", I: Mic2, p: "content" },
  { href: "/admin/messages", label: "Enquiries", I: Inbox, p: "messages" },
  { href: "/admin/communications", label: "Reminders & Certificates", I: Bell, p: "notifications" },
  { href: "/admin/notify-departments", label: "Email Departments", I: Mail, p: "notify.depts" },
  { href: "/admin/settings", label: "Event Settings", I: Settings, p: "settings" },
  { href: "/admin/payments", label: "Payments (PayPro)", I: CreditCard, p: "payments" },
  { href: "/admin/payments/report", label: "PayPro Report", I: FileBarChart, p: "payments" },
  { href: "/admin/email-settings", label: "Email settings", I: AtSign, p: "mail" },
  { href: "/admin/messaging", label: "WhatsApp / SMS (xNotify)", I: MessageSquareText, p: "messaging" },
  { href: "/admin/users", label: "Users & Roles", I: UserCog, p: "users" },
];

export function Sidebar({ user }: { user: { name: string; email: string; role: string; perms: string[]; depts: { department: string; role: string }[] } }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const nav = (
    <nav className="flex h-full flex-col">
      {/* 23 Nov 2026 (LNH): the logo opens the admin dashboard */}
      <Link href="/admin" className="flex items-center gap-3 px-5 py-5 hover:opacity-90" aria-label="Admin dashboard" onClick={() => setOpen(false)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/lnh-mark-light.png" alt="LNH" className="h-9 w-auto" />
        <div className="leading-tight"><p className="font-display text-sm font-bold text-white">9th LNH Symposium</p><p className="text-[10px] uppercase tracking-[0.2em] text-lnh-sky">Admin console</p></div>
      </Link>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {ITEMS.filter((i) => (Array.isArray(i.p) ? i.p : [i.p]).some((p) => can(user, p))).map(({ href, label, I }) => {
          const on = href === "/admin" || href === "/admin/dept" ? path === href : path.startsWith(href) && !(href === "/admin/payments" && path.startsWith("/admin/payments/report"));
          return (
            <li key={href}>
              <Link href={href} onClick={() => setOpen(false)} className={cn("flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition", on ? "bg-white/10 font-semibold text-white" : "text-slate-400 hover:bg-white/5 hover:text-white")}>
                <I className={cn("h-4 w-4", on && "text-lnh-rose")} />{label}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-white/10 p-4">
        {/* 23 Nov 2026: the user guide, for every login */}
        <Link href="/admin/manual" onClick={() => setOpen(false)} className={cn("mb-2 flex items-center gap-2 text-xs hover:text-white", path.startsWith("/admin/manual") ? "font-semibold text-white" : "text-slate-400")}><BookOpen className="h-3.5 w-3.5" />Training Manual</Link>
        <Link href="/" target="_blank" className="mb-3 flex items-center gap-2 text-xs text-slate-400 hover:text-white"><ExternalLink className="h-3.5 w-3.5" />View website</Link>
        <p className="truncate text-sm font-semibold text-white">{user.name}</p>
        <p className="truncate text-xs text-slate-400">{user.role === "DEPARTMENT" && user.depts.length ? "Department staff" : ROLE_LABEL[user.role] ?? user.role}</p>
        {user.depts.slice(0, 3).map((d) => <p key={d.department} className="truncate text-[11px] text-slate-500">{d.department} · {DEPT_ROLE_LABEL[d.role as keyof typeof DEPT_ROLE_LABEL] ?? d.role}</p>)}
        {user.depts.length > 3 && <p className="text-[11px] text-slate-500">+{user.depts.length - 3} more departments</p>}
        <form action="/api/admin/logout" method="POST"><button className="mt-3 flex items-center gap-2 text-xs text-slate-400 hover:text-lnh-rose"><LogOut className="h-3.5 w-3.5" />Sign out</button></form>
      </div>
    </nav>
  );
  return (
    <>
      <div className="sticky top-0 z-30 flex items-center justify-between bg-ink px-4 py-3 lg:hidden print:hidden">
        <p className="font-display text-sm font-bold text-white">LNH Admin</p>
        <button onClick={() => setOpen(!open)} className="text-white" aria-label="Menu">{open ? <X /> : <Menu />}</button>
      </div>
      <aside className={cn("fixed inset-y-0 left-0 z-40 w-64 bg-ink transition-transform lg:translate-x-0 print:hidden", open ? "translate-x-0" : "-translate-x-full")}>{nav}</aside>
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
    </>
  );
}
