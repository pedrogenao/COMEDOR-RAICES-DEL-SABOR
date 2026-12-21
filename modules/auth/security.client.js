/* =====================================================================
   MÓDULO: SECURITY (navegador)
   Habla con la función segura del servidor. Aquí NO se decide nada de
   seguridad: el límite de intentos, el bloqueo, las sesiones y las
   alertas de Telegram los controla el servidor; esto solo envía y muestra.
   ===================================================================== */

const Security = {
  _expirando: false,

  token() { try { return sessionStorage.getItem('mcs_token') || ''; } catch (e) { return ''; } },
  setToken(t) { try { sessionStorage.setItem('mcs_token', t); } catch (e) { /* ignorar */ } },
  limpiar() {
    try { sessionStorage.removeItem('mcs_token'); sessionStorage.removeItem('mcs_session'); } catch (e) { /* ignorar */ }
    try { localStorage.removeItem(this._PANTALLA_KEY); } catch (e) { /* ignorar */ }
  },

  // ── MONITOR DEL CLIENTE: la sesión no se pierde ──────────────────────
  // El resto de usuarios guarda su sesión solo en la pestaña (se borra al cerrarla).
  // El monitor la guarda también en este equipo: si se apaga la PC, se cierra el
  // navegador o se recarga la página, vuelve a abrir solo, sin pedir clave.
  // Solo se borra al cerrar sesión desde la propia pantalla (botón de apagado).
  _PANTALLA_KEY: 'mcs_pantalla_auth',

  recordarPantalla(token, session) {
    try {
      if (session && session.role === 'pantalla') localStorage.setItem(this._PANTALLA_KEY, JSON.stringify({ token, session }));
    } catch (e) { /* ignorar */ }
  },

  restaurarPantalla() {
    try {
      if (sessionStorage.getItem('mcs_token')) return;
      const g = JSON.parse(localStorage.getItem(this._PANTALLA_KEY) || 'null');
      if (g && g.token && g.session && g.session.role === 'pantalla') {
        sessionStorage.setItem('mcs_token', g.token);
        sessionStorage.setItem('mcs_session', JSON.stringify(g.session));
      }
    } catch (e) { /* ignorar */ }
  },

  // Llamada a la función segura. Devuelve siempre un objeto { ok, ... }.
  async api(action, body = {}, opts = {}) {
    const auth = opts.auth !== false;
    const headers = { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY };
    if (auth && this.token()) headers['x-session-token'] = this.token();
    try {
      const r = await fetch(SECURE_FN_URL, { method: 'POST', headers, body: JSON.stringify({ action, ...body }) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401 && auth && action !== 'whoami') this.vencida();
      return { ok: false, status: r.status, ...j };
    } catch (e) {
      return { ok: false, offline: true, msg: 'No hay conexión con el servidor. Revisa tu internet.' };
    }
  },

  // ¿La sesión guardada sigue siendo válida en el servidor?
  // Devuelve true / false; si no hay red devuelve 'offline' (se permite abrir con la copia local).
  async validar() {
    if (!this.token()) return false;
    const r = await this.api('whoami');
    if (r.offline) return 'offline';
    return r.ok === true;
  },

  // La sesión venció o fue revocada: se vuelve a la pantalla de acceso.
  vencida(msg) {
    if (this._expirando) return;
    this._expirando = true;
    this.limpiar();
    try { DB.limpiarSesion(); } catch (e) { /* ignorar */ }
    try {
      AuthModule.showLogin();
      AuthModule.authMsg('loginMsg', msg || 'Tu sesión terminó. Inicia sesión de nuevo.', 'err');
    } catch (e) { /* ignorar */ }
    setTimeout(() => { this._expirando = false; }, 1500);
  }
};

window.Security = Security;
