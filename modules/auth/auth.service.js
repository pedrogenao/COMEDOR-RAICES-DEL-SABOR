/* =====================================================================
   MÓDULO: AUTH — Autenticación y motor de permisos

   CÓMO SE DECIDE UN PERMISO (en este orden):
     1) Administrador → todo.
     2) Permisos que nunca se delegan (roles, promover admin) → solo admin.
     3) Ajuste INDIVIDUAL del usuario (permitir = true / denegar = false).
     4) Permisos del ROL.
   El rol se lee SIEMPRE de la base de datos (no de la sesión guardada),
   y la sesión se refresca sola cuando el rol o los permisos cambian.
   ===================================================================== */

const AuthService = {
  // ── USUARIOS ─────────────────────────────────────────────────────────
  getUsers() {
    return DB.get('usuarios');
  },

  saveUsers(users) {
    DB.save('usuarios', users);
    return users;
  },

  hasAdmin() {
    const users = this.getUsers();
    return Object.values(users).some(u => u && u.role === ROLES.ADMIN);
  },

  // ── CONTRASEÑAS CON HASH (PBKDF2-SHA256 + sal aleatoria) ─────────────
  // Formato: pbkdf2$<iteraciones>$<sal b64>$<hash b64>
  // Las contraseñas antiguas (texto plano) se aceptan y se convierten solas.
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
    if (!this._hashOk()) return pwd;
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

  // ── BLOQUEO POR INTENTOS FALLIDOS (4 por día → bloqueo hasta admin) ──
  // Límite diario de 4 intentos fallidos. Al superarlo la cuenta queda
  // bloqueada (bloqueadoPorIntentos) hasta que un administrador la desbloquee
  // en Configuración. También se notifica por Telegram.
  _MAX_INTENTOS_DIA: 4,

  _hoyISO() {
    try {
      return (typeof DateFilter !== 'undefined' && DateFilter.localISO)
        ? DateFilter.localISO()
        : new Date().toISOString().slice(0, 10);
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  },

  _intentos() {
    try { return JSON.parse(localStorage.getItem('mcs_login_fail') || '{}'); } catch (e) { return {}; }
  },
  _setIntentos(o) {
    try { localStorage.setItem('mcs_login_fail', JSON.stringify(o)); } catch (e) {}
  },

  /** Intentos fallidos del día actual para un usuario (local + sincronizado). */
  _intentosHoy(username) {
    const o = this._intentos();
    const r = o[username];
    if (!r || r.fecha !== this._hoyISO()) return 0;
    return r.n || 0;
  },

  /**
   * Registra un fallo de login. Si llega a 4 en el día, bloquea la cuenta
   * en la base de datos (requiere desbloqueo por admin).
   * @returns {{ bloqueado: boolean, intentos: number }}
   */
  _falla(username, esUsuarioReal) {
    const hoy = this._hoyISO();
    const o = this._intentos();
    let r = o[username];
    if (!r || r.fecha !== hoy) r = { n: 0, fecha: hoy };
    r.n = (r.n || 0) + 1;
    r.fecha = hoy;
    o[username] = r;
    this._setIntentos(o);

    let bloqueado = false;
    if (esUsuarioReal && r.n >= this._MAX_INTENTOS_DIA) {
      const users = this.getUsers();
      const u = users[username];
      if (u && !u.bloqueadoPorIntentos) {
        u.bloqueadoPorIntentos = true;
        u.fechaBloqueoIntentos = new Date().toISOString();
        u.intentosBloqueo = r.n;
        this.saveUsers(users);
        bloqueado = true;
        this._notificarAmenaza(
          `🔒 <b>Cuenta bloqueada por intentos</b>\n` +
          `Usuario: <code>${username}</code>\n` +
          `Intentos fallidos hoy: ${r.n}\n` +
          `Fecha: ${new Date().toLocaleString()}\n` +
          `La cuenta quedó bloqueada hasta que un administrador la desbloquee en Configuración.`
        );
      } else if (u && u.bloqueadoPorIntentos) {
        bloqueado = true;
      }
    }
    return { bloqueado, intentos: r.n };
  },

  _limpiaFallas(username) {
    const o = this._intentos();
    if (o[username]) { delete o[username]; this._setIntentos(o); }
  },

  /** Desbloquea una cuenta bloqueada por intentos de login (solo admin). */
  desbloquearPorIntentos(username) {
    const users = this.getUsers();
    const u = users[username];
    if (!u) return { ok: false, msg: 'Usuario no encontrado.' };
    if (!u.bloqueadoPorIntentos) return { ok: false, msg: 'Esa cuenta no está bloqueada por intentos.' };
    delete u.bloqueadoPorIntentos;
    delete u.fechaBloqueoIntentos;
    delete u.intentosBloqueo;
    this.saveUsers(users);
    this._limpiaFallas(username);
    return { ok: true, msg: `Cuenta de ${u.name || username} desbloqueada.` };
  },

  /** Lista usuarios actualmente bloqueados por intentos fallidos. */
  usuariosBloqueadosPorIntentos() {
    const users = this.getUsers();
    return Object.entries(users)
      .filter(([, u]) => u && u.bloqueadoPorIntentos)
      .map(([uname, u]) => ({
        username: uname,
        name: u.name,
        fecha: u.fechaBloqueoIntentos,
        intentos: u.intentosBloqueo || this._MAX_INTENTOS_DIA
      }));
  },

  /**
   * Notificación de seguridad por Telegram (reutiliza el canal ya configurado).
   * No bloquea la UI ni lanza errores.
   */
  async _notificarAmenaza(html) {
    try {
      if (typeof CajaModule !== 'undefined' && CajaModule.enviarTelegramTexto) {
        await CajaModule.enviarTelegramTexto(html, 'Alerta de seguridad');
      }
    } catch (e) {
      console.warn('[Seguridad] No se pudo notificar por Telegram:', e.message);
    }
  },

  // ── REGISTRO Y SESIÓN ────────────────────────────────────────────────
  async register(username, password, name, role = ROLES.ADMIN, salarioMensual = 0, fechaIngreso = '') {
    const users = this.getUsers();
    username = (username || '').trim().toLowerCase();
    if (!username || !password || !name) return { ok: false, msg: 'Completa todos los campos.' };
    if (users[username]) return { ok: false, msg: 'Ese usuario ya existe.' };
    if (!ROLE_LABELS[role]) return { ok: false, msg: 'Selecciona un rol válido.' };
    if (role === ROLES.ADMIN && this.hasAdmin()) return { ok: false, msg: 'Ya existe un administrador registrado.' };
    if (password.length < 6) return { ok: false, msg: 'La contraseña debe tener al menos 6 caracteres.' };
    users[username] = {
      name: name.trim(),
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
    if (!username) return { ok: false, msg: 'Ingresa un usuario.' };

    const u = users[username];

    // ── Usuario no registrado → notificar y rechazar ───────────────────
    if (!u) {
      this._falla(username, false);
      this._notificarAmenaza(
        `⚠️ <b>Intento de inicio de sesión con usuario no registrado</b>\n` +
        `Usuario intentado: <code>${username}</code>\n` +
        `Fecha: ${new Date().toLocaleString()}\n` +
        `Si no reconoces esta actividad, revisa la seguridad del sistema.`
      );
      return { ok: false, msg: 'Usuario no encontrado.' };
    }

    // ── Cuenta deshabilitada ───────────────────────────────────────────
    if (u.activo === false) {
      return { ok: false, msg: 'Esta cuenta está deshabilitada. Contacta al administrador.' };
    }

    // ── Bloqueo por exceso de intentos (requiere desbloqueo admin) ─────
    if (u.bloqueadoPorIntentos) {
      return {
        ok: false,
        msg: 'Cuenta bloqueada por demasiados intentos fallidos. Contacta al administrador para desbloquearla.'
      };
    }

    // ── Límite diario de intentos (aviso antes de llegar al bloqueo) ───
    const intentosPrevios = this._intentosHoy(username);
    if (intentosPrevios >= this._MAX_INTENTOS_DIA) {
      // Por si el flag de bloqueo no se guardó aún (sync), forzamos el bloqueo
      u.bloqueadoPorIntentos = true;
      u.fechaBloqueoIntentos = u.fechaBloqueoIntentos || new Date().toISOString();
      this.saveUsers(users);
      return {
        ok: false,
        msg: 'Cuenta bloqueada por demasiados intentos fallidos. Contacta al administrador para desbloquearla.'
      };
    }

    // ── Verificar contraseña ───────────────────────────────────────────
    if (!(await this.verifyPassword(u.password, password))) {
      const { bloqueado, intentos } = this._falla(username, true);
      const restantes = Math.max(0, this._MAX_INTENTOS_DIA - intentos);
      if (bloqueado) {
        return {
          ok: false,
          msg: 'Cuenta bloqueada por demasiados intentos fallidos. Contacta al administrador para desbloquearla.'
        };
      }
      // Notificar si quedan pocos intentos (amenaza potencial)
      if (restantes <= 1) {
        this._notificarAmenaza(
          `🚨 <b>Alerta de seguridad — intentos de acceso</b>\n` +
          `Usuario: <code>${username}</code>\n` +
          `Intentos fallidos hoy: ${intentos}/${this._MAX_INTENTOS_DIA}\n` +
          `Restantes antes de bloqueo: ${restantes}\n` +
          `Fecha: ${new Date().toLocaleString()}`
        );
      }
      return {
        ok: false,
        msg: restantes > 0
          ? `Contraseña incorrecta. Te quedan ${restantes} intento(s) hoy.`
          : 'Contraseña incorrecta.'
      };
    }

    // ── Login correcto ─────────────────────────────────────────────────
    this._limpiaFallas(username);
    try { await this.migrarPasswords(); } catch (e) { console.warn('Migración de contraseñas:', e.message); }
    const session = {
      username,
      name: u.name,
      role: u.role,
      salarioMensual: u.salarioMensual || 0,
      permVer: this.version(),
      _tok: this._tokenSesion(username, u.role, u.password)
    };
    sessionStorage.setItem('mcs_session', JSON.stringify(session));
    return { ok: true, session };
  },

  /** Firma simple de sesión para detectar sesiones fabricadas en sessionStorage. */
  _tokenSesion(username, role, passwordHash) {
    const base = String(username || '') + '|' + String(role || '') + '|' + String(passwordHash || '').slice(-24);
    let h = 0;
    for (let i = 0; i < base.length; i++) h = ((h << 5) - h + base.charCodeAt(i)) | 0;
    return 't' + Math.abs(h).toString(36) + base.length.toString(36);
  },

  /** Valida que la sesión no haya sido inventada a mano. */
  validarTokenSesion(s) {
    if (!s || !s.username) return false;
    const u = this.getUsers()[s.username];
    if (!u) return false;
    // Sesiones antiguas sin token: se aceptan y se renuevan en syncSession
    if (!s._tok) return true;
    const a = this._tokenSesion(s.username, u.role, u.password);
    const b = this._tokenSesion(s.username, s.role, u.password);
    return s._tok === a || s._tok === b;
  },

  logout() {
    sessionStorage.removeItem('mcs_session');
  },

  session() {
    const s = sessionStorage.getItem('mcs_session');
    if (!s) return null;
    try {
      const parsed = JSON.parse(s);
      // Sesiones sin token (versiones antiguas) se aceptan una vez y se migran al usar sync
      return parsed;
    } catch (e) {
      return null;
    }
  },

  // ── PERMISOS ─────────────────────────────────────────────────────────
  // Marca de versión de los permisos. Cambia cada vez que se guarda la
  // matriz de un rol o los ajustes de un usuario; las sesiones abiertas la
  // comparan para reconstruir el menú sin recargar la página.
  version() {
    const e = DB.get('empresa');
    return (e && e.permVersion) || 0;
  },

  bumpVersion() {
    const e = DB.get('empresa') || {};
    // Siempre sube (aunque se guarden dos cambios en el mismo milisegundo)
    e.permVersion = Math.max(Date.now(), (e.permVersion || 0) + 1);
    DB.save('empresa', e);
    return e.permVersion;
  },

  // Permisos que concede el rol (los del admin son siempre todos).
  permisosRol(role) {
    if (role === ROLES.ADMIN) return ['*'];
    const roles = DB.get('roles') || {};
    const guardados = roles[role];
    if (Array.isArray(guardados)) return guardados;
    const def = (typeof ROLES_DEFAULT !== 'undefined' && ROLES_DEFAULT[role]) || [];
    return def.slice();
  },

  // Permiso efectivo de un usuario concreto.
  _efectivo(role, userObj, permiso) {
    if (role === ROLES.ADMIN) return true;
    if (ADMIN_ONLY_MODULES.includes(permiso) || PERMISOS_SOLO_ADMIN.includes(permiso)) return false;
    const ov = userObj && userObj.permisos ? userObj.permisos[permiso] : undefined;
    if (ov === true) return true;
    if (ov === false) return false;
    const perms = this.permisosRol(role);
    return perms.includes('*') || perms.includes(permiso);
  },

  // ¿El usuario de la sesión tiene este permiso?
  // El rol se toma del usuario en la base de datos, no de la sesión guardada:
  // así un cambio de rol se aplica aunque la sesión aún no se haya refrescado.
  tiene(permiso) {
    const s = this.session();
    if (!s) return false;
    const u = this.getUsers()[s.username];
    if (!u || u.activo === false || u.bloqueadoPorIntentos) return false;
    return this._efectivo(u.role, u, permiso);
  },

  // ¿Un usuario cualquiera tiene este permiso? (pantalla de permisos)
  tieneUsuario(username, permiso) {
    const u = this.getUsers()[username];
    return !!u && u.activo !== false && !u.bloqueadoPorIntentos && this._efectivo(u.role, u, permiso);
  },

  // Acceso a una pantalla/módulo
  can(moduleId) {
    // El detalle de factura se abre desde Historial, Ventas o Panel
    if (moduleId === 'facturaDetail') return ['historial', 'ventas', 'dashboard'].some(m => this.tiene(m));
    return this.tiene(moduleId);
  },

  // Módulos visibles en el menú para el usuario de la sesión
  modulosPermitidos() {
    return MODULES.filter(m => !INTERNAL_MODULES.includes(m.id) && this.can(m.id));
  },

  // Resumen de acceso (lo usa «Mi acceso» y la pantalla de permisos)
  resumenAcceso(username) {
    const users = this.getUsers();
    const u = users[username];
    const role = u ? u.role : null;
    const modulos = [];
    let totalFunciones = 0;
    let permitidas = 0;
    if (u) {
      MODULES.filter(m => !INTERNAL_MODULES.includes(m.id) && !ADMIN_ONLY_MODULES.includes(m.id)).forEach(m => {
        if (!this._efectivo(role, u, m.id)) return;
        const funciones = PERMISOS.filter(p => p.modulo === m.id).map(p => {
          totalFunciones++;
          const puede = this._efectivo(role, u, p.id);
          if (puede) permitidas++;
          return { id: p.id, label: p.label, puede };
        });
        modulos.push({ id: m.id, label: m.label, icon: m.icon, funciones });
      });
    }
    return {
      user: u || null,
      role,
      roleLabel: u ? (ROLE_LABELS[u.role] || u.role) : '',
      modulos,
      totalFunciones,
      permitidas,
      ajustes: u && u.permisos ? Object.keys(u.permisos).length : 0
    };
  },

  isAdmin() {
    const s = this.session();
    if (!s) return false;
    const u = this.getUsers()[s.username];
    return !!u && u.role === ROLES.ADMIN && u.activo !== false && !u.bloqueadoPorIntentos;
  },

  isCajero() {
    const s = this.session();
    return !!s && s.role === ROLES.CAJERO;
  },

  isVendedor() {
    const s = this.session();
    return !!s && s.role === ROLES.VENDEDOR;
  },

  puedeAbrirCaja() { return this.tiene('caja.abrir'); },
  puedeCerrarCaja() { return this.tiene('caja.cerrar'); },

  // ── SINCRONIZACIÓN DE LA SESIÓN ──────────────────────────────────────
  // Compara la sesión con la base de datos. Devuelve si sigue siendo válida
  // y qué cambió, para que la interfaz se reconstruya sola.
  syncSessionDetallado() {
    const s = this.session();
    if (!s) return { ok: true, cambios: false, rolCambiado: false, permisosCambiados: false };
    const u = this.getUsers()[s.username];
    if (!u || u.activo === false || u.bloqueadoPorIntentos) return { ok: false, cambios: false, rolCambiado: false, permisosCambiados: false };

    // Sesión fabricada o con token inválido → cerrar
    if (!this.validarTokenSesion(s)) {
      this._notificarAmenaza(
        `🛡️ <b>Sesión inválida detectada</b>\nUsuario: <code>${s.username || '?'}</code>\nSe forzó el cierre de sesión.`
      );
      return { ok: false, cambios: false, rolCambiado: false, permisosCambiados: false };
    }

    const rolCambiado = u.role !== s.role;
    const v = this.version();
    const permisosCambiados = !rolCambiado && s.permVer !== v;
    const otrosCambios = u.name !== s.name || (u.salarioMensual || 0) !== (s.salarioMensual || 0);
    const tokenViejo = !s._tok;

    if (rolCambiado || permisosCambiados || otrosCambios || tokenViejo) {
      s.role = u.role;
      s.name = u.name;
      s.salarioMensual = u.salarioMensual || 0;
      s.permVer = v;
      s._tok = this._tokenSesion(s.username, u.role, u.password);
      sessionStorage.setItem('mcs_session', JSON.stringify(s));
    }
    return {
      ok: true,
      cambios: rolCambiado || permisosCambiados || otrosCambios,
      rolCambiado,
      permisosCambiados,
      rol: u.role
    };
  },

  // Compatibilidad: true si la sesión sigue siendo válida
  syncSession() {
    return this.syncSessionDetallado().ok;
  },

  // ── CAMBIO DE ROL ────────────────────────────────────────────────────
  // Al cambiar el rol se borran los ajustes individuales del rol anterior.
  // Si no, seguían pesando más que el rol nuevo y el cambio no se aplicaba.
  asignarRol(username, role) {
    const users = this.getUsers();
    const u = users[username];
    if (!u) return { ok: false, msg: 'Usuario no encontrado.' };
    if (!ROLE_LABELS[role]) return { ok: false, msg: 'Selecciona un rol válido.' };
    const anterior = u.role;
    let ajustesLimpiados = 0;
    if (anterior !== role && u.permisos) {
      ajustesLimpiados = Object.keys(u.permisos).length;
      delete u.permisos;
    }
    u.role = role;
    this.saveUsers(users);
    this.bumpVersion();
    const s = this.session();
    if (s && s.username === username) {
      s.role = role;
      s.permVer = this.version();
      sessionStorage.setItem('mcs_session', JSON.stringify(s));
    }
    return { ok: true, anterior, ajustesLimpiados };
  },

  // Quita todos los ajustes individuales: el usuario vuelve a su rol puro
  limpiarAjustes(username) {
    const users = this.getUsers();
    const u = users[username];
    if (!u || !u.permisos) return 0;
    const n = Object.keys(u.permisos).length;
    delete u.permisos;
    this.saveUsers(users);
    this.bumpVersion();
    return n;
  }
};
