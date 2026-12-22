/* =====================================================================
   MÓDULO: HELPERS
   ===================================================================== */

const Helpers = {
  fmt: (n) => 'RD$ ' + (Number(n) || 0).toLocaleString('es-DO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  fmtDate: (iso) => new Date(iso).toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' }),
  fmtDateTime: (iso) => new Date(iso).toLocaleString('es-DO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
  esc: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
  todayISO: () => new Date().toISOString().slice(0, 10),
  // Fecha local (YYYY-MM-DD) sin el corrimiento a UTC (en RD, después de las 8pm UTC ya es "mañana")
  todayLocalISO: () => Helpers.localDateOf(new Date()),
  localDateOf: (v) => {
    const d = v instanceof Date ? v : new Date(v);
    if (isNaN(d)) return '';
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  },
  isToday: (iso) => (iso || '').slice(0, 10) === Helpers.todayISO(),
  // Convierte el valor de un <input type="date"> (YYYY-MM-DD) a ISO string
  // usando el mediodía local, para evitar que el cambio de zona horaria
  // (UTC) recorte la fecha al día anterior al guardarla.
  dateFromInput: (fechaStr) => new Date((fechaStr || Helpers.todayISO()) + 'T12:00:00').toISOString(),
  cap: (s) => s.charAt(0).toUpperCase() + s.slice(1),
  payIcon: (m) => ({ efectivo: '', tarjeta: '', transferencia: '', credito: '' })[m] || '',
  estadoBadge: (estado) => {
    const map = { pagada: 'ok', pendiente: 'warn', credito: 'warn', cancelada: 'danger', pagado: 'ok', anulada: 'danger' };
    return `<span class="badge ${map[estado] || 'navy'}">${estado}</span>`;
  },
  emptyRow: (text, icon) => `<tr class="empty-row"><td colspan="9"><span class="ic">${icon}</span>${text}</td></tr>`,
  uuid: () => Date.now().toString(36) + Math.random().toString(36).substr(2, 5)
};

// =====================================================================
// TOAST
// =====================================================================
const Toast = {
  show: (msg, type = 'ok') => {
    const icons = { ok: '', err: '', warn: '' };
    const wrap = document.getElementById('toastWrap');
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.innerHTML = `<span class="tic">${icons[type] || ''}</span><span class="tt">${Helpers.esc(msg)}</span>`;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.transition = '.3s';
      el.style.opacity = '0';
      el.style.transform = 'translateX(30px)';
      setTimeout(() => el.remove(), 300);
    }, 3200);
  }
};

// =====================================================================
// FILTRO POR FECHA (reutilizable): Desde / Hasta / Hoy / Todas
// Por defecto muestra el día actual. Las filas de la tabla llevan
// data-f (día local), data-m (monto, opcional) y data-p (1 = pendiente).
// El rango elegido se conserva mientras se permanece en la misma pantalla.
// =====================================================================
const DateFilter = {
  _state: {},

  localISO(d) {
    d = d || new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },

  // Día local de una fecha ISO (o 'YYYY-MM-DD' ya sin hora)
  dayOf(fecha) {
    if (!fecha) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return fecha;
    const d = new Date(fecha);
    return isNaN(d) ? '' : DateFilter.localISO(d);
  },

  reset() { this._state = {}; },

  get(id) {
    const hoy = this.localISO();
    return this._state[id] || { desde: hoy, hasta: hoy, pend: true };
  },

  // Atributos para la fila <tr>
  attrs(fecha, monto, pendiente) {
    return `data-f="${DateFilter.dayOf(fecha)}"` +
      (monto !== undefined ? ` data-m="${Number(monto) || 0}"` : '') +
      (pendiente ? ' data-p="1"' : '');
  },

  // Barra de herramientas. conPendientes: casilla "incluir pendientes de otras fechas"
  toolbar(id, conPendientes) {
    const s = DateFilter.get(id);
    const hoy = DateFilter.localISO();
    return `
          <label style="font-size:12px;color:var(--muted);font-weight:600">Desde</label>
          <input type="date" id="${id}Desde" class="select-sm" value="${s.desde}" max="${hoy}" onchange="DateFilter.apply('${id}')">
          <label style="font-size:12px;color:var(--muted);font-weight:600">Hasta</label>
          <input type="date" id="${id}Hasta" class="select-sm" value="${s.hasta}" max="${hoy}" onchange="DateFilter.apply('${id}')">
          <button class="btn btn-outline btn-sm" onclick="DateFilter.setRango('${id}','hoy')">Hoy</button>
          <button class="btn btn-outline btn-sm" onclick="DateFilter.setRango('${id}','todas')">Todas</button>
          ${conPendientes ? `<label style="font-size:12px;color:var(--muted);font-weight:600;display:inline-flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" id="${id}Pend" ${s.pend ? 'checked' : ''} onchange="DateFilter.apply('${id}')"> Incluir pendientes de otras fechas</label>` : ''}`;
  },

  vacioRow(id, cols, msg) {
    return `<tr id="${id}Vacio" style="display:none"><td colspan="${cols}" style="text-align:center;padding:28px;color:var(--muted)">${msg}</td></tr>`;
  },

  setRango(id, tipo) {
    const d = document.getElementById(id + 'Desde');
    const h = document.getElementById(id + 'Hasta');
    if (!d || !h) return;
    d.value = h.value = (tipo === 'hoy') ? DateFilter.localISO() : '';
    DateFilter.apply(id);
  },

  // Aplica el filtro a la tabla #<id>Table y actualiza #<id>Desc
  apply(id) {
    const dEl = document.getElementById(id + 'Desde');
    const hEl = document.getElementById(id + 'Hasta');
    if (!dEl || !hEl) return;
    let desde = dEl.value, hasta = hEl.value;
    if (desde && hasta && desde > hasta) { const t = desde; desde = hasta; hasta = t; }
    const pEl = document.getElementById(id + 'Pend');
    const pend = pEl ? pEl.checked : false;
    DateFilter._state[id] = { desde: dEl.value, hasta: hEl.value, pend: pEl ? pEl.checked : true };

    let n = 0, suma = 0, conMonto = false;
    document.querySelectorAll(`#${id}Table tbody tr[data-f]`).forEach(tr => {
      const f = tr.dataset.f || '';
      const enRango = (!desde || f >= desde) && (!hasta || f <= hasta);
      const ok = enRango || (pend && tr.dataset.p === '1');
      tr.style.display = ok ? '' : 'none';
      if (ok) {
        n++;
        if (tr.dataset.m !== undefined) { conMonto = true; suma += parseFloat(tr.dataset.m) || 0; }
      }
    });
    const vacio = document.getElementById(id + 'Vacio');
    if (vacio) vacio.style.display = n ? 'none' : '';
    const desc = document.getElementById(id + 'Desc');
    if (desc) desc.textContent = `${n} registro(s)` + (conMonto ? ` · Total: ${Helpers.fmt(suma)}` : '');
  }
};

// =====================================================================
// MODAL
// =====================================================================
const Modal = {
  open: (html, wide = false) => {
    const box = document.getElementById('modalBox');
    box.className = 'modal-box' + (wide ? ' wide' : '');
    box.innerHTML = html;
    document.getElementById('modalOverlay').classList.add('show');
  },
  close: () => {
    document.getElementById('modalOverlay').classList.remove('show');
    // Si llegaron cambios de otro dispositivo mientras el modal estaba abierto, ponerse al día
    if (window.App && App._sincPendiente) setTimeout(() => App._procesarSync(), 200);
  },
  confirm: (title, msg, onYes, danger = true) => {
    Modal.open(`
      <div class="modal-body" style="text-align:center;padding-top:28px">
        <div class="confirm-icon" style="${danger ? '' : 'background:var(--teal-light);color:var(--teal-dark)'}">${danger ? '' : ''}</div>
        <h3 style="margin-bottom:8px;font-size:16px;color:var(--navy)">${Helpers.esc(title)}</h3>
        <p style="font-size:13px;color:var(--muted);line-height:1.5">${Helpers.esc(msg)}</p>
      </div>
      <div class="modal-foot" style="justify-content:center">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-teal'}" id="confirmYesBtn">Confirmar</button>
      </div>`);
    document.getElementById('confirmYesBtn').onclick = () => { Modal.close(); onYes(); };
  },
  verifyPin: (callback, contexto) => {
    Modal.open(`
      <div class="modal-head"><h3> Verificación de PIN</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <p style="font-size:13px;color:var(--muted);margin-bottom:14px">Esta acción requiere el <b>PIN de un solo uso</b> del administrador. Una vez usado, ese PIN ya no sirve para otra operación (aunque no haya pasado el minuto).</p>
        <div class="field"><label>PIN</label><input type="password" id="pinInput" placeholder="Ingresa el PIN" maxlength="4" inputmode="numeric"></div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="Modal._verifyPinCheck()">Verificar</button>
      </div>`);
    window._pinCallback = callback;
    window._pinContexto = contexto || 'acción sensible';
  },
  _verifyPinCheck: () => {
    const pin = document.getElementById('pinInput')?.value || '';
    const r = PinService.consume(pin, window._pinContexto || 'acción sensible');
    if (r.ok) {
      Modal.close();
      if (window._pinCallback) window._pinCallback();
    } else {
      Toast.show(r.msg || 'PIN incorrecto.', 'err');
      const input = document.getElementById('pinInput');
      if (input) { input.value = ''; input.focus(); }
    }
  }
};

// =====================================================================
// PIN DE SEGURIDAD (rotatorio + UN SOLO USO)
// Genera un PIN de 4 dígitos que cambia cada minuto. Al usarlo una vez
// (editar factura, anular, confirmar transferencia, etc.) queda
// invalidado hasta el siguiente ciclo. Así, si el admin comparte el PIN,
// solo autoriza UNA operación, no varias en el mismo minuto.
// El registro de uso se guarda en la base (empresa.pinUsados) para que
// no se pueda reutilizar desde otro dispositivo.
// =====================================================================
const PinService = {
  _hash(n) {
    let x = (n ^ 0x9E3779B9) >>> 0;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    return x >>> 0;
  },
  getMinuteSeed() {
    return Math.floor(Date.now() / 60000);
  },
  _pinForSeed(seed) {
    const h = this._hash(seed);
    return String(1000 + (h % 9000));
  },
  getCurrentPin() {
    return this._pinForSeed(this.getMinuteSeed());
  },
  getSecondsRemaining() {
    return 60 - Math.floor((Date.now() / 1000) % 60);
  },

  // Solo se conservan el minuto actual y el anterior (margen de reloj).
  // Todo lo más viejo se borra para no saturar la base de datos.
  _RETENCION_SEEDS: 1,

  _limpiarMapa(usados) {
    const minSeed = this.getMinuteSeed() - this._RETENCION_SEEDS;
    const limpio = {};
    Object.keys(usados || {}).forEach(k => {
      const n = parseInt(k, 10);
      if (!isNaN(n) && n >= minSeed) limpio[k] = usados[k];
    });
    return limpio;
  },

  /** Lee seeds ya consumidos (solo minutos recientes) desde DB + memoria. */
  _getUsados() {
    let usados = {};
    try {
      if (typeof DB !== 'undefined' && DB.get) {
        const empresa = DB.get('empresa') || {};
        if (empresa.pinUsados && typeof empresa.pinUsados === 'object') {
          usados = { ...empresa.pinUsados };
        }
      }
    } catch (e) { /* ignorar */ }
    try {
      const local = JSON.parse(sessionStorage.getItem('mcs_pin_usados') || '{}');
      Object.assign(usados, local);
    } catch (e) { /* ignorar */ }
    return this._limpiarMapa(usados);
  },

  _guardarUsados(usados) {
    const limpio = this._limpiarMapa(usados);
    try {
      if (Object.keys(limpio).length) {
        sessionStorage.setItem('mcs_pin_usados', JSON.stringify(limpio));
      } else {
        sessionStorage.removeItem('mcs_pin_usados');
      }
    } catch (e) { /* ignorar */ }
    try {
      if (typeof DB !== 'undefined' && DB.get && DB.save) {
        const empresa = DB.get('empresa') || {};
        const antes = empresa.pinUsados && typeof empresa.pinUsados === 'object'
          ? Object.keys(empresa.pinUsados).length
          : 0;
        if (Object.keys(limpio).length) {
          empresa.pinUsados = limpio;
        } else {
          // Sin registros vigentes: eliminar la clave para no dejar basura en la DB
          delete empresa.pinUsados;
        }
        const despues = empresa.pinUsados ? Object.keys(empresa.pinUsados).length : 0;
        // Solo escribir si cambió (evita saves innecesarios)
        if (antes !== despues || JSON.stringify(empresa.pinUsados || {}) !== JSON.stringify(limpio)) {
          DB.save('empresa', empresa);
        }
      }
    } catch (e) { /* ignorar */ }
  },

  /**
   * Purga PINs usados viejos (como AuditoriasModule.purgarAntiguos).
   * Solo deja el minuto actual y el anterior. Llamar al arrancar la app.
   */
  purgarUsados() {
    try {
      const usados = this._getUsados();
      this._guardarUsados(usados);
      return Object.keys(usados).length;
    } catch (e) {
      console.warn('[PIN] Purga de usos:', e.message);
      return 0;
    }
  },

  /** ¿El PIN del seed actual (o el mostrado) ya fue consumido? */
  isCurrentUsed() {
    const seed = this.getMinuteSeed();
    const usados = this._getUsados();
    return !!usados[String(seed)];
  },

  /**
   * Valida el PIN y lo consume (un solo uso por ciclo de minuto).
   * Acepta el PIN del minuto actual o del anterior (margen de reloj).
   * @returns {{ ok: boolean, msg?: string }}
   */
  consume(pin, contexto) {
    pin = String(pin || '').trim();
    if (!/^\d{4}$/.test(pin)) {
      return { ok: false, msg: 'Ingresa el PIN de 4 dígitos.' };
    }

    const seed = this.getMinuteSeed();
    const candidatos = [
      { seed, pin: this._pinForSeed(seed) },
      { seed: seed - 1, pin: this._pinForSeed(seed - 1) }
    ];

    const match = candidatos.find(c => c.pin === pin);
    if (!match) {
      return { ok: false, msg: 'PIN incorrecto.' };
    }

    const usados = this._getUsados();
    if (usados[String(match.seed)]) {
      return {
        ok: false,
        msg: 'Este PIN ya fue usado. Pide un PIN nuevo al administrador (espera al siguiente minuto).'
      };
    }

    // Marcar como usado ANTES de ejecutar la acción
    usados[String(match.seed)] = {
      at: new Date().toISOString(),
      contexto: String(contexto || 'acción').slice(0, 80),
      por: (typeof AuthService !== 'undefined' && AuthService.session && AuthService.session())
        ? AuthService.session().username
        : '?'
    };
    this._guardarUsados(usados);

    try {
      if (typeof AuditoriasModule !== 'undefined' && AuditoriasModule.registrar) {
        AuditoriasModule.registrar('PIN de seguridad usado', {
          contexto: contexto || 'acción sensible',
          seed: match.seed
        }, 'auth');
      }
    } catch (e) { /* ignorar */ }

    return { ok: true };
  }
};

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('modalOverlay').addEventListener('click', e => { if (e.target.id === 'modalOverlay') Modal.close(); });
});

// =====================================================================
// CONSTANTES GLOBALES
// =====================================================================
const ROLES = {
  ADMIN: 'admin',
  CAJERO: 'cajero',
  VENDEDOR: 'vendedor',
  INVENTARIO: 'inventario',
  COCINERA: 'cocinera',
  DELIVERY: 'delivery',
  LIMPIEZA: 'limpieza',
  PANTALLA: 'pantalla'
};

const ROLE_LABELS = {
  [ROLES.ADMIN]: 'Administrador',
  [ROLES.CAJERO]: 'Cajero',
  [ROLES.VENDEDOR]: 'Vendedor',
  [ROLES.INVENTARIO]: 'Inventario',
  [ROLES.COCINERA]: 'Cocinera',
  [ROLES.DELIVERY]: 'Delivery',
  [ROLES.LIMPIEZA]: 'Limpieza',
  [ROLES.PANTALLA]: 'Pantalla de cliente'
};

const MODULES = [
  { id: 'dashboard', label: 'Panel principal', icon: '', group: 'General' },
  { id: 'ventas', label: 'Punto de Venta', icon: '', group: 'General' },
  { id: 'pantalla', label: 'Pantalla de clientes', icon: '', group: 'General' },
  { id: 'historial', label: 'Historial de Ventas', icon: '', group: 'General' },
  { id: 'productos', label: 'Productos', icon: '', group: 'Administración' },
  { id: 'clientes', label: 'Clientes', icon: '', group: 'Operaciones' },
  { id: 'creditos', label: 'Créditos', icon: '', group: 'Operaciones' },
  { id: 'abonos', label: 'Abonos', icon: '', group: 'Operaciones' },
  { id: 'pagos', label: 'Pagos', icon: '', group: 'Operaciones' },
  { id: 'cuentas', label: 'Cuentas para Transferencias', icon: '', group: 'Operaciones' },
  { id: 'suplidores', label: 'Pago a Suplidores', icon: '', group: 'Operaciones' },
  { id: 'cuadre', label: 'Cuadre de Caja', icon: '', group: 'Caja' },
  { id: 'cierreCaja', label: 'Cierre de Caja', icon: '', group: 'Caja' },
  { id: 'gastos', label: 'Pago de Servicio', icon: '', group: 'Administración' },
  { id: 'nomina', label: 'Pago a Empleados', icon: '', group: 'Administración' },
  { id: 'recordatorios', label: 'Pagos Programados', icon: '', group: 'Administración' },
  { id: 'empleados', label: 'Empleados', icon: '', group: 'Administración' },
  { id: 'roi', label: 'ROI / Rentabilidad', icon: '', group: 'Administración' },
  { id: 'prestamos', label: 'Préstamos', icon: '', group: 'Administración' },
  { id: 'saldo', label: 'Saldo del Negocio', icon: '', group: 'Administración' },
  { id: 'auditorias', label: 'Auditorías', icon: '', group: 'Administración' },
  { id: 'roles', label: 'Roles y Usuarios', icon: '', group: 'Administración' },
  { id: 'facturaDetail', label: 'Detalle de Factura', icon: '', group: 'General' },
  { id: 'configuracion', label: 'Configuración', icon: '', group: 'Administración' },
  { id: 'cotizacion', label: 'Cotización', icon: '', group: 'Operaciones' },
];

// Módulos que SOLO el administrador puede usar: la gestión de roles y permisos no se delega
// (si no, alguien podría darse a sí mismo control total).
const ADMIN_ONLY_MODULES = ['roles'];

// Permisos que NUNCA se pueden delegar (evitan que alguien se dé a sí mismo control total).
const PERMISOS_SOLO_ADMIN = ['configuracion.promoverAdmin', 'configuracion.seguridad'];

// Vistas internas: no van en el menú ni en la matriz.
const INTERNAL_MODULES = ['facturaDetail'];

// =====================================================================
// CATÁLOGO DE PERMISOS POR FUNCIÓN
// Cada módulo tiene un permiso de acceso (su id en MODULES) y, además, estas
// funciones sueltas que el administrador puede dar o quitar por ROL
// (Roles y Usuarios → matriz) o por USUARIO (permitir / denegar individual).
//   heredaDe: módulos cuyos roles reciben la función automáticamente la primera
//             vez (para que nada deje de funcionar). [] = solo el admin al inicio.
//   sensible: se marca con ⚠ en la matriz.
// =====================================================================
const PERMISOS = [
  // Historial / Facturas / Panel
  { id: 'ventas.verTodas',     modulo: 'historial', label: 'Ver las ventas de TODOS los usuarios (Panel e Historial)', heredaDe: [] },
  { id: 'facturas.editar',     modulo: 'historial', label: 'Editar facturas', heredaDe: ['historial', 'ventas'] },
  { id: 'facturas.anular',     modulo: 'historial', label: 'Anular facturas', heredaDe: ['historial', 'ventas'] },
  { id: 'facturas.borrar',     modulo: 'historial', label: 'Borrar facturas definitivamente', heredaDe: [], sensible: true },
  { id: 'facturas.anteriores', modulo: 'historial', label: 'Editar/anular facturas de días anteriores', heredaDe: [] },
  { id: 'facturas.sinPin',     modulo: 'historial', label: 'Editar/anular sin pedir el PIN del administrador', heredaDe: [], sensible: true },
  // Caja
  { id: 'caja.abrir',  modulo: 'cierreCaja', label: 'Abrir caja',  heredaDe: ['cierreCaja'] },
  { id: 'caja.cerrar', modulo: 'cierreCaja', label: 'Cerrar caja', heredaDe: ['cierreCaja'] },
  // Pantalla del cliente
  { id: 'ventas.platosDelDia', modulo: 'ventas', label: 'Elegir los platos del día que se destacan en la pantalla del cliente', heredaDe: ['ventas', 'productos'] },
  // Productos
  { id: 'productos.guardar',    modulo: 'productos', label: 'Crear, editar y activar/desactivar productos', heredaDe: ['productos'] },
  { id: 'productos.eliminar',   modulo: 'productos', label: 'Eliminar productos', heredaDe: ['productos'] },
  { id: 'productos.repararIds', modulo: 'productos', label: 'Reparar IDs duplicados', heredaDe: [] },
  // Clientes
  { id: 'clientes.guardar',  modulo: 'clientes', label: 'Crear y editar clientes', heredaDe: ['clientes'] },
  { id: 'clientes.eliminar', modulo: 'clientes', label: 'Eliminar clientes', heredaDe: ['clientes'] },
  // Créditos
  { id: 'creditos.abonar', modulo: 'creditos', label: 'Registrar abonos a créditos', heredaDe: ['creditos'] },
  // Cuentas
  { id: 'cuentas.gestionar', modulo: 'cuentas', label: 'Crear, editar, activar y eliminar cuentas de transferencia', heredaDe: [] },
  // Suplidores
  { id: 'suplidores.guardar',       modulo: 'suplidores', label: 'Crear y editar suplidores y sus facturas', heredaDe: ['suplidores'] },
  { id: 'suplidores.pagar',         modulo: 'suplidores', label: 'Pagar facturas de suplidores', heredaDe: ['suplidores'] },
  { id: 'suplidores.eliminar',      modulo: 'suplidores', label: 'Eliminar facturas de suplidores', heredaDe: ['suplidores'] },
  { id: 'suplidores.editarPagadas', modulo: 'suplidores', label: 'Editar o eliminar facturas de suplidores ya pagadas', heredaDe: [], sensible: true },
  // Pago de servicio
  { id: 'gastos.verTodos', modulo: 'gastos', label: 'Ver los pagos de servicio de TODOS los usuarios', heredaDe: [] },
  // Préstamos
  { id: 'prestamos.registrar', modulo: 'prestamos', label: 'Registrar préstamos', heredaDe: ['prestamos'] },
  { id: 'prestamos.pagar',     modulo: 'prestamos', label: 'Pagar / abonar préstamos', heredaDe: ['prestamos'] },
  // Cotización
  { id: 'cotizacion.eliminar', modulo: 'cotizacion', label: 'Eliminar cotizaciones del historial', heredaDe: ['cotizacion'] },
  { id: 'cotizacion.limpiar',  modulo: 'cotizacion', label: 'Limpiar todo el historial de cotizaciones', heredaDe: ['cotizacion'] },
  // Auditorías
  { id: 'auditorias.limpiar', modulo: 'auditorias', label: 'Limpiar el historial de auditorías', heredaDe: [], sensible: true },
  // Empleados
  { id: 'empleados.crear',       modulo: 'empleados', label: 'Crear empleados', heredaDe: [] },
  { id: 'empleados.editar',      modulo: 'empleados', label: 'Editar empleados (nombre, salario, contraseña, rol)', heredaDe: [], sensible: true },
  { id: 'empleados.deshabilitar', modulo: 'empleados', label: 'Deshabilitar / habilitar empleados', heredaDe: [] },
  { id: 'empleados.eliminar',    modulo: 'empleados', label: 'Eliminar empleados', heredaDe: [], sensible: true },
  // Configuración
  { id: 'configuracion.empresa',    modulo: 'configuracion', label: 'Editar datos de la empresa', heredaDe: [] },
  { id: 'configuracion.cotizacion', modulo: 'configuracion', label: 'Configurar el descuento de cotizaciones', heredaDe: [] },
  { id: 'configuracion.delivery',   modulo: 'configuracion', label: 'Configurar el precio del delivery', heredaDe: [] },
  { id: 'configuracion.categorias', modulo: 'configuracion', label: 'Gestionar categorías de productos', heredaDe: [] },
  { id: 'configuracion.password',   modulo: 'configuracion', label: 'Cambiar la contraseña de otros usuarios', heredaDe: [], sensible: true },
  { id: 'configuracion.respaldo',   modulo: 'configuracion', label: 'Descargar respaldo de datos', heredaDe: [], sensible: true },
  { id: 'configuracion.restaurar',  modulo: 'configuracion', label: 'Restaurar respaldo (reemplaza TODOS los datos)', heredaDe: [], sensible: true }
];

const DENOMINACIONES = [
  { id: 'b2000', label: 'Billetes de 2000', val: 2000 },
  { id: 'b1000', label: 'Billetes de 1000', val: 1000 },
  { id: 'b500', label: 'Billetes de 500', val: 500 },
  { id: 'b200', label: 'Billetes de 200', val: 200 },
  { id: 'b100', label: 'Billetes de 100', val: 100 },
  { id: 'b50', label: 'Billetes de 50', val: 50 },
  { id: 'm25', label: 'Monedas de 25', val: 25 },
  { id: 'm10', label: 'Monedas de 10', val: 10 },
  { id: 'm5', label: 'Monedas de 5', val: 5 },
  { id: 'm1', label: 'Monedas de 1', val: 1 },
];

// =====================================================================
// ROLES: permisos por defecto y descripción de cada rol
// Los permisos por defecto son los que recibe un rol la primera vez.
// Después el administrador los ajusta en «Roles y Usuarios».
// =====================================================================
const ROLES_DEFAULT = {
  admin:      ['*'],
  cajero:     ['dashboard','ventas','historial','clientes','creditos','abonos','pagos','cuentas','suplidores','cuadre','cierreCaja'],
  vendedor:   ['dashboard','ventas','historial','clientes','creditos','abonos','cuentas','suplidores','cuadre','cierreCaja'],
  inventario: ['dashboard','productos'],
  cocinera:   ['dashboard'],
  delivery:   ['dashboard'],
  limpieza:   ['dashboard'],
  pantalla:   ['pantalla']
};

const ROLE_META = {
  admin:      { icon: '🛡️', desc: 'Control total del sistema. Siempre tiene todos los permisos.' },
  cajero:     { icon: '💳', desc: 'Cobra, abre y cierra caja, gestiona créditos y abonos.' },
  vendedor:   { icon: '🧾', desc: 'Vende, consulta el historial y registra clientes.' },
  inventario: { icon: '📦', desc: 'Mantiene los productos y las categorías al día.' },
  cocinera:   { icon: '🍳', desc: 'Consulta el panel y apoya en el punto de venta.' },
  delivery:   { icon: '🛵', desc: 'Consulta pedidos y entregas.' },
  limpieza:   { icon: '🧹', desc: 'Acceso básico al panel.' },
  pantalla:   { icon: '📺', desc: 'Monitor para el cliente: cinta de precios, su pedido, la devuelta, los platos del día y el top 3. La sesión no se cierra sola.' }
};
