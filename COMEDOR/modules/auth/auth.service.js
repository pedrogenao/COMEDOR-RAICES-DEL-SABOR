/* =====================================================================
   MÓDULO: AUTH - Servicio de autenticación
   ===================================================================== */

const AuthService = {
  getUsers() {
    return DB.get('usuarios');
  },

  saveUsers(users) {
    DB.save('usuarios', users);
    return users;
  },

  hasAdmin() {
    const users = this.getUsers();
    return Object.values(users).some(u => u.role === ROLES.ADMIN);
  },

  // ── Contraseñas con hash (PBKDF2-SHA256 + sal aleatoria) ─────────────
  // Formato guardado: pbkdf2$<iteraciones>$<sal b64>$<hash b64>
  // Las contraseñas antiguas (texto plano) se siguen aceptando y se
  // convierten solas a hash la primera vez que alguien inicia sesión.
  _ITER: 100000,

  _b64(buf) { return btoa(String.fromCharCode(...new Uint8Array(buf))); },
  _unb64(s) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); },
  _hashOk() { return !!(window.crypto && crypto.subtle && window.isSecureContext !== false); },
  isHashed(v) { return typeof v === 'string' && v.startsWith('pbkdf2$'); },

  async _derive(pwd, salt, iter) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pwd), 'PBKDF2', false, ['deriveBits']);
    return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
  },

  async hashPassword(pwd) {
    if (!this._hashOk()) return pwd; // navegador sin crypto.subtle (sin HTTPS): se mantiene el comportamiento anterior
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const bits = await this._derive(pwd, salt, this._ITER);
    return `pbkdf2$${this._ITER}$${this._b64(salt)}$${this._b64(bits)}`;
  },

  async verifyPassword(stored, input) {
    if (!this.isHashed(stored)) return stored === input;
    if (!this._hashOk()) return false;
    const [, iter, salt, hash] = stored.split('$');
    const bits = await this._derive(input, this._unb64(salt), parseInt(iter, 10));
    return this._b64(bits) === hash;
  },

  // Convierte a hash todas las contraseñas que aún estén en texto plano
  async migrarPasswords() {
    if (!this._hashOk()) return;
    const users = this.getUsers();
    let cambios = 0;
    for (const u of Object.values(users)) {
      if (u && u.password && !this.isHashed(u.password)) {
        u.password = await this.hashPassword(u.password);
        cambios++;
      }
    }
    if (cambios) this.saveUsers(users);
  },

  // ── Bloqueo temporal por intentos fallidos ──────────────────────────
  _MAX_INTENTOS: 5,
  _BLOQUEO_MS: 60 * 1000,

  _intentos() {
    try { return JSON.parse(localStorage.getItem('mcs_login_fail') || '{}'); } catch (e) { return {}; }
  },
  _setIntentos(o) {
    try { localStorage.setItem('mcs_login_fail', JSON.stringify(o)); } catch (e) {}
  },
  _segundosBloqueo(username) {
    const r = this._intentos()[username];
    if (!r || !r.hasta) return 0;
    return Math.max(0, Math.ceil((r.hasta - Date.now()) / 1000));
  },
  _falla(username) {
    const o = this._intentos();
    const r = o[username] || { n: 0 };
    r.n = (r.n || 0) + 1;
    if (r.n >= this._MAX_INTENTOS) { r.hasta = Date.now() + this._BLOQUEO_MS; r.n = 0; }
    o[username] = r;
    this._setIntentos(o);
  },
  _limpiaFallas(username) {
    const o = this._intentos();
    if (o[username]) { delete o[username]; this._setIntentos(o); }
  },

  async register(username, password, name, role = ROLES.ADMIN, salarioMensual = 0, fechaIngreso = '') {
    const users = this.getUsers();
    username = (username || '').trim().toLowerCase();
    if (!username || !password || !name) return { ok: false, msg: 'Completa todos los campos.' };
    if (users[username]) return { ok: false, msg: 'Ese usuario ya existe.' };
    if (role === ROLES.ADMIN && this.hasAdmin()) return { ok: false, msg: 'Ya existe un administrador registrado.' };
    if (password.length < 6) return { ok: false, msg: 'La contraseña debe tener al menos 6 caracteres.' };
    users[username] = {
      name,
      password: await this.hashPassword(password),
      role,
      salarioMensual: parseFloat(salarioMensual) || 0,
      fechaIngreso: /^\d{4}-\d{2}-\d{2}$/.test(fechaIngreso || '') ? fechaIngreso : DateFilter.localISO(),
      created: new Date().toISOString()
    };
    this.saveUsers(users);
    return { ok: true };
  },

  async login(username, password) {
    const users = this.getUsers();
    username = (username || '').trim().toLowerCase();
    const espera = this._segundosBloqueo(username);
    if (espera > 0) return { ok: false, msg: `Demasiados intentos. Espera ${espera}s e inténtalo de nuevo.` };
    const u = users[username];
    if (!u) return { ok: false, msg: 'Usuario no encontrado.' };
    if (u.activo === false) return { ok: false, msg: 'Esta cuenta está deshabilitada. Contacta al administrador.' };
    if (!(await this.verifyPassword(u.password, password))) {
      this._falla(username);
      return { ok: false, msg: 'Contraseña incorrecta.' };
    }
    this._limpiaFallas(username);
    // Convierte a hash las contraseñas que aún estén en texto plano
    try { await this.migrarPasswords(); } catch (e) { console.warn('Migración de contraseñas:', e.message); }
    const session = {
      username,
      name: u.name,
      role: u.role,
      salarioMensual: u.salarioMensual || 0
    };
    sessionStorage.setItem('mcs_session', JSON.stringify(session));
    return { ok: true, session };
  },

  logout() {
    sessionStorage.removeItem('mcs_session');
  },

  session() {
    const s = sessionStorage.getItem('mcs_session');
    if (s) { try { return JSON.parse(s); } catch (e) {} }
    return null;
  },

  // Compara la sesión con la base de datos: si el usuario fue eliminado
  // devuelve false (hay que cerrar sesión); si cambió su rol/nombre/salario,
  // actualiza la sesión para que los permisos se apliquen al instante.
  syncSession() {
    const s = this.session();
    if (!s) return true;
    const u = this.getUsers()[s.username];
    if (!u || u.activo === false) return false; // eliminado o deshabilitado → cerrar sesión
    if (u.role !== s.role || u.name !== s.name || (u.salarioMensual || 0) !== (s.salarioMensual || 0)) {
      s.role = u.role;
      s.name = u.name;
      s.salarioMensual = u.salarioMensual || 0;
      sessionStorage.setItem('mcs_session', JSON.stringify(s));
    }
    return true;
  },

  // ── PERMISOS ─────────────────────────────────────────────────────────
  // Orden de decisión para un usuario:
  //   1) Administrador → todo (salvo nada: él decide).
  //   2) Permisos que nunca se delegan (roles, promover admin) → solo admin.
  //   3) Ajuste INDIVIDUAL del usuario (permitir = true / denegar = false).
  //   4) Permisos del ROL.
  // `permiso` es un módulo (ej. 'ventas') o una función (ej. 'facturas.anular').
  _efectivo(role, userObj, permiso) {
    if (role === ROLES.ADMIN) return true;
    if (ADMIN_ONLY_MODULES.includes(permiso) || PERMISOS_SOLO_ADMIN.includes(permiso)) return false;
    const ov = userObj && userObj.permisos ? userObj.permisos[permiso] : undefined;
    if (ov === true) return true;
    if (ov === false) return false;
    const perms = DB.get('roles')[role] || [];
    return perms.includes('*') || perms.includes(permiso);
  },

  // ¿El usuario de la sesión tiene este permiso?
  tiene(permiso) {
    const s = this.session();
    if (!s) return false;
    return this._efectivo(s.role, this.getUsers()[s.username], permiso);
  },

  // ¿Un usuario cualquiera tiene este permiso? (lo usa la pantalla de permisos)
  tieneUsuario(username, permiso) {
    const u = this.getUsers()[username];
    return !!u && this._efectivo(u.role, u, permiso);
  },

  // Acceso a una pantalla/módulo
  can(moduleId) {
    // Detalle de factura: se abre desde Historial/Ventas/Panel, así que basta con acceso a alguno
    if (moduleId === 'facturaDetail') return ['historial', 'ventas', 'dashboard'].some(m => this.tiene(m));
    return this.tiene(moduleId);
  },

  isAdmin() {
    const s = this.session();
    return s && s.role === ROLES.ADMIN;
  },

  isCajero() {
    const s = this.session();
    return s && s.role === ROLES.CAJERO;
  },

  isVendedor() {
    const s = this.session();
    return s && s.role === ROLES.VENDEDOR;
  },

  puedeAbrirCaja() {
    // Permiso de función "Abrir caja" (por rol o por usuario). Admin siempre puede.
    return this.tiene('caja.abrir');
  },

  puedeCerrarCaja() {
    // Permiso de función "Cerrar caja" (por rol o por usuario). Admin siempre puede.
    return this.tiene('caja.cerrar');
  }
};