// =====================================================================
// MINIMARKET CIBAO SUR — Función segura (Supabase Edge Function)
//
// Todo lo que NO puede vivir en el navegador está aquí:
//   · Inicio de sesión con límite de 4 intentos por día (bloqueo hasta que el admin desbloquee)
//   · Sesiones con token (solo se guarda su hash)
//   · Avisos por Telegram (usuario no registrado, bloqueos, amenazas detectadas en la base)
//   · Desbloqueo desde la app (Configuración) o con un botón en Telegram
//   · El token del bot de Telegram vive solo en el servidor
//
// Despliegue: panel de Supabase (Edge Functions → Via Editor, con «Verify JWT» apagado) o
//             supabase functions deploy secure --no-verify-jwt
// El nombre con que quede desplegada (p. ej. «super-service») debe coincidir con SECURE_FN_URL
// en database/supabase-config.js y con functions_url en security_setup.sql.
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SB_URL, SB_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const MAX_INTENTOS = 4;      // intentos fallidos por usuario y por día
const MAX_IP = 20;           // intentos fallidos por red/IP y por día (bloqueo de 1 hora)
const PAUSA_ADMIN_MIN = 15;  // el administrador NUNCA se bloquea para siempre: pausa corta que se levanta sola
const SESION_HORAS = 12;
// El monitor del cliente (rol «pantalla») queda encendido todo el tiempo: su sesión dura un año
// y se renueva cada vez que la pantalla se abre. Solo termina al cerrar sesión desde la pantalla.
const SESION_PANTALLA_HORAS = 24 * 365;
const TZ = "America/Santo_Domingo";
const PBKDF2_ITER = 100000;

// Orígenes permitidos (opcional): supabase secrets set ALLOWED_ORIGINS=https://tu-sitio.onrender.com,http://localhost:3000
const ALLOWED = (Deno.env.get("ALLOWED_ORIGINS") || "").split(",").map((s) => s.trim()).filter(Boolean);

// ── utilidades ─────────────────────────────────────────────────────────
const enc = new TextEncoder();
const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const ahoraRD = () => new Date().toLocaleString("es-DO", { timeZone: TZ, hour12: true });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
const clip = (s: unknown, n: number) => String(s ?? "").slice(0, n);

function corsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "";
  const ok = !ALLOWED.length || ALLOWED.includes(origin);
  return {
    "Access-Control-Allow-Origin": ok ? (origin || "*") : "null",
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-session-token, x-alert-secret",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}
function resp(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
}
function clientIp(req: Request) {
  const xf = req.headers.get("x-forwarded-for") || "";
  return clip(req.headers.get("cf-connecting-ip") || xf.split(",")[0].trim() || "desconocida", 64);
}
function safeEq(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function hex(buf: ArrayBuffer | Uint8Array) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256(s: string) { return hex(await crypto.subtle.digest("SHA-256", enc.encode(s))); }
const b64e = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const b64d = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// ── contraseñas (mismo formato que usa el navegador: pbkdf2$iter$sal$hash) ──
async function derive(pwd: string, salt: Uint8Array, iter: number) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pwd), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: iter }, key, 256);
}
async function hashPwd(pwd: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${PBKDF2_ITER}$${b64e(salt)}$${b64e(await derive(pwd, salt, PBKDF2_ITER))}`;
}
async function verifyPwd(stored: string, input: string) {
  if (!stored.startsWith("pbkdf2$")) return safeEq(stored, input);        // texto plano antiguo
  const [, iter, salt, h] = stored.split("$");
  return safeEq(b64e(await derive(input, b64d(salt), parseInt(iter, 10))), h);
}

// ── configuración privada ─────────────────────────────────────────────
async function cfg(key: string): Promise<string | null> {
  const { data } = await db.from("private_config").select("value").eq("key", key).maybeSingle();
  return data?.value ?? null;
}
async function setCfg(key: string, value: string) {
  await db.from("private_config").upsert({ key, value });
}
async function delCfg(key: string) { await db.from("private_config").delete().eq("key", key); }

async function getUsers(): Promise<Record<string, any>> {
  const { data } = await db.from("app_data").select("value").eq("key", "usuarios").maybeSingle();
  return (data?.value && typeof data.value === "object") ? data.value : {};
}

// ── Telegram ──────────────────────────────────────────────────────────
type Btn = { text: string; data: string };
async function tgCreds() {
  const token = (await cfg("telegram_token")) || Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
  const chat = (await cfg("telegram_chat_id")) || Deno.env.get("TELEGRAM_CHAT_ID") || "";
  return { token, chat };
}
async function tgSend(text: string, buttons?: Btn[][]): Promise<{ ok: boolean; error?: string }> {
  const { token, chat } = await tgCreds();
  if (!token || !chat) return { ok: false, error: "Telegram no está configurado." };
  const body: Record<string, unknown> = { chat_id: chat, text: clip(text, 4000), parse_mode: "HTML", disable_web_page_preview: true };
  const rows = (buttons || []).map((r) => r.filter((b) => enc.encode(b.data).length <= 64)).filter((r) => r.length);
  if (rows.length) body.reply_markup = { inline_keyboard: rows.map((r) => r.map((b) => ({ text: b.text, callback_data: b.data }))) };
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    if (!r.ok) { const j = await r.json().catch(() => ({})); return { ok: false, error: j.description || "Telegram rechazó el mensaje." }; }
    return { ok: true };
  } catch { return { ok: false, error: "Sin conexión con Telegram." }; }
}
async function tgApi(method: string, payload: Record<string, unknown>) {
  const { token } = await tgCreds();
  if (!token) return null;
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    return await r.json().catch(() => null);
  } catch { return null; }
}

// ── eventos y alertas ─────────────────────────────────────────────────
async function logEvent(type: string, severity: string, username: string | null, ip: string | null, detail: Record<string, unknown> = {}) {
  await db.from("security_events").insert({ type, severity, username, ip, detail });
}
const ICON: Record<string, string> = { critical: "🚨", warning: "⚠️", info: "ℹ️" };

function bloque(title: string, sev: string, lines: [string, unknown][]) {
  return `${ICON[sev] || "ℹ️"} <b>${esc(title)}</b>\n\n` +
    lines.filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `<b>${esc(k)}:</b> ${esc(v)}`).join("\n") +
    `\n<b>Hora:</b> ${esc(ahoraRD())}`;
}

// Limita avisos repetidos del mismo origen (evita llenar Telegram si alguien insiste)
async function demasiadosAvisos(type: string, ip: string, minutos: number, max: number) {
  const desde = new Date(Date.now() - minutos * 60000).toISOString();
  const { count } = await db.from("security_events").select("id", { count: "exact", head: true })
    .eq("type", type).eq("ip", ip).gte("created_at", desde);
  return (count || 0) > max;
}

const TITULOS: Record<string, string> = {
  roles_tamper: "Intento de modificar roles y permisos",
  admin_escalation: "Intento de obtener acceso de administrador",
  admin_tamper: "Intento de alterar una cuenta de administrador",
  self_escalation: "Un usuario intentó darse más permisos",
  mass_delete: "Posible borrado masivo de datos",
  admin_created: "Se creó una cuenta de administrador",
  password_changed: "Contraseña cambiada",
};

// ── sesión ────────────────────────────────────────────────────────────
async function sesionDe(req: Request) {
  const token = req.headers.get("x-session-token") || "";
  if (!token) return null;
  const { data } = await db.from("app_sessions").select("username, expires_at").eq("token_hash", await sha256(token)).maybeSingle();
  if (!data || new Date(data.expires_at) < new Date()) return null;
  const users = await getUsers();
  const u = users[data.username];
  if (!u || u.activo === false) return null;
  return { username: data.username as string, user: u, tokenHash: await sha256(token) };
}
const sesionPublica = (username: string, u: any) => ({
  username, name: u.name, role: u.role, salarioMensual: u.salarioMensual || 0,
});

// ── acciones ──────────────────────────────────────────────────────────
async function accionStatus(req: Request) {
  const users = await getUsers();
  const hayAdmin = Object.values(users).some((u: any) => u && u.role === "admin");
  return resp(req, { ok: true, needsSetup: !hayAdmin });
}

async function accionSetup(req: Request, b: any, ip: string) {
  const users = await getUsers();
  if (Object.values(users).some((u: any) => u && u.role === "admin")) {
    await logEvent("setup_denied", "warning", null, ip, { detalle: "Intento de crear administrador cuando ya existe uno" });
    return resp(req, { ok: false, msg: "Ya existe un administrador registrado." }, 403);
  }
  const username = clip(b.username, 60).trim().toLowerCase();
  const name = clip(b.name, 100).trim();
  const password = String(b.password || "");
  if (!username || !name || password.length < 8) return resp(req, { ok: false, msg: "Completa todos los campos (contraseña de 8+ caracteres)." }, 400);
  users[username] = {
    name, password: await hashPwd(password), role: "admin", salarioMensual: 0,
    fechaIngreso: hoy(), created: new Date().toISOString(),
  };
  const { error } = await db.from("app_data").upsert({ key: "usuarios", value: users }, { onConflict: "key" });
  if (error) return resp(req, { ok: false, msg: "No se pudo crear la cuenta." }, 500);
  await logEvent("admin_setup", "critical", username, ip, { detalle: "Se creó el administrador inicial" });
  await tgSend(bloque("Administrador inicial creado", "critical", [["Usuario", username], ["IP", ip]]));
  return resp(req, { ok: true });
}

async function accionLogin(req: Request, b: any, ip: string) {
  const ua = clip(req.headers.get("user-agent"), 200);
  const username = clip(b.username, 60).trim().toLowerCase();
  const password = clip(b.password, 200);
  if (!username || !password) return resp(req, { ok: false, msg: "Escribe usuario y contraseña." }, 400);
  const dia = hoy();

  // limpieza ligera
  db.from("app_sessions").delete().lt("expires_at", new Date().toISOString()).then(() => {});
  db.from("security_events").delete().lt("created_at", new Date(Date.now() - 90 * 86400000).toISOString()).then(() => {});

  const users = await getUsers();
  const u = users[username];
  const esAdminCta = !!u && u.role === "admin";

  // 1) ¿red/IP bloqueada? (no aplica a cuentas de administrador, para que nunca se queden fuera)
  const { data: ipRow } = await db.from("ip_security").select("*").eq("ip", ip).maybeSingle();
  if (!esAdminCta && ipRow?.blocked_until && new Date(ipRow.blocked_until) > new Date()) {
    await logEvent("ip_blocked_attempt", "warning", username, ip, { ua });
    return resp(req, { ok: false, code: "ip_blocked", msg: "Demasiados intentos fallidos desde esta red. Espera un rato o contacta al administrador." }, 429);
  }

  // 2) ¿cuenta bloqueada (normal) o en pausa (administrador)?
  const { data: ls } = await db.from("login_security").select("*").eq("username", username).maybeSingle();
  const pausaHasta = ls?.locked_until && new Date(ls.locked_until) > new Date() ? new Date(ls.locked_until) : null;
  if (ls?.locked || pausaHasta) {
    await logEvent(pausaHasta ? "paused_attempt" : "locked_attempt", "warning", username, ip, { ua });
    if (!(await demasiadosAvisos(pausaHasta ? "paused_attempt" : "locked_attempt", ip, 10, 2))) {
      await tgSend(
        bloque(pausaHasta ? "Intento de acceso a la cuenta de ADMINISTRADOR en pausa" : "Intento de acceso a una cuenta BLOQUEADA", "warning",
          [["Usuario", username], ["IP", ip], ["Dispositivo", clip(ua, 90)]]),
        [[{ text: `🔓 Desbloquear ${clip(username, 30)}`, data: `u:${username}` }]],
      );
    }
    return resp(req, pausaHasta
      ? { ok: false, code: "paused", msg: `Cuenta en pausa de seguridad por intentos fallidos. Se reactiva sola a las ${pausaHasta.toLocaleTimeString("es-DO", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })}.` }
      : { ok: false, code: "locked", msg: "Cuenta bloqueada por exceso de intentos. Solo el administrador puede desbloquearla." },
      423);
  }

  // 3) verificar credenciales (siempre se hace el mismo trabajo, exista o no el usuario)
  let ok = false;
  let secret: string | null = null;
  if (u) {
    const { data } = await db.from("user_secrets").select("password").eq("username", username).maybeSingle();
    secret = data?.password ?? null;
  }
  if (u && secret) ok = await verifyPwd(secret, password);
  else await derive(password, new Uint8Array(16), PBKDF2_ITER);

  // 4) fallo
  if (!ok) {
    const { data: f } = await db.rpc("sec_register_fail", {
      p_user: username, p_ip: ip, p_max: MAX_INTENTOS, p_day: dia, p_admin: esAdminCta, p_pausa_min: PAUSA_ADMIN_MIN,
    });
    const fila = Array.isArray(f) ? f[0] : f;
    const intentos = fila?.o_attempts ?? 1;
    const bloqueada = !!fila?.o_locked;
    const { data: fi } = await db.rpc("sec_register_ip_fail", { p_ip: ip, p_max: MAX_IP, p_day: dia });
    const filaIp = Array.isArray(fi) ? fi[0] : fi;

    if (!u) {
      await logEvent("unknown_user", "warning", username, ip, { ua });
      if (!(await demasiadosAvisos("unknown_user", ip, 10, 3))) {
        await tgSend(bloque("Intento de acceso con usuario NO registrado", "warning", [
          ["Usuario probado", clip(username, 60)], ["IP", ip], ["Dispositivo", clip(ua, 90)], ["Intento", `${Math.min(intentos, MAX_INTENTOS)} de ${MAX_INTENTOS}`],
        ]));
      }
    } else {
      await logEvent("bad_password", "info", username, ip, { ua, intentos });
    }

    if (bloqueada && intentos === MAX_INTENTOS) {
      await logEvent(esAdminCta ? "admin_paused" : "account_locked", "critical", username, ip, { existe: !!u });
      await tgSend(
        bloque(
          esAdminCta ? "Cuenta de ADMINISTRADOR en PAUSA por intentos fallidos"
            : (u ? "CUENTA BLOQUEADA por intentos fallidos" : "Nombre de usuario inexistente bloqueado tras 4 intentos"),
          "critical", [
            ["Usuario", username], ["IP", ip], ["Dispositivo", clip(ua, 90)],
            ["Estado", esAdminCta ? `Pausa de ${PAUSA_ADMIN_MIN} minutos (se levanta sola). Si fuiste tú, usa el botón.`
                                  : "Bloqueada hasta que el administrador la desbloquee"],
          ]),
        [[{ text: `🔓 Desbloquear ${clip(username, 30)}`, data: `u:${username}` }]],
      );
    }
    if (filaIp?.o_blocked && filaIp.o_attempts === MAX_IP) {
      await logEvent("ip_blocked", "critical", null, ip, { intentos: MAX_IP });
      await tgSend(bloque("Red bloqueada por demasiados intentos fallidos", "critical", [["IP", ip], ["Intentos hoy", MAX_IP], ["Bloqueo", "24 horas"]]),
        [[{ text: "🔓 Desbloquear esta IP", data: `i:${ip}` }]]);
    }

    if (bloqueada) {
      return resp(req, esAdminCta
        ? { ok: false, code: "paused", msg: `Demasiados intentos. Cuenta en pausa de seguridad durante ${PAUSA_ADMIN_MIN} minutos.` }
        : { ok: false, code: "locked", msg: "Cuenta bloqueada por exceso de intentos. Solo el administrador puede desbloquearla." }, 423);
    }
    const quedan = Math.max(0, MAX_INTENTOS - intentos);
    return resp(req, { ok: false, code: "bad_credentials", msg: `Usuario o contraseña incorrectos. Te quedan ${quedan} intento(s) hoy.` }, 401);
  }

  // 5) credenciales correctas
  if (u.activo === false) {
    await logEvent("disabled_login", "warning", username, ip, { ua });
    await tgSend(bloque("Acceso con credenciales correctas a una cuenta DESHABILITADA", "warning", [["Usuario", username], ["IP", ip], ["Dispositivo", clip(ua, 90)]]));
    return resp(req, { ok: false, code: "disabled", msg: "Esta cuenta está deshabilitada. Contacta al administrador." }, 403);
  }
  if (secret && !secret.startsWith("pbkdf2$")) {          // actualizar contraseña antigua a hash
    await db.from("user_secrets").upsert({ username, password: await hashPwd(password) });
  }

  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const expira = new Date(Date.now() + (u.role === "pantalla" ? SESION_PANTALLA_HORAS : SESION_HORAS) * 3600000).toISOString();
  await db.from("app_sessions").insert({ token_hash: await sha256(token), username, ip, user_agent: ua, expires_at: expira });

  const conocidas: string[] = ls?.known_ips || [];
  await db.from("login_security").upsert({
    username, day: ls?.day || dia, attempts: esAdminCta ? 0 : (ls?.attempts || 0), locked: false, locked_until: null,
    last_ip: ip, known_ips: [ip, ...conocidas.filter((x) => x !== ip)].slice(0, 20),
  }, { onConflict: "username" });
  await logEvent("login_ok", "info", username, ip, { ua });

  if (u.role === "admin" && !conocidas.includes(ip)) {
    await tgSend(bloque("Inicio de sesión de ADMINISTRADOR desde una red nueva", "info", [
      ["Usuario", username], ["IP", ip], ["Dispositivo", clip(ua, 90)],
    ]));
  }
  return resp(req, { ok: true, token, expiresAt: expira, session: sesionPublica(username, u) });
}

async function accionWhoami(req: Request) {
  const s = await sesionDe(req);
  if (!s) return resp(req, { ok: false, msg: "Sesión no válida." }, 401);
  if (s.user.role === "pantalla") {
    await db.from("app_sessions").update({ expires_at: new Date(Date.now() + SESION_PANTALLA_HORAS * 3600000).toISOString() }).eq("token_hash", s.tokenHash);
  }
  return resp(req, { ok: true, session: sesionPublica(s.username, s.user) });
}

async function accionLogout(req: Request) {
  const token = req.headers.get("x-session-token") || "";
  if (token) await db.from("app_sessions").delete().eq("token_hash", await sha256(token));
  return resp(req, { ok: true });
}

async function accionLocks(req: Request) {
  const [{ data: bloq1 }, { data: pausas }, { data: hoyFallos }, { data: ips }, { data: ev }] = await Promise.all([
    db.from("login_security").select("username, locked_at, locked_until, last_ip, attempts").eq("locked", true).order("locked_at", { ascending: false }),
    db.from("login_security").select("username, locked_at, locked_until, last_ip, attempts").gt("locked_until", new Date().toISOString()),
    db.from("login_security").select("username, attempts, last_attempt_at, last_ip").eq("locked", false).eq("day", hoy()).gt("attempts", 0),
    db.from("ip_security").select("ip, attempts, blocked_until").gt("blocked_until", new Date().toISOString()),
    db.from("security_events").select("created_at, type, severity, username, ip, detail").order("created_at", { ascending: false }).limit(40),
  ]);
  const vistos = new Set<string>();
  const bloq = [...(bloq1 || []), ...(pausas || [])].filter((x: any) => !vistos.has(x.username) && vistos.add(x.username));
  return { ok: true, bloqueados: bloq, conFallos: hoyFallos || [], ipsBloqueadas: ips || [], eventos: ev || [] };
}

async function desbloquear(kind: string, id: string, por: string, ip: string | null) {
  if (kind === "user") {
    await db.from("login_security").update({ locked: false, attempts: 0, locked_at: null, locked_until: null }).eq("username", id);
  } else {
    await db.from("ip_security").update({ blocked_until: null, attempts: 0 }).eq("ip", id);
  }
  await logEvent("unlocked", "info", kind === "user" ? id : null, ip, { por, tipo: kind, objetivo: id });
}

// ── Telegram: configuración ───────────────────────────────────────────
async function accionTgGet(req: Request) {
  const { token, chat } = await tgCreds();
  return resp(req, { ok: true, hasToken: !!token, chatId: chat });
}
// Nombre con el que Supabase desplegó esta función (en el panel suele ser automático: p. ej. "super-service")
function slugFuncion(req: Request) {
  const seg = new URL(req.url).pathname.split("/").filter(Boolean).pop() || "secure";
  return /^[a-zA-Z0-9_-]+$/.test(seg) ? seg : "secure";
}
async function accionTgSet(req: Request, b: any) {
  const token = clip(b.token, 200).trim();
  const chat = clip(b.chatId, 40).trim();
  if (token) await setCfg("telegram_token", token);
  if (chat) await setCfg("telegram_chat_id", chat); else await delCfg("telegram_chat_id");
  let webhook = false;
  const { token: t } = await tgCreds();
  if (t) {
    let sec = await cfg("tg_webhook_secret");
    if (!sec) { sec = hex(crypto.getRandomValues(new Uint8Array(24))); await setCfg("tg_webhook_secret", sec); }
    const r = await tgApi("setWebhook", {
      url: `${SB_URL}/functions/v1/${slugFuncion(req)}?tg=1`, secret_token: sec, allowed_updates: ["callback_query", "message"], drop_pending_updates: true,
    });
    webhook = !!r?.ok;
  }
  return resp(req, { ok: true, webhook });
}
async function accionTgTest(req: Request, por: string) {
  const r = await tgSend(bloque("Prueba de alertas de seguridad", "info", [["Enviada por", por], ["Estado", "Telegram conectado correctamente ✅"]]));
  return resp(req, r.ok ? { ok: true } : { ok: false, msg: r.error }, r.ok ? 200 : 400);
}

// ── Alerta que llega desde la base de datos (triggers) ────────────────
async function accionAlert(req: Request, b: any) {
  const secret = await cfg("alert_secret");
  const dado = req.headers.get("x-alert-secret") || "";
  if (!secret || !safeEq(secret, dado)) return resp(req, { ok: false }, 401);
  const d = b.detail || {};
  const lineas: [string, unknown][] = [["Usuario", b.username || "desconocido"]];
  if (d.detalle) lineas.push(["Detalle", d.detalle]);
  if (d.objetivo) lineas.push(["Cuenta afectada", d.objetivo]);
  if (d.coleccion) lineas.push(["Colección", d.coleccion]);
  if (d.antes !== undefined) lineas.push(["Registros", `${d.antes} → ${d.despues}`]);
  if (d.bloqueado !== undefined) lineas.push(["Acción", d.bloqueado ? "Cambio BLOQUEADO automáticamente" : "Permitido (administrador); copia guardada"]);
  await tgSend(bloque(TITULOS[b.type] || `Evento de seguridad: ${clip(b.type, 40)}`, b.severity || "warning", lineas));
  return resp(req, { ok: true });
}

// ── Webhook de Telegram (botón "Desbloquear") ─────────────────────────
async function webhookTelegram(req: Request) {
  const esperado = await cfg("tg_webhook_secret");
  const dado = req.headers.get("x-telegram-bot-api-secret-token") || "";
  if (!esperado || !safeEq(esperado, dado)) return resp(req, { ok: false }, 401);
  const { chat } = await tgCreds();
  const upd = await req.json().catch(() => ({}));

  const cb = upd.callback_query;
  if (cb) {
    const deChat = String(cb.message?.chat?.id ?? "");
    if (!chat || deChat !== String(chat)) return resp(req, { ok: true });
    const data = String(cb.data || "");
    let textoOk = "";
    if (data.startsWith("u:")) { await desbloquear("user", data.slice(2), "Telegram", null); textoOk = `Cuenta «${data.slice(2)}» desbloqueada`; }
    else if (data.startsWith("i:")) { await desbloquear("ip", data.slice(2), "Telegram", null); textoOk = `IP ${data.slice(2)} desbloqueada`; }
    await tgApi("answerCallbackQuery", { callback_query_id: cb.id, text: textoOk || "Acción no válida" });
    if (textoOk) await tgApi("sendMessage", { chat_id: chat, text: `✅ ${textoOk}`, parse_mode: "HTML" });
    return resp(req, { ok: true });
  }

  const msg = upd.message;
  if (msg && String(msg.chat?.id) === String(chat) && typeof msg.text === "string") {
    const t = msg.text.trim();
    if (t === "/bloqueados") {
      const l = await accionLocks(req);
      const txt = (l.bloqueados.length || l.ipsBloqueadas.length)
        ? "🔒 <b>Bloqueados</b>\n" + l.bloqueados.map((x: any) => `• ${esc(x.username)}`).join("\n") +
          l.ipsBloqueadas.map((x: any) => `\n• IP ${esc(x.ip)}`).join("")
        : "No hay cuentas ni redes bloqueadas.";
      await tgSend(txt, l.bloqueados.slice(0, 8).map((x: any) => [{ text: `🔓 ${clip(x.username, 30)}`, data: `u:${x.username}` }]));
    } else if (t.startsWith("/desbloquear")) {
      const nombre = t.replace("/desbloquear", "").trim().toLowerCase();
      if (nombre) { await desbloquear("user", nombre, "Telegram", null); await tgSend(`✅ Cuenta «${esc(nombre)}» desbloqueada`); }
      else await tgSend("Uso: /desbloquear usuario");
    } else if (t === "/start" || t === "/ayuda") {
      await tgSend("🛡️ <b>Seguridad Cibao Sur</b>\n/bloqueados — ver y desbloquear\n/desbloquear usuario");
    }
  }
  return resp(req, { ok: true });
}

// ── enrutador ─────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== "POST") return resp(req, { ok: false }, 405);

  const url = new URL(req.url);
  if (url.searchParams.get("tg") === "1") return webhookTelegram(req);       // Telegram no envía origen

  const origin = req.headers.get("origin") || "";
  const esAlertaInterna = !origin;                                            // pg_net no envía origen
  if (ALLOWED.length && origin && !ALLOWED.includes(origin)) return resp(req, { ok: false, msg: "Origen no permitido." }, 403);

  const b = await req.json().catch(() => ({}));
  const accion = String(b.action || "");
  const ip = clientIp(req);

  try {
    if (accion === "alert" && esAlertaInterna) return await accionAlert(req, b);
    if (accion === "status") return await accionStatus(req);
    if (accion === "setup") return await accionSetup(req, b, ip);
    if (accion === "login") return await accionLogin(req, b, ip);

    // —— desde aquí se necesita sesión válida ——
    const s = await sesionDe(req);
    if (!s) return resp(req, { ok: false, msg: "Sesión no válida o vencida." }, 401);
    const esAdmin = s.user.role === "admin";

    if (accion === "whoami") return await accionWhoami(req);
    if (accion === "logout") return await accionLogout(req);

    if (accion === "notify") {
      const texto = clip(b.text, 4000);
      if (!texto) return resp(req, { ok: false, msg: "Mensaje vacío." }, 400);
      const r = await tgSend(texto);
      return resp(req, r.ok ? { ok: true } : { ok: false, msg: r.error }, r.ok ? 200 : 502);
    }

    // —— solo administrador ——
    if (!esAdmin) {
      await logEvent("admin_action_denied", "warning", s.username, ip, { accion });
      await tgSend(bloque("Un usuario NO administrador intentó usar una función de administrador", "warning", [["Usuario", s.username], ["Acción", accion], ["IP", ip]]));
      return resp(req, { ok: false, msg: "Solo el administrador puede hacer esto." }, 403);
    }
    if (accion === "locks") return resp(req, await accionLocks(req));
    if (accion === "unlock") {
      const kind = b.kind === "ip" ? "ip" : "user";
      const id = clip(b.id, 64).trim();
      if (!id) return resp(req, { ok: false, msg: "Falta el objetivo." }, 400);
      await desbloquear(kind, kind === "user" ? id.toLowerCase() : id, s.username, ip);
      return resp(req, { ok: true });
    }
    if (accion === "tg_get") return await accionTgGet(req);
    if (accion === "tg_set") return await accionTgSet(req, b);
    if (accion === "tg_test") return await accionTgTest(req, s.username);

    return resp(req, { ok: false, msg: "Acción desconocida." }, 400);
  } catch (e) {
    console.error("secure:", (e as Error).message);
    return resp(req, { ok: false, msg: "Error interno." }, 500);
  }
});
