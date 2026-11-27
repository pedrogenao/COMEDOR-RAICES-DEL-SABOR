/* =====================================================================
   MÓDULO: APP
   ===================================================================== */

const App = {
  db: null,
  route: 'dashboard',
  isAdmin: false,

  async init() {
    await DB.init();
    this.db = DB;
    this.isAdmin = AuthService.isAdmin();

    // Auditoría: conservar solo los últimos 7 días
    try { AuditoriasModule.purgarAntiguos(); } catch (e) { console.warn('Purga auditoría:', e.message); }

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
      if (pinBadge && this.isAdmin) pinBadge.textContent = ' ' + PinService.getCurrentPin();
    }, 1000);

    // Si el usuario de la sesión fue eliminado, se cierra; si cambió su rol, se actualiza
    if (AuthService.session() && !AuthService.syncSession()) AuthService.logout();
    // Convierte a hash las contraseñas antiguas (si hay sesión de admin activa)
    if (AuthService.isAdmin()) AuthService.migrarPasswords().catch(() => {});

    const s = AuthService.session();
    if (s) {
      this.boot();
    } else {
      AuthModule.showLogin();
    }
    this._registrarIdsVistos();
    this.updateCajaStatus();
  },

  boot() {
    document.getElementById('authScreen').style.display = 'none';
    document.getElementById('appShell').classList.add('show');

    const s = AuthService.session();
    this.isAdmin = s.role === ROLES.ADMIN;

    document.getElementById('sideAvatar').textContent = (s.name || '?').charAt(0).toUpperCase();
    document.getElementById('sideUserName').textContent = s.name;
    document.getElementById('sideUserRole').textContent = ROLE_LABELS[s.role] || s.role;

    const pinBadge = document.getElementById('adminPinBadge');
    if (pinBadge) {
      pinBadge.classList.toggle('hidden', !this.isAdmin);
      if (this.isAdmin) pinBadge.textContent = ' ' + PinService.getCurrentPin();
    }

    Router.renderNav();
    const allowed = MODULES.filter(m => !INTERNAL_MODULES.includes(m.id) && AuthService.can(m.id));
    Router.go(allowed[0] ? allowed[0].id : 'dashboard');
    this.updateCajaStatus();
  },

  refresh() {
    // Reconstruir menú por si cambiaron permisos/roles en esta sesión
    if (AuthService.session() && !AuthService.syncSession()) {
      Toast.show('Tu usuario fue eliminado. Cerrando sesión.', 'warn');
      AuthModule.logout();
      return;
    }
    // El rol pudo cambiar: actualizar cabecera, etiqueta de rol y PIN de admin
    const s = AuthService.session();
    if (s) {
      this.isAdmin = s.role === ROLES.ADMIN;
      const nm = document.getElementById('sideUserName');
      const rl = document.getElementById('sideUserRole');
      if (nm) nm.textContent = s.name;
      if (rl) rl.textContent = ROLE_LABELS[s.role] || s.role;
      const pinBadge = document.getElementById('adminPinBadge');
      if (pinBadge) pinBadge.classList.toggle('hidden', !this.isAdmin);
    }
    if (typeof Router.renderNav === 'function') Router.renderNav();
    if (!AuthService.can(Router.currentRoute)) {
      const allowed = MODULES.find(m => !INTERNAL_MODULES.includes(m.id) && AuthService.can(m.id));
      if (allowed) { Router.go(allowed.id); return; }
    }
    Router.go(Router.currentRoute);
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

    const keys = [...this._sincKeys];
    this._sincKeys.clear();
    this._sincPendiente = false;

    try { this._anunciarNuevos(keys); } catch (e) { console.warn('Aviso de cambios:', e.message); }

    // Cambió quién puede qué (roles / usuarios): reconstruir menú y permisos
    if (keys.some(k => k === 'roles' || k === 'usuarios' || k === 'empleados')) {
      this.refresh();
      this.updateCajaStatus();
      return;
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
        <p style="font-size:13px;color:var(--muted);margin-bottom:14px">Este PIN se requiere para editar o anular ventas. Cambia automáticamente cada minuto — compártelo solo cuando sea necesario.</p>
        <div id="adminPinValue" style="font-size:42px;font-weight:800;letter-spacing:6px;color:var(--navy);background:#f8fafc;padding:18px;border-radius:10px;margin-bottom:10px"></div>
        <div style="font-size:12px;color:var(--muted)">Nuevo PIN en <b id="adminPinCountdown"></b></div>
      </div>
      <div class="modal-foot"><button class="btn btn-outline" onclick="Modal.close()">Cerrar</button></div>`);
    if (this._pinTimer) clearInterval(this._pinTimer);
    const update = () => {
      const v = document.getElementById('adminPinValue');
      const c = document.getElementById('adminPinCountdown');
      if (!v) { clearInterval(App._pinTimer); return; }
      v.textContent = PinService.getCurrentPin();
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