// Server only. Never import this from a "use client" file.
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const BUCKET = "voicemails";
export const PEAKS = 220;
export const MAX_BYTES = 4 * 1024 * 1024;
export const COOKIE = "voicemail_inbox";
const SESSION_HOURS = 12;

export type PublicRecording = { id: string; seconds: number; peaks: number[] };
export type InboxRecording = PublicRecording & {
  mayShare: boolean;
  publishedAt: string | null;
  heardAt: string | null;
  createdAt: string;
};
type Row = {
  id: string;
  path: string;
  seconds: number;
  peaks: number[];
  may_share: boolean;
  published_at: string | null;
  heard_at: string | null;
  created_at: string;
};

const secret = () => process.env.VOICEMAIL_SECRET ?? "";
const password = () => process.env.VOICEMAIL_INBOX_PASSWORD ?? "";

export function isReady() {
  return Boolean(
    process.env.VOICEMAIL_SUPABASE_URL &&
      process.env.VOICEMAIL_SUPABASE_SECRET_KEY &&
      secret().length >= 32
  );
}

let client: SupabaseClient | null = null;
export function db() {
  client ??= createClient(
    process.env.VOICEMAIL_SUPABASE_URL!,
    process.env.VOICEMAIL_SUPABASE_SECRET_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  return client;
}

const sign = (purpose: string, text: string) =>
  createHmac("sha256", secret()).update(`${purpose}:${text}`).digest("hex");

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const reply = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/* ---------- limits ---------- */

export async function allow(request: Request, action: string, limit: number, minutes: number) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const { data, error } = await db().rpc("voicemail_allow", {
    p_key: sign("limit", `${action}:${ip}`),
    p_limit: limit,
    p_minutes: minutes,
  });
  if (error) throw error;
  return data === true;
}

/* ---------- submission numbers ---------- */

export function newNumber() {
  return Array.from({ length: 3 }, () => String(randomInt(10000)).padStart(4, "0")).join("-");
}

export function hashNumber(number: unknown) {
  const digits = typeof number === "string" ? number.replace(/\D/g, "") : "";
  return digits.length === 12 ? sign("number", digits) : null;
}

export async function findByNumber(number: unknown): Promise<Row | null> {
  const hash = hashNumber(number);
  if (!hash) return null;
  const { data, error } = await db().from("voicemails").select("*").eq("code_hash", hash).maybeSingle();
  if (error) throw error;
  return data as Row | null;
}

export async function findById(id: unknown): Promise<Row | null> {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await db().from("voicemails").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data as Row | null;
}

/* ---------- recordings ---------- */

/** Reads the file's first bytes, so the type doesn't depend on what the browser claims. */
export function audioType(b: Uint8Array) {
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { mime: "audio/webm", ext: "webm" };
  if (String.fromCharCode(...b.slice(4, 8)) === "ftyp") return { mime: "audio/mp4", ext: "m4a" };
  if (String.fromCharCode(...b.slice(0, 4)) === "OggS") return { mime: "audio/ogg", ext: "ogg" };
  return null;
}

export async function save(bytes: Uint8Array, seconds: number, peaks: number[], mayShare: boolean) {
  const type = audioType(bytes);
  if (!type) return null;
  const path = `${crypto.randomUUID()}.${type.ext}`;
  const files = db().storage.from(BUCKET);
  const upload = await files.upload(path, bytes, { contentType: type.mime, cacheControl: "60" });
  if (upload.error) throw upload.error;

  const number = newNumber();
  const { error } = await db().from("voicemails").insert({
    code_hash: hashNumber(number),
    path,
    mime: type.mime,
    bytes: bytes.length,
    seconds,
    peaks,
    may_share: mayShare,
  });
  if (error) {
    await files.remove([path]);
    throw error;
  }
  return number;
}

/** A private link that stops working after five minutes. */
export async function listenUrl(row: Row, download?: string) {
  const { data, error } = await db()
    .storage.from(BUCKET)
    .createSignedUrl(row.path, 300, download ? { download } : undefined);
  if (error) throw error;
  return data.signedUrl;
}

export async function erase(row: Row) {
  const file = await db().storage.from(BUCKET).remove([row.path]);
  if (file.error) throw file.error;
  const { error } = await db().from("voicemails").delete().eq("id", row.id);
  if (error) throw error;
}

export async function update(id: string, values: Partial<Row>) {
  const { error } = await db().from("voicemails").update(values).eq("id", id);
  if (error) throw error;
}

/** Only works on recordings the person agreed to share. */
export async function publish(id: string) {
  const { data, error } = await db()
    .from("voicemails")
    .update({ published_at: new Date().toISOString() })
    .eq("id", id)
    .eq("may_share", true)
    .select("id");
  if (error) throw error;
  return data.length === 1;
}

export async function listPublic(): Promise<PublicRecording[]> {
  const { data, error } = await db()
    .from("voicemails")
    .select("id, seconds, peaks")
    .eq("may_share", true)
    .not("published_at", "is", null)
    .order("published_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data as Row[]).map((r) => ({ id: r.id, seconds: Number(r.seconds), peaks: r.peaks }));
}

export async function listInbox(): Promise<InboxRecording[]> {
  const { data, error } = await db()
    .from("voicemails")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw error;
  return (data as Row[]).map((r) => ({
    id: r.id,
    seconds: Number(r.seconds),
    peaks: r.peaks,
    mayShare: r.may_share,
    publishedAt: r.published_at,
    heardAt: r.heard_at,
    createdAt: r.created_at,
  }));
}

/* ---------- Geloy's private page ---------- */

export const inboxReady = () => isReady() && password().length >= 12;

export const passwordMatches = (typed: unknown) =>
  typeof typed === "string" && inboxReady() && same(sign("password", typed), sign("password", password()));

const seal = (expires: string) => sign("session", `${expires}:${password()}`);

export function newSession() {
  const expires = String(Date.now() + SESSION_HOURS * 3600_000);
  return { value: `${expires}.${seal(expires)}`, maxAge: SESSION_HOURS * 3600 };
}

export function sessionIsValid(value: string | undefined) {
  if (!value || !inboxReady()) return false;
  const [expires, mark = ""] = value.split(".");
  return Number(expires) > Date.now() && same(mark, seal(expires));
}
