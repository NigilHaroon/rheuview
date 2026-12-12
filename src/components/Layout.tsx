import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { useAuth, isStaff } from "../auth";

export function Logo({ small }: { small?: boolean }) {
  return (
    <span className={`logo ${small ? "logo-sm" : ""}`}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" strokeWidth="6" />
        <circle cx="32" cy="32" r="7" fill="#f2b84b" />
      </svg>
      <span>
        Rheu<b>View</b>
      </span>
    </span>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const embed = new URLSearchParams(loc.search).has("embed");
  if (embed) return <main className="main embed"><Outlet /></main>;
  return (
    <div className="shell">
      <header className="topbar">
        <Link to={user ? "/learn" : "/"} className="brand">
          <Logo />
        </Link>
        {user && (
          <nav className="topnav">
            <NavLink to="/learn">Semesters</NavLink>
            <NavLink to="/scores">My scores</NavLink>
            {isStaff(user) && <NavLink to="/instructor">Instructor</NavLink>}
            {user.role === "admin" && <a href="/admin">Admin</a>}
          </nav>
        )}
        {user && (
          <div className="userbox">
            <span className="userchip">
              {user.name}
              <small>{user.role}</small>
            </span>
            <button className="btn btn-ghost btn-sm" onClick={async () => { await logout(); nav("/"); }}>
              Sign out
            </button>
          </div>
        )}
      </header>
      <main className="main">
        <Outlet />
      </main>
      <footer className="footer">
        RheuView · Rheumatology radiology for medical students · rheuview.com
      </footer>
    </div>
  );
}
