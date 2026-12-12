import { useEffect, useState } from "react";
import { api, fmtDate } from "../../api";
import { useAuth } from "../../auth";

export default function Users() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<any[] | null>(null);
  const [form, setForm] = useState({ name: "", email: "", role: "instructor", password: "" });
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [filter, setFilter] = useState("all");
  const load = () => api("/api/admin/users").then((r) => setUsers(r.users));
  useEffect(() => { load(); }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await api("/api/admin/users", { body: form });
      setMsg(`Created ${form.role} account for ${form.email}. Share the password with them securely.`);
      setForm({ name: "", email: "", role: form.role, password: "" });
      load();
    } catch (err: any) { setError(err.message); }
  };
  const update = async (id: string, body: any) => {
    try { await api(`/api/admin/users/${id}`, { method: "PUT", body }); load(); } catch (err: any) { window.alert(err.message); }
  };
  const resetPw = async (u: any) => {
    const pw = window.prompt(`New password for ${u.email} (at least 8 characters):`);
    if (pw) await update(u.id, { password: pw });
  };
  const del = async (u: any) => {
    if (!window.confirm(`Delete ${u.name} (${u.email}) and all their scores? This can't be undone.`)) return;
    await api(`/api/admin/users/${u.id}`, { method: "DELETE" });
    load();
  };

  if (!users) return <div className="loading">Loading…</div>;
  const shown = users.filter((u) => filter === "all" || u.role === filter);
  return (
    <div className="page">
      <div className="page-head"><div><p className="eyebrow">Admin</p><h1>Users</h1></div></div>
      <form className="card form" onSubmit={create}>
        <h3>Add an account</h3>
        <div className="grid4">
          <label>Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
          <label>Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></label>
          <label>Role
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="instructor">Instructor</option><option value="learner">Learner</option><option value="admin">Administrator</option>
            </select>
          </label>
          <label>Temporary password<input type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} minLength={8} required /></label>
        </div>
        {error && <div className="error">{error}</div>}
        {msg && <div className="notice">{msg}</div>}
        <div><button className="btn btn-primary">Create account</button></div>
      </form>
      <div className="tabs tabs-line">
        {["all", "admin", "instructor", "learner"].map((f) => (
          <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
            {f === "all" ? "All" : f[0].toUpperCase() + f.slice(1) + "s"} ({f === "all" ? users.length : users.filter((u) => u.role === f).length})
          </button>
        ))}
      </div>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Joined</th><th /></tr></thead>
          <tbody>
            {shown.map((u) => (
              <tr key={u.id} className={u.active ? "" : "inactive"}>
                <td>{u.name}{u.id === me?.id ? " (you)" : ""}</td>
                <td>{u.email}</td>
                <td>
                  <select value={u.role} disabled={u.id === me?.id} onChange={(e) => update(u.id, { role: e.target.value })}>
                    <option value="learner">Learner</option><option value="instructor">Instructor</option><option value="admin">Administrator</option>
                  </select>
                </td>
                <td>{u.active ? "Active" : "Deactivated"}</td>
                <td>{fmtDate(u.created_at)}</td>
                <td className="nowrap">
                  <button className="btn btn-sm" onClick={() => resetPw(u)}>Reset password</button>
                  {u.id !== me?.id && <button className="btn btn-sm btn-ghost" onClick={() => update(u.id, { active: !u.active })}>{u.active ? "Deactivate" : "Reactivate"}</button>}
                  {u.id !== me?.id && <button className="btn btn-sm btn-danger" onClick={() => del(u)}>Delete</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
