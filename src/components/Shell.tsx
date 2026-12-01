import { NavLink, Outlet } from "react-router-dom";
import { useSession } from "../lib/session";
import { useTheme } from "../lib/theme";
import { initials, cap } from "../lib/format";
import { Icon, Logo, type IconName } from "./Icon";

export function Shell() {
  const { user, signOut } = useSession();
  const { theme, setPref } = useTheme();
  if (!user) return null;

  const items: { to: string; label: string; icon: IconName }[] = [
    { to: "/", label: "Dashboard", icon: "dashboard" },
    { to: "/brands", label: "Brands", icon: "brands" },
    ...(user.role === "admin" ? [{ to: "/admin", label: "Admin", icon: "admin" as IconName }] : []),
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
            <div className="label" style={{ fontSize: 10 }}>{user.role === "admin" ? "Admin" : cap(user.plan)}</div>
          </div>
          <button className="btn ghost sm hide-narrow" title="Sign out" onClick={() => void signOut()}><Icon name="logout" size={16} /></button>
        </div>
      </aside>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
