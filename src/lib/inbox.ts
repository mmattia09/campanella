import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { randomToken } from "./session";
import { env } from "./env";

export type InboxItem = {
  id: string;
  token: string;
  title: string;
  subject: string | null;
  due: string | null;
  notes: string | null;
  hours: number | null;
  created_at: string;
  event_id: string | null;
  task_id: string | null;
  organized_at: string | null;
};

export function addInboxItem(input: { title: string; subject?: string | null; due?: string | null; notes?: string | null; hours?: number | null }): InboxItem {
  const item: InboxItem = {
    id: randomUUID(),
    // 32 random bytes: the link itself is the credential, so it must not be guessable.
    token: randomToken(32),
    title: input.title,
    subject: input.subject ?? null,
    due: input.due ?? null,
    notes: input.notes ?? null,
    hours: input.hours ?? null,
    created_at: new Date().toISOString(),
    event_id: null,
    task_id: null,
    organized_at: null,
  };
  db()
    .prepare(
      "INSERT INTO inbox (id, token, title, subject, due, notes, hours, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(item.id, item.token, item.title, item.subject, item.due, item.notes, item.hours, item.created_at);
  return item;
}

export function listInbox(): InboxItem[] {
  return db().prepare("SELECT * FROM inbox WHERE organized_at IS NULL ORDER BY created_at DESC").all() as InboxItem[];
}

export function countInbox(): number {
  return (db().prepare("SELECT COUNT(*) AS n FROM inbox WHERE organized_at IS NULL").get() as { n: number }).n;
}

export function inboxByToken(token: string): InboxItem | null {
  if (!token || token.length < 20) return null;
  return (db().prepare("SELECT * FROM inbox WHERE token = ?").get(token) as InboxItem | undefined) ?? null;
}

export function inboxById(id: string): InboxItem | null {
  return (db().prepare("SELECT * FROM inbox WHERE id = ?").get(id) as InboxItem | undefined) ?? null;
}

export function updateInboxFields(id: string, f: { title: string; subject: string | null; due: string | null; notes: string | null; hours: number | null }) {
  db()
    .prepare("UPDATE inbox SET title = ?, subject = ?, due = ?, notes = ?, hours = ? WHERE id = ?")
    .run(f.title, f.subject, f.due, f.notes, f.hours, id);
}

export function markOrganized(id: string, eventId: string, taskId: string) {
  db()
    .prepare("UPDATE inbox SET event_id = ?, task_id = ?, organized_at = ? WHERE id = ?")
    .run(eventId, taskId, new Date().toISOString(), id);
}

/** Back to the inbox: its task never reached Google Calendar. */
export function unmarkOrganized(id: string) {
  db().prepare("UPDATE inbox SET event_id = NULL, task_id = NULL, organized_at = NULL WHERE id = ?").run(id);
}

export function deleteInboxItem(id: string) {
  db().prepare("DELETE FROM inbox WHERE id = ?").run(id);
}

export function organizeUrl(item: Pick<InboxItem, "token">): string {
  return `${env.baseUrl}/organizza/${item.token}`;
}
