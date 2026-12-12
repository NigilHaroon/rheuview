#!/usr/bin/env node
// Creates (or resets) an account directly in the database. Use it for the first administrator.
// Usage: node scripts/create-user.mjs --email you@example.com --name "Your Name" --role admin [--password ...] [--remote]
import { execFileSync } from "node:child_process";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { writeFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const args = process.argv.slice(2);
const get = (k) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const email = get("email");
const name = get("name") || email;
const role = get("role") || "admin";
const password = get("password") || randomBytes(9).toString("base64url");
if (!email || !["admin", "instructor", "learner"].includes(role)) {
  console.error('Usage: node scripts/create-user.mjs --email you@example.com --name "Name" --role admin|instructor|learner [--password ...] [--remote]');
  process.exit(1);
}
const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, 100000, 32, "sha256");
const stored = `pbkdf2$100000$${salt.toString("base64")}$${hash.toString("base64")}`;
const id = randomBytes(12).toString("hex");
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const sql = `INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (${q(id)}, ${q(email)}, ${q(name)}, ${q(role)}, ${q(stored)}, ${Date.now()})
ON CONFLICT(email) DO UPDATE SET name = excluded.name, role = excluded.role, password_hash = excluded.password_hash, active = 1;`;
const tmp = join(mkdtempSync(join(tmpdir(), "rv-")), "user.sql");
writeFileSync(tmp, sql);
execFileSync("npx", ["wrangler", "d1", "execute", "rheuview", args.includes("--remote") ? "--remote" : "--local", "--file", tmp, "--yes"], {
  cwd: new URL("..", import.meta.url).pathname,
  stdio: ["ignore", "ignore", "inherit"],
});
console.log(`${role} account ready: ${email}${get("password") ? "" : `  password: ${password}`}`);
