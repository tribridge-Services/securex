// SECUREX API: one Edge Function, many actions. Runs with service_role, so every action re-checks the caller.
import { createClient } from "npm:@supabase/supabase-js@2";
import { deviceHash } from "./device.ts";
import { escrowOn, sealSecret, sealWebKey, unsealWebKey, WEB_KEY_RE } from "./webkey.ts";
import { wmSeed } from "./forensic.ts";
import { AiError, checkImage, geminiRead, matchReadings, modelList, readingsFromText } from "./traceai.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const BUCKET = "protected-files";
// Sign-in delivery: a recipient signs in with an emailed code and opens the file from "Received files". No link is ever needed.
// The file key is kept sealed with WEB_KEY_SECRET when that is set, otherwise with this project's service-role key (always present),
// so this works with no extra setup. Do not change the secret later: files sealed under the old one stop opening.
const WEB_SECRET = sealSecret(Deno.env.get("WEB_KEY_SECRET"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
const ESCROW = escrowOn(WEB_SECRET);
// Invisible watermark seeds are derived from this (see forensic.ts). Never sent anywhere.
const WM_SECRET = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
// Optional: lets the owner have Google Gemini read the visible watermark off a leaked screenshot (Trace a leak). Off unless a key is set.
const GEMINI_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const GEMINI_MODELS = modelList(Deno.env.get("GEMINI_MODEL"));
const MIMES = ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime", "application/pdf"];
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
class HttpError extends Error { constructor(public status: number, public code: string, public detail?: string) { super(code); } }
const fail = (status: number, code: string, detail?: string): never => { throw new HttpError(status, code, detail); };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const clean = (s: unknown, max = 200) => String(s ?? "").trim().slice(0, max);
const isEmail = (s: string) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(s);
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const traceCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => ALPHA[x % 32]).join("");
const cfg = async (k: string) => (await admin.from("app_config").select("value").eq("key", k).maybeSingle()).data?.value;

async function who(req: Request) {
  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) fail(401, "unauthorized");
  if (!data.user!.email_confirmed_at) fail(403, "email_unverified"); // only OTP-verified emails count as identity
  const { data: p } = await admin.from("profiles").select("id,email,first_name,last_name,is_admin,suspended").eq("id", data.user!.id).single();
  if (!p) fail(401, "unauthorized");
  if (p!.suspended) fail(403, "account_suspended");
  return { ...p!, email: (data.user!.email ?? "").toLowerCase() }; // identity = the verified auth email
}
async function allow(key: string, max: number, secs: number) {
  const { data } = await admin.rpc("hit_rate_limit", { p_key: key, p_limit: max, p_seconds: secs });
  return data !== false;
}
async function limit(key: string, max: number, secs: number) {
  if (!(await allow(key, max, secs))) fail(429, "rate_limited");
}
const log = async (owner: string | null, file: string | null, actor: string | null, event: string, result: string, meta: object = {}) => {
  await admin.from("access_logs").insert({ owner_id: owner, file_id: file, actor_id: actor, event, result, meta });
};
const notify = async (user_id: string, kind: string, body: string, file_id: string | null = null) => {
  await admin.from("notifications").insert({ user_id, kind, body, file_id });
};
const wants = async (uid: string, col: "notify_opens" | "notify_capture") =>
  (await admin.from("user_settings").select(col).eq("user_id", uid).maybeSingle()).data?.[col] !== false;
const ownFile = async (uid: string, id: string) => {
  const { data } = await admin.from("secure_files").select("*").eq("id", id).eq("owner_id", uid).maybeSingle();
  return data ?? fail(404, "not_found");
};

// One device per recipient: the first device that gets this far is remembered, and only that device may use the
// share from then on (as many sign-ins and views as the share allows). Any other device gets "device_locked".
// The check is atomic in Postgres (bind_device, migration 0004), so two devices arriving together cannot both win.
async function deviceGate(fileId: string, viewerId: string, rawDeviceId: unknown): Promise<string> {
  const h = await deviceHash(rawDeviceId);
  if (!h) return "device_required"; // missing or malformed ID (old client, tampered request): fail closed
  const { data, error } = await admin.rpc("bind_device", { p_file: fileId, p_viewer: viewerId, p_device: h });
  if (error) { console.error("bind_device failed (is migration 0004 applied?)", error.message); fail(500, "device_check_failed"); }
  return data === "bound" || data === "ok" ? "ok" : data === "device_locked" ? "device_locked" : "not_authorized";
}

// Read-only version of the gate: says whether this device would be refused, without ever claiming the share for it.
// The file card uses it, so merely LOOKING at a share (in an in-app browser, or on a phone that cannot decrypt it) can no
// longer lock it to the wrong device. Only a successful open_file binds.
async function deviceCheck(r: any, rawDeviceId: unknown): Promise<string> {
  const h = await deviceHash(rawDeviceId);
  if (!h) return "device_required";
  return r?.device_hash && r.device_hash !== h ? "device_locked" : "ok";
}

// A recipient may have signed in on more than one phone. Seal to the one used most recently (an old phone in a drawer
// must not win just because it registered later).
async function latestDevice(userId: string): Promise<{ public_key: string } | null> {
  const { data } = await admin.from("user_devices").select("public_key,last_seen,created_at").eq("user_id", userId).is("revoked_at", null);
  const t = (d: any) => Math.max(d.last_seen ? +new Date(d.last_seen) : 0, d.created_at ? +new Date(d.created_at) : 0);
  return [...(data ?? [])].sort((x: any, y: any) => t(y) - t(x))[0] ?? null;
}

// A share is addressed to an email, and the account is linked to it when the row is created or at sign-up. If that link
// is missing (the row was made before the account existed, or the account was recreated), attach it now. The caller's
// email is the verified one from `who()`, and the match is exact (never LIKE: "_" is a wildcard there).
async function claimByEmail(p: any, fileId?: string) {
  let q = admin.from("file_recipients").update({ recipient_id: p.id }).eq("email", p.email).is("recipient_id", null);
  if (fileId) q = q.eq("file_id", fileId);
  const { error } = await q;
  if (error) console.error("claimByEmail failed", error.message);
}
// The sealed browser key exists only when escrow is on, the file is browser-delivered and the sender stored one.
async function webKeyOf(f: any): Promise<string | null> {
  if (!ESCROW || f.delivery !== "web") return null;
  const { data } = await admin.from("file_web_keys").select("sealed").eq("file_id", f.id).maybeSingle(); // missing table (0005 not run) = no key
  return data?.sealed ?? null;
}

// Decides whether the caller may open a share, WITHOUT consuming a view. Unless it is a landing-page `peek`
// (which never hands out a file or locks a device), it also applies the one-device rule above.
// The owner is not device-locked.
async function access(p: any, shareId: string, via: { device?: unknown; peek?: boolean; preview?: boolean }) {
  const { data: f } = await admin.from("secure_files").select("*").eq("share_id", clean(shareId, 40)).maybeSingle();
  if (!f || f.upload_state !== "ready") return { state: "not_found", f: null, r: null, owner: false };
  const owner = f.owner_id === p.id;
  const find = () => admin.from("file_recipients").select("*").eq("file_id", f.id).eq("recipient_id", p.id).maybeSingle();
  let { data: r } = await find();
  if (!r && !owner) { await claimByEmail(p, f.id); ({ data: r } = await find()); }
  let state = "ok";
  if (!owner && (!r || r.email !== p.email)) state = "not_authorized"; // must be the exact listed, verified email
  else if (f.status !== "active" || r?.status === "revoked") state = "revoked";
  else if (f.expires_at && new Date(f.expires_at) <= new Date()) state = "expired";
  else if (!owner && r.status !== "active") state = "pending_key";
  else if (!owner && f.max_views != null && r.views_used >= f.max_views) state = "exhausted";
  else if (!owner && via.preview && !via.peek) state = await deviceCheck(r, via.device); // look, never lock
  else if (!owner && !via.peek) state = await deviceGate(f.id, p.id, via.device);
  return { state, f, r, owner };
}
// A second device signed in as a listed recipient: record it and tell the owner (at most once an hour per person).
async function deviceDenied(f: any, p: any) {
  await log(f.owner_id, f.id, p.id, "access_denied", "device_locked");
  if ((await allow(`devlock:${f.id}:${p.id}`, 1, 3600)) && (await wants(f.owner_id, "notify_opens")))
    await notify(f.owner_id, "denied", `${p.email} signed in on a different device and tried to open ${f.file_name}. Access was denied because the file is locked to the first device that opened it.`, f.id);
}
const senderOf = async (id: string) => (await admin.from("profiles").select("first_name,email").eq("id", id).single()).data;

const H: Record<string, (p: any, a: any) => Promise<unknown>> = {
  async config() {
    return { max_file_mb: Math.min(50, Number(await cfg("max_file_mb")) || 50), web_escrow: ESCROW, trace_ai: GEMINI_KEY.length >= 20 };
  },

  async lookup_recipient(p, a) {
    await limit(`lookup:${p.id}`, 40, 3600);
    const email = clean(a.email, 254).toLowerCase();
    if (!isEmail(email)) fail(400, "bad_email");
    const { data: prof } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
    if (!prof) return { registered: false, public_key: null };
    const d = await latestDevice(prof.id);
    return { registered: true, public_key: d?.public_key ?? null };
  },

  async create_share(p, a) {
    await limit(`share:${p.id}`, 40, 3600);
    const maxMb = Math.min(50, Number(await cfg("max_file_mb")) || 50);
    const mime = clean(a.mime_type, 100), size = Number(a.size_bytes);
    if (!MIMES.includes(mime)) fail(400, "unsupported_type");
    if (!Number.isFinite(size) || size <= 0 || size > maxMb * 1048576) fail(400, "bad_size");
    const audience = a.audience === "sender_only" ? "sender_only" : "listed";
    // "web" = the recipient signs in on the website and opens it from Received files. The sender's client hands over the file
    // key (web_key); the server keeps it sealed and releases it only to the listed, signed-in recipient. "app" = Android app only.
    const delivery = a.delivery === "web" ? "web" : "app";
    if (delivery === "web" && (!ESCROW || !WEB_KEY_RE.test(String(a.web_key ?? "")))) fail(400, "missing_web_key");
    if (delivery === "web" && (audience !== "listed" || mime === "application/pdf")) fail(400, "web_unsupported");
    const maxViews = a.max_views == null ? null : Math.max(1, Math.min(1000, Math.floor(Number(a.max_views)) || 1));
    const expires = a.expires_at ? new Date(a.expires_at) : null;
    if (expires && (isNaN(+expires) || +expires <= Date.now())) fail(400, "bad_expiry");
    const expiresAt = expires; // no link carries a key any more, so there is no forced expiry
    if (!a.owner_wrapped_key && delivery !== "web") fail(400, "missing_key");
    const emails = audience === "listed"
      ? [...new Set<string>((a.recipients ?? []).map((r: any) => clean(r.email, 254).toLowerCase()))].filter((e) => isEmail(e) && e !== p.email).slice(0, 20)
      : [];
    if (audience === "listed" && emails.length === 0) fail(400, "no_recipients");
    const { data: f, error } = await admin.from("secure_files").insert({
      owner_id: p.id, file_name: clean(a.file_name, 200) || "file", mime_type: mime, size_bytes: size, audience, delivery,
      max_views: maxViews, expires_at: expiresAt?.toISOString() ?? null, allow_download: false,
      block_capture: a.block_capture !== false, owner_wrapped_key: a.owner_wrapped_key ? clean(a.owner_wrapped_key, 2000) : null,
    }).select("id,share_id").single();
    if (error || !f) fail(500, "create_failed");
    const path = `${p.id}/${f!.id}.sxe`;
    await admin.from("secure_files").update({ storage_path: path }).eq("id", f!.id);
    // The sealed key is what lets the recipient open the file after signing in, so a share without it is useless:
    // if it cannot be stored, undo the whole share and say why (never leave a file nobody can open).
    if (delivery === "web") {
      let why = "";
      try {
        const { error: ke } = await admin.from("file_web_keys").insert({ file_id: f!.id, sealed: await sealWebKey(WEB_SECRET, f!.id, String(a.web_key)) });
        if (ke) { why = ke.message; console.error("web key not stored (is migration 0005 applied?)", ke.message); }
      } catch (e) { why = (e as Error).message; console.error("web key seal failed", e); }
      if (why) { await admin.from("secure_files").delete().eq("id", f!.id); fail(500, "key_store_failed", clean(why, 200)); }
    }
    for (const e of emails) {
      const wk = clean((a.recipients ?? []).find((r: any) => clean(r.email, 254).toLowerCase() === e)?.wrapped_key, 2000) || null;
      const { data: prof } = await admin.from("profiles").select("id").eq("email", e).maybeSingle();
      const live = delivery === "web" || !!(prof && wk);
      await admin.from("file_recipients").insert({
        file_id: f!.id, email: e, recipient_id: prof?.id ?? null,
        wrapped_key: delivery === "web" ? null : prof && wk ? wk : null,
        status: live ? "active" : "pending_key",
      });
    }
    const { data: up, error: ue } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
    if (ue || !up) { await admin.from("secure_files").delete().eq("id", f!.id); fail(500, "upload_url_failed"); }
    return { file_id: f!.id, share_id: f!.share_id, upload_url: up!.signedUrl, upload_token: up!.token, upload_path: up!.path };
  },

  async finalize_share(p, a) {
    const f: any = await ownFile(p.id, clean(a.file_id, 40));
    const { data: objs } = await admin.storage.from(BUCKET).list(p.id, { search: `${f.id}.sxe` });
    if (!objs?.length) fail(409, "upload_missing");
    await admin.from("secure_files").update({ upload_state: "ready", ciphertext_sha256: clean(a.sha256, 64) }).eq("id", f.id);
    await log(p.id, f.id, p.id, "file_protected", "ok");
    const { data: rs } = await admin.from("file_recipients").select("email,recipient_id,status").eq("file_id", f.id);
    await log(p.id, f.id, p.id, "file_shared", "ok", { recipients: rs?.length ?? 0 });
    for (const r of rs ?? []) if (r.recipient_id && r.status === "active") await notify(r.recipient_id, "received", `${p.first_name ?? "Someone"} shared a protected file with you.`, f.id);
    return { ok: true };
  },

  async list_received(p) {
    await claimByEmail(p); // anything addressed to this verified email that is not linked to the account yet
    // Two plain queries instead of one embedded select: a database error must show up as an error, never as "no files yet".
    // `detail` carries the database's own message so the page can show what is wrong (it is only sent on this failure).
    const { data: rs, error } = await admin.from("file_recipients").select("file_id,status,views_used").eq("recipient_id", p.id);
    if (error) { console.error("list_received failed", error.message); fail(500, "list_failed", clean(error.message, 200)); }
    const ids = (rs ?? []).map((r: any) => r.file_id);
    const CORE = "id,share_id,file_name,mime_type,size_bytes,status,expires_at,max_views,owner_id,upload_state";
    let files: any[] | null = [];
    if (ids.length) {
      let r = await admin.from("secure_files").select(`${CORE},delivery,created_at`).in("id", ids);
      // A database that has not had every migration yet (or whose API schema cache is stale) must still list files.
      if (r.error) { console.error("list_received full select failed, retrying with core columns:", r.error.message); r = await admin.from("secure_files").select(CORE).in("id", ids); }
      if (r.error) { console.error("list_received files failed", r.error.message); fail(500, "list_failed", clean(r.error.message, 200)); }
      files = r.data;
    }
    const byId = new Map((files ?? []).map((f: any) => [f.id, f]));
    const mine = (rs ?? []).filter((r: any) => byId.has(r.file_id) && byId.get(r.file_id).status !== "deleted");
    const ready = mine.filter((r: any) => byId.get(r.file_id).upload_state === "ready");
    // Shares addressed to this account whose upload never finished (the sender lost connection, closed the app...). Recent ones only.
    const since = Date.now() - 14 * 864e5;
    const hidden = mine.filter((r: any) => byId.get(r.file_id).upload_state !== "ready" && +new Date(byId.get(r.file_id).created_at) > since).length;
    const owners = [...new Set(ready.map((r: any) => byId.get(r.file_id).owner_id))];
    const { data: profs } = owners.length ? await admin.from("profiles").select("id,first_name").in("id", owners) : { data: [] };
    const webIds = ESCROW ? ready.filter((r: any) => byId.get(r.file_id).delivery === "web").map((r: any) => r.file_id) : [];
    const { data: wk } = webIds.length ? await admin.from("file_web_keys").select("file_id").in("file_id", webIds) : { data: [] }; // a browser file without a sealed key (sent before sign-in delivery) is reported web_ready: false
    const sealed = new Set((wk ?? []).map((k: any) => k.file_id));
    const items = ready.map((r: any) => {
      const f = byId.get(r.file_id);
      const { created_at: _c, ...pub } = f;
      return { ...pub, my_status: r.status, views_used: r.views_used, web_ready: sealed.has(f.id), sender_first_name: (profs ?? []).find((o: any) => o.id === f.owner_id)?.first_name };
    });
    return { items, hidden };
  },

  async share_info(p, a) {
    await limit(`info:${p.id}`, 60, 60);
    // `peek` is for the app-link landing page, which only shows "a file was shared with you". It never locks a device.
    const peek = a.peek === true;
    // `preview` shows the file card (name, allowance...) and reports a device lock, but never CLAIMS the share for this device.
    const x = await access(p, a.share_id, { device: a.device_id, peek, preview: a.preview === true });
    if (x.state === "not_found") return { state: "not_found" };
    const f: any = x.f;
    if (x.state === "not_authorized") {
      await log(f.owner_id, f.id, p.id, "access_denied", "not_authorized");
      if ((await allow(`denied:${f.id}:${p.id}`, 1, 3600)) && (await wants(f.owner_id, "notify_opens")))
        await notify(f.owner_id, "denied", `${p.email} signed in and tried to open ${f.file_name}, but is not on your list. Access was denied.`, f.id);
      return { state: "not_authorized" };
    }
    if (x.state === "device_locked") { await deviceDenied(f, p); return { state: "device_locked" }; } // no file details for another device
    if (x.state === "device_required") return { state: "device_required" };
    const s = await senderOf(f.owner_id);
    if (x.state === "ok") await log(f.owner_id, f.id, p.id, "recipient_authenticated", "ok");
    else await log(f.owner_id, f.id, p.id, "access_denied", x.state);
    // `web_ready`: a sealed key is stored, so the browser can open this after sign-in. False only for files sent before sign-in delivery.
    const web_ready = !!(await webKeyOf(f));
    if (peek) return { state: x.state, sender_first_name: s?.first_name, delivery: f.delivery, web_ready }; // no file details on a peek
    return {
      state: x.state, sender_first_name: s?.first_name, sender_email: s?.email, file_name: f.file_name, mime_type: f.mime_type,
      size_bytes: f.size_bytes, max_views: f.max_views, views_used: x.r?.views_used ?? 0, expires_at: f.expires_at,
      block_capture: f.block_capture, is_owner: x.owner, delivery: f.delivery, web_ready,
      // The file key sealed for this person's phone. Useless to anyone without that phone's private key, so it is safe to show;
      // the app tries to unseal it BEFORE opening, so a key that is not on the phone never costs a view.
      key_probe: x.state === "ok" && f.delivery !== "web" ? (x.owner ? f.owner_wrapped_key : x.r?.wrapped_key) ?? null : null,
    };
  },

  async open_file(p, a) {
    await limit(`open:${p.id}`, 20, 60);
    const x = await access(p, a.share_id, { device: a.device_id }); // never a peek: opening always enforces the device lock
    if (x.state === "not_found") return { state: "not_found" };
    const f: any = x.f;
    if (x.state !== "ok") {
      if (x.state === "device_locked") await deviceDenied(f, p); else await log(f.owner_id, f.id, p.id, "access_denied", x.state);
      return { state: x.state };
    }
    // Browser files: the key comes from the sealed copy (older pages may still send a key from a link, flagged with have_key).
    // Check this BEFORE a view is used, so a file that cannot be decrypted never costs the recipient a view.
    let webKey: string | null = null;
    if (f.delivery === "web") {
      const sealed = await webKeyOf(f);
      if (sealed) webKey = await unsealWebKey(WEB_SECRET, f.id, sealed);
      if (!webKey && a.have_key === false) return { state: "key_unavailable" }; // older pages omit have_key and keep working
    }
    let wrapped: string | null = f.owner_wrapped_key;
    if (!x.owner) {
      // Atomic, row-locked allowance check + increment (see consume_view in 0001).
      const { data: res } = await admin.rpc("consume_view", { p_file: f.id, p_viewer: p.id });
      if (res !== "ok") return { state: res };
      wrapped = x.r.wrapped_key;
    } else await log(f.owner_id, f.id, p.id, "open_attempt", "ok", { owner: true });
    if (!wrapped && f.delivery !== "web") fail(409, "key_unavailable");
    let trace = "";
    for (let i = 0; i < 4; i++) {
      trace = traceCode();
      const { error } = await admin.from("file_views").insert({ file_id: f.id, viewer_id: p.id, trace_code: trace });
      if (!error) break;
      if (i === 3) fail(500, "trace_failed");
    }
    const { data: dl, error: de } = await admin.storage.from(BUCKET).createSignedUrl(f.storage_path, 90);
    if (de || !dl) fail(500, "download_failed");
    // Invisible mark for pictures: the seed for THIS viewing. Missing is not fatal (the visible watermark still applies).
    let wm: string | null = null;
    if (String(f.mime_type).startsWith("image/")) { try { wm = await wmSeed(WM_SECRET, trace); } catch (e) { console.error("wm_seed failed", (e as Error).message); } }
    if (!x.owner) {
      if (await wants(f.owner_id, "notify_opens")) await notify(f.owner_id, "opened", `${p.email} opened ${f.file_name}.`, f.id);
      if (f.max_views != null && x.r.views_used + 1 >= f.max_views) {
        await log(f.owner_id, f.id, p.id, "allowance_exhausted", "ok");
        await notify(f.owner_id, "exhausted", `${p.email} used the last allowed view of ${f.file_name}.`, f.id);
      }
    }
    return {
      state: "ok", trace_code: trace, wm_seed: wm, wrapped_key: wrapped, web_key: webKey, download_url: dl!.signedUrl, file_name: f.file_name, mime_type: f.mime_type,
      size_bytes: f.size_bytes, block_capture: f.block_capture, delivery: f.delivery, viewer_email: p.email, share_id: f.share_id, expires_at: f.expires_at,
    };
  },

  // Owner only: the viewings of one picture, each with the seed of its invisible mark, so the owner's browser can look for
  // them in a leaked copy (the matching runs in the browser: it needs the picture's pixels and about a second of CPU).
  async trace_candidates(p, a) {
    await limit(`trace:${p.id}`, 30, 3600);
    const f: any = await ownFile(p.id, clean(a.file_id, 40));
    if (!String(f.mime_type).startsWith("image/")) return { image: false, items: [] };
    const { data: vs, error } = await admin.from("file_views").select("trace_code,viewer_id,started_at").eq("file_id", f.id).order("started_at", { ascending: false }).limit(300);
    if (error) fail(500, "trace_failed", clean(error.message, 200));
    const ids = [...new Set((vs ?? []).map((v: any) => v.viewer_id).filter(Boolean))];
    const mail = new Map<string, string>();
    if (ids.length) for (const r of (await admin.from("profiles").select("id,email").in("id", ids)).data ?? []) mail.set(r.id, r.email);
    const items: { id: string; seed: string; email: string; at: string }[] = [];
    for (const v of vs ?? []) {
      try { items.push({ id: v.trace_code, seed: await wmSeed(WM_SECRET, v.trace_code), email: mail.get(v.viewer_id) ?? "(deleted account)", at: v.started_at }); } catch { /* unusable code: skip */ }
    }
    await log(p.id, f.id, p.id, "trace_run", "ok", { viewings: items.length });
    return { image: true, file_name: f.file_name, items };
  },

  // Owner only: who is behind a trace code read off a leaked screenshot or photo (the visible watermark prints it next to the
  // viewer's email). Works for every file type. A code that belongs to someone else's file looks exactly like an unknown code.
  async trace_lookup(p, a) {
    await limit(`tracecode:${p.id}`, 60, 3600);
    const code = String(a.code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-Z2-9]{8}$/.test(code)) return { found: false };
    const { data: v } = await admin.from("file_views").select("trace_code,file_id,viewer_id,started_at,ended_at").eq("trace_code", code).maybeSingle();
    if (!v) return { found: false };
    const { data: f } = await admin.from("secure_files").select("id,file_name,mime_type,owner_id").eq("id", v.file_id).maybeSingle();
    if (!f || f.owner_id !== p.id) return { found: false };
    const { data: who } = await admin.from("profiles").select("email").eq("id", v.viewer_id).maybeSingle();
    await log(p.id, f.id, p.id, "trace_run", "ok", { lookup: true });
    return { found: true, trace_code: code, email: who?.email ?? "(deleted account)", file_name: f.file_name, mime_type: f.mime_type, started_at: v.started_at, ended_at: v.ended_at ?? null, is_you: v.viewer_id === p.id };
  },

  // Owner only, optional: the browser sends a downscaled copy of a leaked screenshot, Gemini transcribes the visible watermark,
  // and only readings that match a code on the caller's OWN files (exactly, or one wrong character away) are returned.
  // The picture is never stored here. Whatever the model says is untrusted: it can only ever select among the owner's own viewings.
  async trace_read(p, a) {
    if (GEMINI_KEY.length < 20) fail(503, "ai_off");
    await limit(`traceai:${p.id}`, 15, 3600);
    const mime = checkImage(a.image);
    if (!mime) fail(400, "bad_image");
    let reads;
    try { reads = readingsFromText((await geminiRead({ mime, b64: a.image }, GEMINI_KEY, GEMINI_MODELS)).text); }
    catch (e) {
      if (e instanceof AiError) fail(e.code === "ai_busy" ? 503 : 502, e.code, e.detail);
      throw e;
    }
    const { data: mine } = await admin.from("secure_files").select("id,file_name,mime_type").eq("owner_id", p.id);
    const files = new Map<string, any>((mine ?? []).map((f: any) => [f.id, f]));
    const ids = [...files.keys()];
    const views: any[] = [];
    for (let i = 0; i < ids.length && views.length < 20000; i += 100) {
      const { data } = await admin.from("file_views").select("trace_code,file_id,viewer_id,started_at,ended_at").in("file_id", ids.slice(i, i + 100)).limit(5000);
      views.push(...(data ?? []));
    }
    const hits = matchReadings(reads, views);
    const viewerIds = [...new Set(hits.map((h) => h.row.viewer_id).filter(Boolean))];
    const mail = new Map<string, string>();
    if (viewerIds.length) for (const r of (await admin.from("profiles").select("id,email").in("id", viewerIds)).data ?? []) mail.set(r.id, r.email);
    await log(p.id, hits[0]?.row.file_id ?? null, p.id, "trace_run", "ok", { ai: true, readings: reads.length, matches: hits.length });
    return {
      read: reads.slice(0, 6),
      matches: hits.map((h) => {
        const who = mail.get(h.row.viewer_id) ?? "(deleted account)";
        const f = files.get(h.row.file_id);
        return {
          how: h.how, trace_code: h.row.trace_code, email: who, file_name: f?.file_name ?? "", mime_type: f?.mime_type ?? "", started_at: h.row.started_at, ended_at: h.row.ended_at ?? null,
          is_you: h.row.viewer_id === p.id, email_on_picture: h.read.email || null, email_agrees: h.read.email ? h.read.email === String(who).toLowerCase() : null,
        };
      }),
    };
  },

  async end_view(p, a) {
    await admin.from("file_views").update({ ended_at: new Date().toISOString() }).eq("trace_code", clean(a.trace_code, 16)).eq("viewer_id", p.id).is("ended_at", null);
    return { ok: true };
  },

  async list_pending(p) {
    const { data: files } = await admin.from("secure_files").select("id,owner_wrapped_key").eq("owner_id", p.id).eq("status", "active").eq("upload_state", "ready");
    if (!files?.length) return { items: [] };
    const { data: rs } = await admin.from("file_recipients").select("file_id,recipient_id,email").in("file_id", files.map((f: any) => f.id)).eq("status", "pending_key").not("recipient_id", "is", null);
    const items: unknown[] = [];
    for (const r of rs ?? []) {
      const d = await latestDevice(r.recipient_id);
      if (d) items.push({ file_id: r.file_id, recipient_id: r.recipient_id, email: r.email, owner_wrapped_key: files.find((f: any) => f.id === r.file_id)!.owner_wrapped_key, public_key: d.public_key });
    }
    return { items };
  },

  async complete_key(p, a) {
    const f: any = await ownFile(p.id, clean(a.file_id, 40));
    if (f.status !== "active") fail(409, "not_active");
    const { data } = await admin.from("file_recipients").update({ wrapped_key: clean(a.wrapped_key, 2000), status: "active" })
      .eq("file_id", f.id).eq("recipient_id", clean(a.recipient_id, 40)).eq("status", "pending_key").select("recipient_id");
    for (const r of data ?? []) await notify(r.recipient_id, "received", `${p.first_name ?? "Someone"} shared a protected file with you.`, f.id);
    return { ok: true };
  },

  async revoke(p, a) {
    const f: any = await ownFile(p.id, clean(a.file_id, 40));
    const rid = a.recipient_id ? clean(a.recipient_id, 40) : null;
    const { data, error } = await admin.rpc("revoke_share", { p_file: f.id, p_owner: p.id, p_recipient: rid, p_reason: clean(a.reason, 200) || null });
    if (error) fail(403, "not_owner");
    if (!rid) await admin.from("file_web_keys").delete().eq("file_id", f.id); // taking back the whole share also drops any sealed browser key
    const { data: rs } = await admin.from("file_recipients").select("recipient_id").eq("file_id", f.id);
    for (const r of rs ?? []) if (r.recipient_id && (!rid || rid === r.recipient_id)) await notify(r.recipient_id, "revoked", `Access to ${f.file_name} has been revoked by its owner.`, f.id);
    return { revoked: data };
  },

  async update_share(p, a) {
    const f: any = await ownFile(p.id, clean(a.file_id, 40));
    if (f.status !== "active") fail(409, "not_active");
    const patch: Record<string, unknown> = {};
    if ("expires_at" in a) {
      const d = a.expires_at ? new Date(a.expires_at) : null;
      if (d && (isNaN(+d) || +d <= Date.now())) fail(400, "bad_expiry");
      patch.expires_at = d?.toISOString() ?? null;
    }
    if ("max_views" in a) patch.max_views = a.max_views == null ? null : Math.max(1, Math.min(1000, Math.floor(Number(a.max_views)) || 1));
    if ("block_capture" in a) patch.block_capture = !!a.block_capture;
    if (!Object.keys(patch).length) fail(400, "nothing_to_update");
    await admin.from("secure_files").update(patch).eq("id", f.id);
    await log(p.id, f.id, p.id, "permissions_updated", "ok", patch);
    return { ok: true };
  },

  async delete_share(p, a) {
    const f: any = await ownFile(p.id, clean(a.file_id, 40));
    if (f.storage_path) await admin.storage.from(BUCKET).remove([f.storage_path]);
    await admin.from("secure_files").delete().eq("id", f.id);
    await log(p.id, null, p.id, "share_deleted", "ok");
    return { ok: true };
  },

  async report_capture(p, a) {
    const { data: v }: any = await admin.from("file_views").select("file_id,secure_files(owner_id,file_name)").eq("trace_code", clean(a.trace_code, 16)).eq("viewer_id", p.id).maybeSingle();
    if (!v) fail(404, "not_found");
    const f = v.secure_files;
    await log(f.owner_id, v.file_id, p.id, "screenshot_detected", "detected", { trace: a.trace_code });
    if (await wants(f.owner_id, "notify_capture")) await notify(f.owner_id, "capture", `${p.email} may have captured the screen while viewing ${f.file_name}. You can take back access.`, v.file_id);
    return { ok: true };
  },

  async report_abuse(p, a) {
    await limit(`abuse:${p.id}`, 10, 3600);
    const { data: f } = await admin.from("secure_files").select("id,owner_id").eq("share_id", clean(a.share_id, 40)).maybeSingle();
    await admin.from("abuse_reports").insert({ reporter_id: p.id, file_id: f?.id ?? null, reason: clean(a.reason, 500) || "unspecified" });
    if (f) await log(f.owner_id, f.id, p.id, "abuse_reported", "ok");
    return { ok: true };
  },

  async delete_account(p) {
    const { data: files } = await admin.from("secure_files").select("storage_path").eq("owner_id", p.id);
    const paths = (files ?? []).map((f: any) => f.storage_path).filter(Boolean);
    for (let i = 0; i < paths.length; i += 100) await admin.storage.from(BUCKET).remove(paths.slice(i, i + 100));
    const { data: av } = await admin.storage.from("avatars").list(p.id);
    if (av?.length) await admin.storage.from("avatars").remove(av.map((o: any) => `${p.id}/${o.name}`));
    await log(null, null, null, "account_deleted", "ok");
    const { error } = await admin.auth.admin.deleteUser(p.id);
    if (error) fail(500, "delete_failed");
    return { ok: true };
  },

  // ---- Administration (is_admin only; enforced in the router) ----
  async admin_stats() {
    const { data } = await admin.rpc("admin_stats");
    const db = !(await admin.from("app_config").select("key").limit(1)).error;
    const st = !(await admin.storage.from(BUCKET).list("", { limit: 1 })).error;
    return { ...data, health: { database: db, storage: st } };
  },
  async admin_users(_p, a) {
    const q = clean(a.q, 100);
    let s = admin.from("profiles").select("id,email,first_name,last_name,suspended,is_admin,created_at").order("created_at", { ascending: false }).range(0, 49);
    if (q) s = s.ilike("email", `%${q.replace(/[%_]/g, "")}%`);
    return { items: (await s).data ?? [] };
  },
  async admin_suspend(p, a) {
    const id = clean(a.user_id, 40);
    if (id === p.id) fail(400, "cannot_suspend_self");
    const on = !!a.suspended;
    await admin.from("profiles").update({ suspended: on }).eq("id", id);
    await admin.auth.admin.updateUserById(id, { ban_duration: on ? "876000h" : "none" });
    await log(null, null, p.id, "admin_action", on ? "suspend" : "unsuspend", { user: id });
    return { ok: true };
  },
  async admin_reports() {
    return { items: (await admin.from("abuse_reports").select("*").order("created_at", { ascending: false }).limit(50)).data ?? [] };
  },
  async admin_resolve_report(p, a) {
    await admin.from("abuse_reports").update({ status: "resolved" }).eq("id", clean(a.id, 40));
    await log(null, null, p.id, "admin_action", "resolve_report");
    return { ok: true };
  },
  async admin_events() {
    const { data } = await admin.from("access_logs").select("id,event,result,created_at,file_id,actor_id").or("result.neq.ok,event.eq.screenshot_detected").order("created_at", { ascending: false }).limit(100);
    return { items: data ?? [] };
  },
  async admin_config_get() {
    return { items: (await admin.from("app_config").select("*")).data ?? [] };
  },
  async admin_config_set(p, a) {
    const key = clean(a.key, 60);
    if (key !== "max_file_mb") fail(400, "unknown_key");
    const v = Math.max(1, Math.min(50, Number(a.value) || 50));
    await admin.from("app_config").upsert({ key, value: v });
    await log(null, null, p.id, "admin_action", "config_set", { key, v });
    return { ok: true };
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const p = await who(req);
    const a = await req.json().catch(() => ({}));
    const h = H[String(a.action)];
    if (!h) fail(404, "unknown_action");
    if (String(a.action).startsWith("admin_") && !p.is_admin) fail(403, "forbidden");
    return json(await h(p, a));
  } catch (e) {
    if (e instanceof HttpError) return json(e.detail ? { error: e.code, detail: e.detail } : { error: e.code }, e.status);
    console.error(e);
    return json({ error: "server_error" }, 500);
  }
});
