import { NavLink, Outlet } from "react-router-dom";
import { BillingBanner } from "../pages/Billing";
import { useUpdates } from "../lib/updates";
import { useSession } from "../lib/session";
import { useTheme } from "../lib/theme";
import { initials, cap } from "../lib/format";
import { Icon, Logo, type IconName } from "./Icon";

export function Shell() {
  const { user, signOut, can, config } = useSession();
  const { theme, setPref } = useTheme();
  if (!user) return null;

  const items: { to: string; label: string; icon: IconName }[] = [
    { to: "/", label: "Dashboard", icon: "dashboard" },
    { to: "/brands", label: "Brands", icon: "brands" },
    ...(config?.addons?.webdesigner ? [{ to: "/web-designer", label: "Web Designer", icon: "code" as IconName }] : []),
    ...(can("resell_services") && user.role !== "admin" ? [{ to: "/agency", label: "Agency", icon: "user" as IconName }] : []),
    ...(user.role === "admin" ? [{ to: "/admin", label: "Admin", icon: "admin" as IconName }] : []),
    ...(user.role === "staff" ? [{ to: "/admin", label: "Customers", icon: "user" as IconName }] : []),
    { to: "/settings", label: "Settings", icon: "settings" },
  ];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brandmark">
          <Logo />
          <b className="hide-narrow">AuthorityForge</b>
        </div>
        {items.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.to === "/"} className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
            <Icon name={i.icon} />
            <span className="hide-narrow">{i.label}</span>
          </NavLink>
        ))}
        <div className="spacer" />
        <button className="nav-item" style={{ background: "none", border: 0, width: "100%", textAlign: "left" }}
          onClick={() => setPref(theme === "dark" ? "light" : "dark")}>
          <Icon name={theme === "dark" ? "sun" : "moon"} />
          <span className="hide-narrow">{theme === "dark" ? "Light mode" : "Dark mode"}</span>
        </button>
        <div className="user-chip" style={{ marginTop: 8 }}>
          <div className="avatar">{initials(user.name, user.email)}</div>
          <div className="hide-narrow" style={{ minWidth: 0, flex: 1 }}>
            <div className="truncate" style={{ fontWeight: 600, fontSize: 13 }}>{user.name || user.email}</div>
            <div className="label" style={{ fontSize: 10 }}>{user.role === "admin" ? "Admin" : user.role === "staff" ? "Staff · view only" : cap(user.plan)}</div>
          </div>
          <button className="btn ghost sm hide-narrow" title="Sign out" onClick={() => void signOut()}><Icon name="logout" size={16} /></button>
        </div>
      </aside>
      <main className="main">
        <UpdateBanner />
        <BillingBanner />
        {user.role === "staff" && <div className="update-banner"><Icon name="user" size={16} /><div style={{ flex: 1 }}><b>View-only staff account.</b> You can look at every brand and customer; changes are made by an admin.</div></div>}
        <Outlet />
      </main>
    </div>
  );
}

function UpdateBanner() {
  const u = useUpdates();
  if (u.dismissed || !["available", "downloading", "ready"].includes(u.phase)) return null;
  return (
    <div className="update-banner">
      <Icon name="download" size={16} />
      <div style={{ flex: 1 }}>
        {u.phase === "available" && <><b>AuthorityForge {u.version} is available.</b> Install it now — the app restarts in a few seconds and you stay signed in.</>}
        {u.phase === "downloading" && <><b>Downloading {u.version}…</b> {u.progress}%</>}
        {u.phase === "ready" && <b>Installing — AuthorityForge will restart…</b>}
      </div>
      {u.phase === "available" && <>
        <button className="btn ghost sm" onClick={u.dismiss}>Later</button>
        <button className="btn primary sm" onClick={() => void u.install()}>Update &amp; restart</button>
      </>}
      {u.phase === "downloading" && <div className="bar" style={{ width: 140 }}><i style={{ width: `${u.progress}%` }} /></div>}
    </div>
  );
}
