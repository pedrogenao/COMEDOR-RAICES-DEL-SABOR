/* =====================================================================
   MÓDULO: APP
   ===================================================================== */

const App = {
  db: null,
  route: 'dashboard',
  isAdmin: false,

  // Minutos sin tocar la pantalla antes de cerrar la sesión (0 = desactivado)
  _IDLE_MIN: 30,
  _ultimaActividad: Date.now(),

  async init() {
    this.db = DB;
    this.isAdmin = false;

    setInterval(() => {
      const c = document.getElementById('clockNow');
      if (c) c.textContent = new Date().toLocaleString('es-DO', {
        weekday: 'long',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      });
      const pinBadge = document.getElementById('adminPinBadge');
      if (pinBadge && this.isAdmin) {
        const usado = PinService.isCurrentUsed && PinService.isCurrentUsed();
        pinBadge.textContent = usado
          ? 'PIN ' + PinService.getCurrentPin() + ' (usado)'
          : 'PIN ' + PinService.getCurrentPin();
      }
    }, 1000);

    // Vigila que el rol y los permisos de esta sesión sigan siendo los de la base de datos
    this._iniciarVigilanciaPermisos();
    this._iniciarInactividad();
    this.aplicarBranding();                       // logo y nombre guardados de la última sesión

    Security.restaurarPantalla();                 // el monitor del cliente recupera su sesión tras apagar/recargar

    // Los datos del negocio solo se cargan con una sesión que el SERVIDOR confirme.
    const hayLocal = !!AuthService.session();
    const valida = hayLocal ? await Security.validar() : false;   // true | false | 'offline'
    if (!valida) {
      Security.limpiar();
      DB.limpiarSesion();
      AuthModule.showLogin();
      return;
    }

    await DB.init();
    if (!DB._ready) return;                       // sesión inválida: ya se mostró la pantalla de acceso

    // Si el usuario de la sesión fue eliminado o cambió su rol, se corrige
    if (!AuthService.syncSession()) { await AuthService.logout(); AuthModule.showLogin(); return; }
    await this.afterLogin();
  },

  // Se ejecuta cuando hay sesión válida y los datos ya cargaron (al abrir la app o al iniciar sesión)
  async afterLogin() {
    this._ultimaActividad = Date.now();
    this.isAdmin = AuthService.isAdmin();
    // Auditoría: conservar solo los últimos 7 días
    try { AuditoriasModule.purgarAntiguos(); } catch (e) { console.warn('Purga auditoría:', e.message); }
    // PINs usados: solo minuto actual y anterior (no saturar la DB)
    try { if (typeof PinService !== 'undefined' && PinService.purgarUsados) PinService.purgarUsados(); } catch (e) { console.warn('Purga PIN:', e.message); }
    if (this.isAdmin) { AuthService.migrarPasswords().catch(() => {}); DB.subirRolesPendientes(); }
    this._registrarIdsVistos();
    this.boot();
  },

  // ¿Esta sesión es la del monitor del cliente? (rol «Pantalla de cliente»)
  esPantalla() {
    const s = AuthService.session();
    return !!s && s.role === ROLES.PANTALLA;
  },

  // El monitor del cliente se queda encendido todo el día: sin menús, sin avisos internos
  _aplicarModoPantalla() {
    document.body.classList.toggle('modo-pantalla', this.esPantalla());
  },

  // Cierra la sesión si no hay actividad (por si alguien deja la caja abierta y se va)
  _iniciarInactividad() {
    if (this._idleOn) return;
    this._idleOn = true;
    const marca = () => { this._ultimaActividad = Date.now(); };
    ['click', 'keydown', 'touchstart', 'mousemove', 'scroll'].forEach(ev => window.addEventListener(ev, marca, { passive: true }));
    setInterval(() => {
      if (!this._IDLE_MIN || !AuthService.session()) return;
      if (this.esPantalla() || Router.currentRoute === 'pantalla') return;   // el monitor no se cierra por inactividad
      if (Date.now() - this._ultimaActividad > this._IDLE_MIN * 60000) {
        Toast.show('Sesión cerrada por inactividad.', 'warn');
        AuthModule.logout();
      }
    }, 30000);
  },

  aplicarBranding() {
    try {
      // Con la base cerrada, la pantalla de acceso usa la copia local (solo nombre y logo, nada sensible)
      let empresa = {};
      if (typeof DB !== 'undefined' && DB._ready) {
        empresa = DB.get('empresa') || {};
        try { localStorage.setItem('mcs_branding', JSON.stringify({ nombre: empresa.nombre || '', logo: empresa.logo || '' })); } catch (e) { /* ignorar */ }
      } else {
        try { empresa = JSON.parse(localStorage.getItem('mcs_branding') || '{}'); } catch (e) { empresa = {}; }
      }
      const nombre = (empresa.nombre || 'Cibao Sur').trim();
      const logo = empresa.logo || '';

      const mark = document.querySelector('.side-brand .mark');
      const brandB = document.querySelector('.side-brand .txt b');
      if (brandB) brandB.textContent = nombre;
      if (mark) {
        if (logo) {
          mark.innerHTML = `<img src="${logo}" alt="" style="width:100%;height:100%;object-fit:contain;border-radius:inherit">`;
          mark.style.background = '#fff';
          mark.style.padding = '2px';
        } else {
          mark.textContent = nombre.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'MC';
          mark.style.background = '';
          mark.style.padding = '';
        }
      }

      const brandMark = document.querySelector('.auth-card .brand-mark');
      const brandH1 = document.querySelector('.auth-card .brand h1');
      if (brandH1) brandH1.innerHTML = (typeof Helpers !== 'undefined' ? Helpers.esc(nombre) : nombre);
      if (brandMark) {
        if (logo) {
          brandMark.innerHTML = `<img src="${logo}" alt="" style="width:100%;height:100%;object-fit:contain;border-radius:inherit">`;
          brandMark.style.background = '#fff';
        } else {
          brandMark.textContent = nombre.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'MC';
          brandMark.style.background = '';
        }
      }

      if (nombre) document.title = nombre + ' · Sistema de Gestión';
    } catch (e) {
      console.warn('[Branding]', e.message);
    }
  },

  boot() {
    document.getElementById('authScreen').style.display = 'none';
    document.getElementById('appShell').classList.add('show');
    this.aplicarBranding();

    const s = AuthService.session();
    this.isAdmin = s.role === ROLES.ADMIN;
    this._aplicarModoPantalla();

    const inicial = (s.name || '?').charAt(0).toUpperCase();
    document.getElementById('sideAvatar').textContent = inicial;
    document.getElementById('sideUserName').textContent = s.name;
    document.getElementById('sideUserRole').textContent = ROLE_LABELS[s.role] || s.role;
    const topAv = document.getElementById('topAvatar');
    if (topAv) { topAv.textContent = inicial; topAv.title = s.name + ' · Ver mi acceso'; }

    const pinBadge = document.getElementById('adminPinBadge');
    if (pinBadge) {
      pinBadge.classList.toggle('hidden', !this.isAdmin);
      if (this.isAdmin) pinBadge.textContent = 'PIN ' + PinService.getCurrentPin();
    }

    Router.renderNav();
    // Aviso de pagos próximos (servicios, suplidores, empleados) para los usuarios que elija el administrador
    // (no en el monitor del cliente: son datos internos del negocio)
    if (!this.esPantalla()) {
      try { RecordatoriosModule.iniciar(); } catch (e) { console.warn('Pagos programados:', e.message); }
    }
    const allowed = MODULES.filter(m => !INTERNAL_MODULES.includes(m.id) && AuthService.can(m.id));
    if (!allowed.length) { this.sinAcceso(); return; }
    Router.go(allowed[0].id);
    this.updateCajaStatus();
  },

  refresh() {
    // Reconstruir menú por si cambiaron permisos/roles en esta sesión
    if (AuthService.session()) {
      const info = AuthService.syncSessionDetallado();
      if (!info.ok) {
        Toast.show('Tu usuario fue eliminado o deshabilitado. Cerrando sesión.', 'warn');
        AuthModule.logout();
        return;
      }
      if (info.rolCambiado) Toast.show('Tu rol cambió a ' + (ROLE_LABELS[info.rol] || info.rol) + '. Menú actualizado.');
      else if (info.permisosCambiados) Toast.show('Tus permisos se actualizaron.');
    }
    // El rol pudo cambiar: actualizar cabecera, etiqueta de rol y PIN de admin
    const s = AuthService.session();
    if (s) {
      this.isAdmin = s.role === ROLES.ADMIN;
      this._aplicarModoPantalla();
      const nm = document.getElementById('sideUserName');
      const rl = document.getElementById('sideUserRole');
      if (nm) nm.textContent = s.name;
      if (rl) rl.textContent = ROLE_LABELS[s.role] || s.role;
      const topAv = document.getElementById('topAvatar');
      if (topAv) { topAv.textContent = (s.name || '?').charAt(0).toUpperCase(); topAv.title = s.name + ' · Ver mi acceso'; }
      const pinBadge = document.getElementById('adminPinBadge');
      if (pinBadge) pinBadge.classList.toggle('hidden', !this.isAdmin);
    }
    if (typeof Router.renderNav === 'function') Router.renderNav();
    if (!AuthService.can(Router.currentRoute)) {
      const allowed = MODULES.find(m => !INTERNAL_MODULES.includes(m.id) && AuthService.can(m.id));
      if (allowed) { Router.go(allowed.id); return; }
      this.sinAcceso();
      return;
    }
    Router.go(Router.currentRoute);
  },

  // ── VIGILANCIA DE PERMISOS ───────────────────────────────────────────
  // Cada 15 s, y al volver a la pestaña, se compara la sesión con la base
  // de datos. Si el rol, el nombre o los permisos cambiaron, se reconstruye
  // el menú y la pantalla sin pedirle al usuario que recargue.
  _iniciarVigilanciaPermisos() {
    if (this._permTimer) clearInterval(this._permTimer);
    const revisar = () => { if (AuthService.session()) this._revisarAcceso(); };
    this._permTimer = setInterval(revisar, 15000);
    if (!this._permFocus) {
      this._permFocus = true;
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') revisar(); });
      window.addEventListener('focus', revisar);
      window.addEventListener('online', revisar);
    }
  },

  // Revisa si el rol o los permisos de esta sesión cambiaron. Solo repinta
  // cuando hay un cambio real, para no interrumpir lo que el usuario esté haciendo.
  _revisarAcceso() {
    const info = AuthService.syncSessionDetallado();
    if (!info.ok) {
      Toast.show('Tu usuario fue eliminado o deshabilitado. Cerrando sesión.', 'warn');
      AuthModule.logout();
      return;
    }
    if (!info.cambios) return;
    if (info.rolCambiado) Toast.show('Tu rol cambió a ' + (ROLE_LABELS[info.rol] || info.rol) + '. Menú actualizado.');
    else if (info.permisosCambiados) Toast.show('Tus permisos se actualizaron.');
    this.refresh();
  },

  // Pantalla para quien no tiene ningún módulo asignado
  sinAcceso() {
    const s = AuthService.session();
    const rol = s ? (ROLE_LABELS[s.role] || s.role) : '—';
    document.getElementById('pageTitle').textContent = 'Sin acceso';
    document.getElementById('pageCrumb').textContent = 'Permisos';
    document.getElementById('content').innerHTML = `
      <div class="no-access">
        <div class="no-access-ic">🔒</div>
        <h3>Tu cuenta no tiene módulos asignados</h3>
        <p>Hola ${Helpers.esc(s ? s.name : '')}, tu rol actual es <b>${Helpers.esc(rol)}</b>.
        Pídele al administrador que te asigne acceso a los módulos que necesitas.</p>
        <button class="btn btn-outline" onclick="App.logout()">Cerrar sesión</button>
      </div>`;
    if (typeof Router.renderNav === 'function') Router.renderNav();
  },

  // «Mi acceso»: lo que este usuario puede ver y hacer, en claro
  showMiAcceso() {
    const s = AuthService.session();
    if (!s) return;
    const r = AuthService.resumenAcceso(s.username);
    const bloques = r.modulos.map(m => `
      <div class="acc-mod-mini">
        <div class="head">
          <span class="name">${Helpers.esc(m.label)}</span>
          <span class="badge ${m.funciones.length ? 'teal' : 'ok'}">${m.funciones.length ? m.funciones.length + ' función(es)' : 'Solo consultar'}</span>
        </div>
        ${m.funciones.length ? '<ul>' + m.funciones.map(f => '<li class="' + (f.puede ? 'si' : 'no') + '"><span>' + (f.puede ? '✓' : '✕') + '</span> ' + Helpers.esc(f.label) + '</li>').join('') + '</ul>' : ''}
      </div>`).join('');
    Modal.open(`
      <div class="modal-head"><h3>Mi acceso</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div class="acc-head">
          <div class="av">${(s.name || '?').charAt(0).toUpperCase()}</div>
          <div class="acc-who"><b>${Helpers.esc(s.name)}</b><span class="badge navy">${Helpers.esc(ROLE_LABELS[s.role] || s.role)}</span></div>
        </div>
        <p class="acc-resumen">${r.modulos.length} módulo(s) · ${r.permitidas} de ${r.totalFunciones} funciones habilitadas</p>
        <div class="acc-lista">${bloques || '<p class="acc-vacio">Sin módulos asignados.</p>'}</div>
      </div>
      <div class="modal-foot"><button class="btn btn-outline" onclick="Modal.close()">Cerrar</button></div>`, true);
  },

  // ── TIEMPO REAL ──────────────────────────────────────────────────────
  // DB llama aquí cuando OTRO dispositivo/pestaña guardó datos. Agrupa los
  // cambios (120 ms), avisa de ventas/pagos nuevos y repinta la pantalla actual
  // sin moverte de sitio. Si estás en medio de algo (modal abierto, editando una
  // factura, carrito en curso) espera y se pone al día apenas termines.
  _sincKeys: new Set(),
  _sincTimer: null,
  _sincPendiente: false,
  _sincReintento: null,
  _idsVistos: {},

  // colección → cómo se anuncia un registro nuevo
  _AVISOS: {
    facturas:         { etq: 'Nueva venta',            ref: r => r.numero || ('#' + r.id), monto: r => r.total, omitir: r => r.estado === 'anulada' },
    gastos:           { etq: 'Pago de servicio',       ref: r => r.concepto || r.categoria || '', monto: r => r.monto },
    pagosNomina:      { etq: 'Pago a empleado',        ref: r => r.empleadoNombre || r.nombre || r.concepto || '', monto: r => r.monto },
    pagosSuplidores:  { etq: 'Pago a suplidor',        ref: r => r.proveedorNombre || r.suplidorNombre || r.concepto || '', monto: r => r.monto },
    abonos:           { etq: 'Nuevo abono',            ref: r => r.clienteNombre || '', monto: r => r.monto },
    pagosPrestamos:   { etq: 'Pago de préstamo',       ref: r => r.concepto || '', monto: r => r.monto }
  },

  _registrarIdsVistos() {
    Object.keys(this._AVISOS).forEach(k => {
      const col = DB.get(k);
      this._idsVistos[k] = new Set(Array.isArray(col) ? col.map(r => r && r.id) : []);
    });
  },

  _anunciarNuevos(keys) {
    if (this.esPantalla()) {            // el cliente no debe ver pagos a suplidores, nómina, etc.
      this._registrarIdsVistos();
      return;
    }
    let mostrados = 0;
    keys.forEach(k => {
      const cfg = this._AVISOS[k];
      if (!cfg) return;
      const col = DB.get(k);
      if (!Array.isArray(col)) return;
      const vistos = this._idsVistos[k] || (this._idsVistos[k] = new Set());
      col.forEach(r => {
        if (!r || r.id === undefined || vistos.has(r.id)) return;
        vistos.add(r.id);
        if (!AuthService.session() || (cfg.omitir && cfg.omitir(r)) || mostrados >= 3) return;
        const ref = cfg.ref(r);
        const m = cfg.monto(r);
        Toast.show(`${cfg.etq}${ref ? ' · ' + ref : ''}${m ? ' · ' + Helpers.fmt(m) : ''}`);
        mostrados++;
      });
    });
  },

  onDataSynced(keys) {
    (keys || []).forEach(k => this._sincKeys.add(k));
    if (this._sincTimer) clearTimeout(this._sincTimer);
    this._sincTimer = setTimeout(() => this._procesarSync(), 120);
  },

  _sincBloqueada() {
    if (document.getElementById('modalOverlay')?.classList.contains('show')) return true;
    if (typeof FacturaDetailModule !== 'undefined' && FacturaDetailModule._modoEdicion) return true;
    return false;
  },

  _procesarSync() {
    if (!AuthService.session()) { this._sincKeys.clear(); return; }
    if (!this._sincKeys.size) { this._sincPendiente = false; return; }

    if (this._sincBloqueada()) {
      // No interrumpir: reintenta cada 1.5 s y también al cerrar el modal
      this._sincPendiente = true;
      if (!this._sincReintento) {
        this._sincReintento = setInterval(() => {
          if (!this._sincBloqueada()) { clearInterval(this._sincReintento); this._sincReintento = null; this._procesarSync(); }
        }, 1500);
      }
      return;
    }
    if (this._sincReintento) { clearInterval(this._sincReintento); this._sincReintento = null; }

    let keys = [...this._sincKeys];
    this._sincKeys.clear();
    this._sincPendiente = false;

    // Monitor del cliente: se actualiza por partes (sin repintar todo, para que la cinta no salte)
    if (Router.currentRoute === 'pantalla' && typeof PantallaModule !== 'undefined') {
      if (keys.some(k => k === 'roles' || k === 'usuarios')) { this.refresh(); return; }
      try { this._anunciarNuevos(keys); } catch (e) { /* ignorar */ }
      PantallaModule.actualizar();
      return;
    }
    // El estado de la pantalla del cliente solo le importa al monitor
    keys = keys.filter(k => k !== 'pantallaCliente');
    if (!keys.length) return;

    try { this._anunciarNuevos(keys); } catch (e) { console.warn('Aviso de cambios:', e.message); }
    if (keys.includes('recordatorios') || keys.includes('proveedores') || keys.includes('usuarios')) { try { RecordatoriosModule.actualizar(); } catch (e) { /* ignorar */ } }

    // Cambió quién puede qué (roles / usuarios): reconstruir menú y permisos
    if (keys.some(k => k === 'roles' || k === 'usuarios' || k === 'empleados')) {
      this.refresh();
      this.updateCajaStatus();
      return;
    }

    // La versión de permisos vive en «empresa»: si cambió, se reconstruye el acceso
    if (keys.includes('empresa')) {
      const s = AuthService.session();
      if (s && s.permVer !== AuthService.version()) {
        this._revisarAcceso();
        this.updateCajaStatus();
        return;
      }
    }

    // Armando una venta: no tocar el carrito, solo la lista de productos
    if (Router.currentRoute === 'ventas' && typeof VentasModule !== 'undefined' && VentasModule.cart && VentasModule.cart.length) {
      if (typeof VentasModule.renderProdList === 'function') VentasModule.renderProdList();
      this.updateCajaStatus();
      return;
    }

    Router.repaint();
    this.updateCajaStatus();
  },

  save() {
    // DB.saveAll() eliminado — el debounce de 3s agrupa las escrituras
  },

  updateCajaStatus() {
    const el = document.getElementById('cajaStatus');
    if (!el) return;
    const caja = CajaService.getEstado();
    if (caja.abierta) {
      el.textContent = ' Caja Abierta';
      el.style.background = '#e6f7ef';
      el.style.color = '#1c9d63';
    } else {
      el.textContent = ' Caja Cerrada';
      el.style.background = '#fdecec';
      el.style.color = '#d23f3f';
    }
  },

  isCajaAbierta() {
    const caja = CajaService.getEstado();
    return caja.abierta;
  },

  requiereCajaAbierta() {
    if (!this.isCajaAbierta()) {
      Toast.show('La caja debe estar abierta para realizar esta operación.', 'warn');
      return false;
    }
    return true;
  },

  soloAdmin() {
    if (!this.isAdmin) {
      Toast.show('Esta función es solo para administradores.', 'err');
      return false;
    }
    return true;
  },

  showAdminPin() {
    if (!this.isAdmin) return;
    Modal.open(`
      <div class="modal-head"><h3> PIN de seguridad</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body" style="text-align:center">
        <p style="font-size:13px;color:var(--muted);margin-bottom:14px">
          PIN de <b>un solo uso</b> para editar o anular ventas y confirmar transferencias.
          Cambia cada minuto. Si ya se usó en este minuto, espera el siguiente.
        </p>
        <div id="adminPinValue" style="font-size:42px;font-weight:800;letter-spacing:6px;color:var(--navy);background:#f8fafc;padding:18px;border-radius:10px;margin-bottom:10px"></div>
        <div id="adminPinEstado" style="font-size:13px;font-weight:600;margin-bottom:8px"></div>
        <div style="font-size:12px;color:var(--muted)">Siguiente PIN en <b id="adminPinCountdown"></b></div>
      </div>
      <div class="modal-foot"><button class="btn btn-outline" onclick="Modal.close()">Cerrar</button></div>`);
    if (this._pinTimer) clearInterval(this._pinTimer);
    const update = () => {
      const v = document.getElementById('adminPinValue');
      const c = document.getElementById('adminPinCountdown');
      const e = document.getElementById('adminPinEstado');
      if (!v) { clearInterval(App._pinTimer); return; }
      const usado = PinService.isCurrentUsed && PinService.isCurrentUsed();
      v.textContent = PinService.getCurrentPin();
      v.style.opacity = usado ? '0.45' : '1';
      v.style.textDecoration = usado ? 'line-through' : 'none';
      if (e) {
        e.textContent = usado
          ? 'Ya usado — no sirve para otra operación'
          : 'Disponible — un solo uso';
        e.style.color = usado ? 'var(--danger, #b91c1c)' : 'var(--ok, #15803d)';
      }
      if (c) c.textContent = PinService.getSecondsRemaining() + 's';
    };
    update();
    this._pinTimer = setInterval(update, 1000);
  },

  login() { AuthModule.login(); },
  register() { AuthModule.register(); },
  showRegister() { AuthModule.showRegister(); },
  showLogin() { AuthModule.showLogin(); },
  logout() { AuthModule.logout(); },
  go(route) { Router.go(route); }
};

document.addEventListener('DOMContentLoaded', () => App.init());

window.App = App;
window.VentasModule = VentasModule;
window.CajaModule = CajaModule;
window.EmpleadosModule = EmpleadosModule;
window.Modal = Modal;
window.Toast = Toast;
window.Helpers = Helpers;