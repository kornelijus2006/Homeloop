// supabase/functions/tick/index.ts
import { createClient } from "npm:@supabase/supabase-js@2";

// src/lib/escalation.ts
var ASK_BEFORE_MIN = 60;
var ANSWER_TIMEOUT_MIN = 10;
var MIN = 6e4;
function distanceKm(aLat, aLng, bLat, bLng) {
  const R = 6371;
  const toRad = (d) => d * Math.PI / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function rankParents(parents, pickup) {
  return parents.filter((m) => m.role === "parent" && m.id !== pickup.child_id).map((member) => ({
    member,
    km: member.lat != null && member.lng != null && pickup.place_lat != null && pickup.place_lng != null ? distanceKm(member.lat, member.lng, pickup.place_lat, pickup.place_lng) : null
  })).sort((a, b) => {
    if (a.km == null && b.km == null) return a.member.name.localeCompare(b.member.name);
    if (a.km == null) return 1;
    if (b.km == null) return -1;
    return a.km - b.km || a.member.name.localeCompare(b.member.name);
  });
}
function hasPlace(p) {
  return p.place_lat != null && p.place_lng != null;
}
function nextStep(pickup, members, now) {
  if (pickup.status === "claimed" || pickup.status === "done" || pickup.status === "nobody") {
    return { type: "none" };
  }
  const due = Date.parse(pickup.pickup_at);
  let declined = pickup.declined;
  let skipped = null;
  if (!hasPlace(pickup)) {
    if (now >= due) return { type: "nobody", skipped: null };
    if (pickup.status === "asking") return { type: "none" };
    if (now < due - ASK_BEFORE_MIN * MIN) return { type: "none" };
    const anyone = rankParents(members, pickup).some((r) => !declined.includes(r.member.id));
    return anyone ? { type: "askAll" } : { type: "nobody", skipped: null };
  }
  if (pickup.status === "asking") {
    const askedAt = pickup.asked_at ? Date.parse(pickup.asked_at) : now;
    const timedOut = now - askedAt >= ANSWER_TIMEOUT_MIN * MIN;
    if (!timedOut && now < due) return { type: "none" };
    if (pickup.asked_member) {
      skipped = pickup.asked_member;
      declined = [...declined, pickup.asked_member];
    }
  } else if (now < due - ASK_BEFORE_MIN * MIN) {
    return { type: "none" };
  }
  if (now >= due) return { type: "nobody", skipped };
  const next = rankParents(members, pickup).find((r) => !declined.includes(r.member.id));
  if (!next) return { type: "nobody", skipped };
  return { type: "ask", memberId: next.member.id, skipped };
}
function applyStep(pickup, step, nowIso) {
  if (step.type === "none") return null;
  if (step.type === "askAll") return { status: "asking", asked_member: null, asked_at: nowIso };
  const declined = step.skipped && !pickup.declined.includes(step.skipped) ? [...pickup.declined, step.skipped] : pickup.declined;
  if (step.type === "nobody") {
    return { status: "nobody", asked_member: null, asked_at: null, declined };
  }
  return { status: "asking", asked_member: step.memberId, asked_at: nowIso, declined };
}
function needsReminder(p, memberId, now) {
  if (p.status !== "claimed" || p.claimed_by !== memberId) return false;
  const due = Date.parse(p.pickup_at);
  const window = due - ASK_BEFORE_MIN * MIN;
  if (now < window || now >= due) return false;
  return !p.claimed_at || Date.parse(p.claimed_at) < window;
}

// src/lib/names.ts
function accusative(name) {
  const rules = [
    [/ias$/, "i\u0105"],
    [/as$/, "\u0105"],
    [/is$/, "\u012F"],
    [/ys$/, "\u012F"],
    [/us$/, "\u0173"],
    [/ė$/, "\u0119"],
    [/a$/, "\u0105"]
  ];
  for (const [re, end] of rules) if (re.test(name)) return name.replace(re, end);
  return name;
}
function genitive(name) {
  const rules = [
    [/tis$/, "\u010Dio"],
    [/dis$/, "d\u017Eio"],
    [/ias$/, "io"],
    [/as$/, "o"],
    [/is$/, "io"],
    [/ys$/, "io"],
    [/us$/, "aus"],
    [/ė$/, "\u0117s"],
    [/a$/, "os"]
  ];
  for (const [re, end] of rules) if (re.test(name)) return name.replace(re, end);
  return name;
}

// src/lib/webpush.ts
var enc = new TextEncoder();
var text = (s) => enc.encode(s);
function b64u(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64u(s) {
  const pad = s.length % 4 ? "=".repeat(4 - s.length % 4) : "";
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}
async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}
async function generateVapidKeys() {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { publicKey: b64u(raw), privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey) };
}
async function encryptPayload(payload, p256dh, auth) {
  const uaPublic = fromB64u(p256dh);
  const authSecret = fromB64u(auth);
  const local = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", local.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, concat(text("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, text("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, text("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(text(payload), new Uint8Array([2]))));
  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, body);
}
async function vapidAuthorization(endpoint, keys, contact, now = Date.now()) {
  const head = b64u(text(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(
    text(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1e3) + 12 * 3600, sub: contact }))
  );
  const key = await crypto.subtle.importKey("jwk", keys.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, text(`${head}.${claims}`)));
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${keys.publicKey}`;
}
async function sendPush(target, message, keys, contact) {
  const body = await encryptPayload(JSON.stringify(message), target.p256dh, target.auth);
  const res = await fetch(target.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidAuthorization(target.endpoint, keys, contact),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "3600",
      Urgency: "high"
    },
    body
  });
  return res.status;
}

// supabase/functions/tick/index.ts
var CONTACT = "mailto:kornelijus.bag@gmail.com";
var TIME_ZONE = "Europe/Vilnius";
var MIN2 = 6e4;
function serverKey() {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
  return keys.default ?? Object.values(keys)[0];
}
var sb = createClient(Deno.env.get("SUPABASE_URL"), serverKey(), {
  auth: { persistSession: false }
});
var at = (iso) => new Date(iso).toLocaleTimeString("lt-LT", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
var both = (lt, en) => "i18n:" + JSON.stringify({ lt, en });
async function vapidKeys() {
  const read = async () => (await sb.from("push_keys").select("public_key, private_jwk").eq("id", "vapid").maybeSingle()).data;
  let row = await read();
  if (!row) {
    const k = await generateVapidKeys();
    const { error } = await sb.from("push_keys").upsert({ id: "vapid", public_key: k.publicKey, private_jwk: k.privateJwk }, { onConflict: "id", ignoreDuplicates: true });
    if (error) throw new Error("push_keys: " + error.message);
    row = await read();
  }
  if (!row) throw new Error("push_keys: could not read the key back");
  return { publicKey: row.public_key, privateJwk: row.private_jwk };
}
async function notify(keys, memberIds, title, body, tag) {
  if (!memberIds.length) return 0;
  const { data: subs } = await sb.from("push_subscriptions").select("endpoint, p256dh, auth, lang").in("member_id", memberIds);
  let sent = 0;
  for (const s of subs ?? []) {
    const en = s.lang === "en";
    const status = await sendPush(s, { title: en ? title.en : title.lt, body: en ? body.en : body.lt, tag }, keys, CONTACT).catch(() => 0);
    if (status === 404 || status === 410) await sb.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
    else if (status >= 200 && status < 300) sent++;
  }
  return sent;
}
var log = (familyId, kind, text2) => sb.from("activity").insert({ family_id: familyId, kind, text: text2 });
async function handle(p, members, now, keys) {
  const name = (id) => members.find((m) => m.id === id)?.name ?? "?";
  const child = name(p.child_id);
  const when = at(p.pickup_at);
  if (p.status === "claimed") {
    if (!p.claimed_by || !needsReminder(p, p.claimed_by, now) || p.reminded_at) return 0;
    const { data: data2 } = await sb.from("pickups").update({ reminded_at: new Date(now).toISOString() }).eq("id", p.id).is("reminded_at", null).select("id");
    if (!data2?.length) return 0;
    return notify(
      keys,
      [p.claimed_by],
      { lt: `Po valandos: ${accusative(child)} ${when}`, en: `In an hour: ${child} at ${when}` },
      { lt: `Tu sutikai paimti. ${p.place_name}.`, en: `You agreed to pick up. ${p.place_name}.` },
      "remind-" + p.id
    );
  }
  const step = nextStep(p, members, now);
  const patch = applyStep(p, step, new Date(now).toISOString());
  if (step.type === "none" || !patch) return 0;
  const { data } = await sb.from("pickups").update({ ...patch, version: p.version + 1 }).eq("id", p.id).eq("version", p.version).select("id");
  if (!data?.length) return 0;
  const adults = rankParents(members, p);
  if (step.type !== "askAll" && step.skipped) {
    await log(p.family_id, "ask", both(`${name(step.skipped)} neatsak\u0117 per 10 min.`, `${name(step.skipped)} didn't answer within 10 min.`));
  }
  const question = {
    lt: `Ar gali paimti ${accusative(child)} ${when}?`,
    en: `Can you pick up ${child} at ${when}?`
  };
  if (step.type === "askAll") {
    await log(
      p.family_id,
      "ask",
      both(
        `Niekas neprisi\u0117m\u0117 ${genitive(child)} ${when} (${p.place_name}). Klausiame vis\u0173 suaugusi\u0173j\u0173.`,
        `Nobody has taken ${child}'s pickup at ${when} (${p.place_name}). Asking all adults.`
      )
    );
    const ids = adults.filter((r) => !p.declined.includes(r.member.id)).map((r) => r.member.id);
    return notify(keys, ids, question, { lt: `${p.place_name}. Kas pirmas atsakys, tas paims.`, en: `${p.place_name}. Whoever answers first picks up.` }, "ask-" + p.id);
  }
  if (step.type === "ask") {
    const r = adults.find((x) => x.member.id === step.memberId);
    const dist = r?.km != null ? ` (${r.km < 10 ? r.km.toFixed(1) : Math.round(r.km)} km)` : "";
    await log(
      p.family_id,
      "ask",
      both(
        `Niekas neprisi\u0117m\u0117 ${genitive(child)} ${when}. Klausiame ${genitive(name(step.memberId))}${dist.replace(".", ",")}.`,
        `Nobody has taken ${child}'s pickup at ${when}. Asking ${name(step.memberId)}${dist}.`
      )
    );
    return notify(
      keys,
      [step.memberId],
      question,
      { lt: `${p.place_name}. Esi ar\u010Diausiai${dist}. Atsakyk per 10 min.`, en: `${p.place_name}. You're nearest${dist}. Answer within 10 min.` },
      "ask-" + p.id
    );
  }
  await log(p.family_id, "alert", both(`Niekas nepaims ${genitive(child)} ${when}!`, `Nobody will pick up ${child} at ${when}!`));
  return notify(
    keys,
    adults.map((r) => r.member.id),
    { lt: `Niekas nepaims ${genitive(child)} ${when}!`, en: `Nobody will pick up ${child} at ${when}!` },
    { lt: `${p.place_name}. Susiskambinkite arba paimkite patys.`, en: `${p.place_name}. Call each other or pick up yourself.` },
    "alarm-" + p.id
  );
}
var CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  try {
    return Response.json(await tick(), { headers: CORS });
  } catch (e) {
    console.error(e);
    return Response.json({ error: String(e) }, { status: 500, headers: CORS });
  }
});
async function tick() {
  const now = Date.now();
  const keys = await vapidKeys();
  const { data: pickups, error } = await sb.from("pickups").select("*").in("status", ["open", "asking", "claimed"]).gte("pickup_at", new Date(now - 2 * 60 * MIN2).toISOString()).lte("pickup_at", new Date(now + 61 * MIN2).toISOString());
  if (error) throw new Error("pickups: " + error.message);
  const familyIds = [...new Set((pickups ?? []).map((p) => p.family_id))];
  const { data: members } = familyIds.length ? await sb.from("members").select("*").in("family_id", familyIds) : { data: [] };
  let sent = 0;
  for (const p of pickups ?? []) {
    sent += await handle(p, (members ?? []).filter((m) => m.family_id === p.family_id), now, keys).catch((e) => {
      console.error("pickup", p.id, e);
      return 0;
    });
  }
  return { checked: pickups?.length ?? 0, sent, key: keys.publicKey.slice(0, 8) };
}
