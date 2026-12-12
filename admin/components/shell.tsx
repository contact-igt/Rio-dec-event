"use client";

import { CalendarDays, ChevronRight, ClipboardList, House, Images, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Settings, Trophy, Users, ChartNoAxesColumnIncreasing } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect,useState, type ReactNode } from "react";
import { adminRequest,competitionSelectionKey,selectedCompetition,type StaffProfile } from "../lib/api";
import { Brand, Modal } from "./ui";

const navigation = [
  { href: "/dashboard", name: "Dashboard", icon: House },
  { href: "/participants", name: "Participants", icon: Users },
  { href: "/gallery", name: "Gallery & Judging", icon: Images },
  { href: "/rankings", name: "Rankings", icon: ChartNoAxesColumnIncreasing },
  { href: "/winners", name: "Winners", icon: Trophy },
  { href: "/rounds", name: "Rounds & Schedule", icon: CalendarDays },
  { href: "/settings", name: "Settings", icon: Settings },
];
const judgesNavigation = [navigation[1], { ...navigation[2], name: "Gallery" }, { href: "/scoring", name: "Scoring", icon: ChartNoAxesColumnIncreasing }];
const WorkspaceProfile = createContext<StaffProfile | undefined>(undefined);
export const useWorkspaceProfile = () => useContext(WorkspaceProfile);
const CompetitionSelection = createContext<{ id:string|null;name?:string;status?:string;select(id:string):void; refresh():void } | undefined>(undefined);
export const useCompetitionSelection=()=>useContext(CompetitionSelection);

function MenuLinks({ pathname, signOut, onNavigate, links }: { pathname: string; signOut(): void; onNavigate?: () => void; links: typeof navigation }) {
  return <nav className="sidebar-nav" aria-label="Admin navigation">
    {links.map(({ href, name, icon: Icon }) => {
      const active = pathname === href || pathname.startsWith(href + "/");
      return <Link className={`nav-link${href === "/settings" ? " nav-link--settings" : ""}`} aria-current={active ? "page" : undefined}
        key={href} href={href} onClick={onNavigate} title={name}><Icon size={20} aria-hidden /><span>{name}</span></Link>;
    })}
    <button type="button" className="nav-link" onClick={signOut} title="Logout"><LogOut size={20} aria-hidden /><span>Logout</span></button>
  </nav>;
}

export function Shell({ children, profile, demo }: { children: ReactNode; profile: StaffProfile; demo?: boolean }) {
  const { email, role, displayName } = profile;
  const adminLabel = displayName ?? email;
  const judge = role === "JUDGE";
  const allowedLinks = judge && profile.weeklyScoring ? [navigation[1], { ...navigation[2], name: "Weekly Judging" }]
    : judge ? (profile.clientWorkflow ? judgesNavigation.map((link) =>
    link.href === "/gallery" ? { ...link, name: "Weekly Shortlisting" } :
      link.href === "/scoring" ? { ...link, name: "Final Judging" } : link) : judgesNavigation)
    : profile.judging ? [...navigation.slice(0, -1), { href: "/judges", name: "Judges", icon: Users }, navigation.at(-1)!] : navigation;
  const links = !judge && profile.clientWorkflow
    ? [allowedLinks[0], { href: "/competitions", name: "Competitions", icon: ClipboardList }, ...allowedLinks.slice(1)] : allowedLinks;
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const [selection,setSelection] = useState<string|null>(null);
  const [available,setAvailable] = useState<{ id:string;name:string;status:string }[]>();
  const [selectRevision,setSelectRevision] = useState(0);
  const active = links.find((item) => pathname === item.href || pathname.startsWith(item.href + "/"));
  const allowSelection = !judge && Boolean(profile.clientWorkflow);
  useEffect(() => {
    if (!allowSelection) return;
    const controller = new AbortController();
    adminRequest<{ rows:{ id:string;name:string;status:string }[] }>("/competitions",{ signal:controller.signal }).then(({ rows }) => {
      const valid = rows.filter((item) => item.status!=="DRAFT");
      const id = selectedCompetition();
      const next = valid.some((item) => item.id===id) ? id :
        (valid.find((item) => ["ACTIVE","PAUSED","ENDED"].includes(item.status)) ?? valid[0])?.id ?? null;
      if (controller.signal.aborted) return;
      if (next) window.localStorage.setItem(competitionSelectionKey,next);else window.localStorage.removeItem(competitionSelectionKey);
      setAvailable(valid);setSelection(next);
    }).catch(() => { if (!controller.signal.aborted) setAvailable([]); });
    return () => controller.abort();
  },[allowSelection,selectRevision]);
  const chosen = available?.find((item) => item.id===selection);
  function select(id:string) {
    window.localStorage.setItem(competitionSelectionKey,id);
    setSelection(id);
  }
  async function signOut() {
    try {
      await adminRequest("/auth/logout", { method: "POST" });
      window.localStorage.removeItem(competitionSelectionKey);
      router.replace(judge ? "/judge-login" : "/login");
      router.refresh();
    } catch { setLogoutError(true); }
  }
  return <div className={`shell${collapsed ? " shell--collapsed" : ""}`}>
    <a className="skip-link" href="#main">Skip to content</a>
    <aside className="sidebar">
      <Link href={judge ? "/scoring" : "/dashboard"} className="sidebar-logo" aria-label={judge ? "RIO judge workspace" : "RIO Admin dashboard"}><Brand /></Link>
      <div className="sidebar-title">RIO Competition<br /><span>Management</span></div>
      <MenuLinks pathname={pathname} signOut={signOut} links={links} />
      <button type="button" className="nav-link collapse-button" onClick={() => setCollapsed(!collapsed)}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
        {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}<span>Collapse sidebar</span>
      </button>
    </aside>
    <div className="shell-content">
      <header className="topbar">
        <div className="breadcrumb">
          <button className="icon-button mobile-menu" type="button" aria-label="Open navigation" onClick={() => setDrawer(true)}><Menu size={21} /></button>
          <span className="breadcrumb-root">{demo ? "Demo · Fictional data" : judge ? "Judge workspace" : "Admin workspace"}</span><ChevronRight size={14} aria-hidden />
          <strong>{active?.name ?? "Administration"}</strong>
        </div>
        <div className="topbar-side">
          {allowSelection && Boolean(available?.length) && <label className="competition-selector">
            <span className="sr-only">View competition</span>
            <select aria-label="View competition" value={selection ?? ""} onChange={(event) => {
              const id = event.currentTarget.value;
              select(id);
              const query = new URLSearchParams(window.location.search);
              if (query.has("records") || query.has("history")) router.push(`/competitions?records=${id}`);
            }}>
              {available?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>}
          {judge ? <span className="profile-link">{email}</span> : <Link href="/settings" className="profile-link" aria-label="Admin profile settings">
            <span className="avatar">{adminLabel.slice(0, 1).toUpperCase()}</span><span>{adminLabel}</span>
          </Link>}
        </div>
      </header>
      <main id="main" className="main" tabIndex={-1}>{logoutError && <p className="field-error" role="alert">Could not sign out. Try again.</p>}
        <WorkspaceProfile value={profile}><CompetitionSelection value={{ id:selection,name:chosen?.name,status:chosen?.status,select,
          refresh:() => setSelectRevision((value) => value+1) }}>
          {allowSelection && !available ? <p role="status">Loading competitions…</p> :
            <div key={selection ?? "default"}>{children}</div>}
        </CompetitionSelection></WorkspaceProfile></main>
    </div>
    {drawer && <Modal title="Admin navigation" onClose={() => setDrawer(false)} className="nav-drawer">
      <MenuLinks pathname={pathname} signOut={() => { setDrawer(false); void signOut(); }} onNavigate={() => setDrawer(false)} links={links} />
    </Modal>}
  </div>;
}
