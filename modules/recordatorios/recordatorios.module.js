/* =====================================================================
   MÓDULO: PAGOS PROGRAMADOS + ALERTA DE VENCIMIENTOS
   ---------------------------------------------------------------------
   El administrador registra los pagos que se repiten (servicios,
   suplidores, empleados) con su fecha de pago. Cuando faltan 3 días o
   menos —o ya venció— los usuarios elegidos por el administrador ven un
   aviso discreto en la esquina con lo que toca pagar. Al marcar «Pagado» la
   alerta desaparece y el pago se programa para el siguiente período.

   Colección: DB.get('recordatorios') → [{
     id, tipo: 'servicio' | 'suplidor' | 'empleado',
     nombre, monto, notas,
     frecuencia: 'mensual' | 'quincenal' | 'semanal' | 'unica',
     proximoPago: 'YYYY-MM-DD',   // fecha del próximo vencimiento
     activo: true,
     pagos: [{ fecha, vencia, monto, por }]   // historial (últimos 24)
   }]
   ===================================================================== */

const RecordatoriosModule = {
  DIAS_AVISO: 3,                 // días de anticipación para avisar

  TIPOS: {
    servicio: { label: 'Servicio',  color: 'srv' },
    suplidor: { label: 'Suplidor',  color: 'sup' },
    empleado: { label: 'Empleado',  color: 'emp' }
  },
  FRECUENCIAS: {
    mensual:   'Cada mes',
    quincenal: 'Quincenal (2 veces al mes)',
    semanal:   'Cada semana',
    unica:     'Una sola vez'
  },

  // ── FECHAS (todo en hora local, sin desfases por zona horaria) ───────
  _iso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  },
  _hoy() { return this._iso(new Date()); },
  _parse(iso) {
    const [y, m, d] = String(iso).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  },
  _finMes(y, m) { return new Date(y, m + 1, 0).getDate(); },
  // Días que faltan para la fecha (negativo = ya venció)
  _diff(iso) {
    const a = this._parse(this._hoy()), b = this._parse(iso);
    return Math.round((b - a) / 86400000);
  },
  _fechaCorta(iso) {
    return this._parse(iso).toLocaleDateString('es-DO', { weekday: 'short', day: '2-digit', month: 'short' }).replace('.', '');
  },
  _fechaLarga(iso) {
    return this._parse(iso).toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '');
  },

  // Siguiente vencimiento DESPUÉS de la fecha dada, según la frecuencia
  _siguiente(item, desdeISO) {
    const d = this._parse(desdeISO);
    const dia = this._parse(item.proximoPago || desdeISO).getDate();
    const frec = item.frecuencia;
    if (frec === 'semanal') { d.setDate(d.getDate() + 7); return this._iso(d); }
    if (frec === 'mensual') {
      const y = d.getFullYear(), m = d.getMonth() + 1;
      const base = new Date(y, m, 1);
      const diaOk = Math.min(item.diaBase || dia, this._finMes(base.getFullYear(), base.getMonth()));
      return this._iso(new Date(base.getFullYear(), base.getMonth(), diaOk));
    }
    if (frec === 'quincenal') {
      const a = item.diaBase || dia;
      const dias = a <= 15 ? [a, a + 15] : [a - 15, a];
      for (let k = 0; k < 3; k++) {
        const base = new Date(d.getFullYear(), d.getMonth() + k, 1);
        const fin = this._finMes(base.getFullYear(), base.getMonth());
        for (const x of dias) {
          const c = new Date(base.getFullYear(), base.getMonth(), Math.min(x, fin));
          if (this._iso(c) > desdeISO) return this._iso(c);
        }
      }
    }
    return null;   // «una sola vez»
  },

  // ── DATOS ────────────────────────────────────────────────────────────
  lista() { const l = DB.get('recordatorios'); return Array.isArray(l) ? l : []; },

  // Estado de un pago: 'vencido' | 'hoy' | 'proximo' | 'programado' | 'inactivo'
  estado(item) {
    if (!item.activo || !item.proximoPago) return 'inactivo';
    const d = this._diff(item.proximoPago);
    if (d < 0) return 'vencido';
    if (d === 0) return 'hoy';
    if (d <= this.DIAS_AVISO) return 'proximo';
    return 'programado';
  },

  // Lo que debe aparecer en la alerta: vencidos + hoy + próximos 3 días
  pendientes() {
    return this.lista()
      .filter(r => ['vencido', 'hoy', 'proximo'].includes(this.estado(r)))
      .sort((a, b) => a.proximoPago.localeCompare(b.proximoPago));
  },

  _cuando(item) {
    const d = this._diff(item.proximoPago);
    if (d < 0) return d === -1 ? 'Venció ayer' : 'Venció hace ' + (-d) + ' días';
    if (d === 0) return 'Vence hoy';
    if (d === 1) return 'Vence mañana';
    return 'Vence en ' + d + ' días';
  },

  // ── QUIÉN VE LA ALERTA (lo decide el administrador) ──────────────────
  // Se guarda en cada usuario: alertaPagos === false → no le aparece.
  // Sin ese dato (usuarios existentes o nuevos) la alerta sí aparece.
  veAlerta(u) { return !!u && u.alertaPagos !== false; },

  _veAlertaSesion() {
    const s = AuthService.session();
    return !!s && this.veAlerta(AuthService.getUsers()[s.username]);
  },

  // Usuarios activos que pueden recibir la alerta (el monitor del cliente nunca la muestra)
  _destinatarios() {
    const users = AuthService.getUsers();
    return Object.keys(users)
      .filter(k => users[k] && users[k].activo !== false && !(typeof ROLES !== 'undefined' && ROLES.PANTALLA && users[k].role === ROLES.PANTALLA))
      .map(k => ({ username: k, u: users[k] }))
      .sort((a, b) => String(a.u.name).localeCompare(String(b.u.name)));
  },

  formDestinatarios() {
    if (!AuthService.isAdmin()) return Toast.show('Solo el administrador puede elegir quién ve la alerta.', 'err');
    const e = Helpers.esc;
    Modal.open(`
      <div class="modal-head"><h3>Quién ve la alerta de pagos</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <p style="font-size:12.5px;color:var(--muted);margin-bottom:10px">Marca los usuarios a quienes les aparecerá en pantalla.</p>
        <div class="toolbar" style="margin-bottom:10px">
          <button class="btn btn-outline btn-sm" type="button" onclick="RecordatoriosModule.marcarTodos(true)">Marcar todos</button>
          <button class="btn btn-outline btn-sm" type="button" onclick="RecordatoriosModule.marcarTodos(false)">Quitar todos</button>
        </div>
        <div id="pgDest">
          ${this._destinatarios().map(({ username, u }) => `
            <label style="display:flex;align-items:center;gap:10px;padding:8px 0;cursor:pointer">
              <input type="checkbox" data-user="${e(username)}" ${this.veAlerta(u) ? 'checked' : ''} style="width:18px;height:18px;flex:none;margin:0">
              <span><b>${e(u.name)}</b> <span style="font-size:11.5px;color:var(--muted)">${e(ROLE_LABELS[u.role] || u.role)} · ${e(username)}</span></span>
            </label>`).join('')}
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="RecordatoriosModule.guardarDestinatarios()">Guardar</button>
      </div>`);
  },

  marcarTodos(valor) {
    document.querySelectorAll('#pgDest input[data-user]').forEach(c => { c.checked = valor; });
  },

  guardarDestinatarios() {
    if (!AuthService.isAdmin()) return;
    const users = AuthService.getUsers();
    const elegidos = [];
    document.querySelectorAll('#pgDest input[data-user]').forEach(c => {
      const u = users[c.dataset.user];
      if (!u) return;
      u.alertaPagos = c.checked;
      if (c.checked) elegidos.push(c.dataset.user);
    });
    AuthService.saveUsers(users);
    try { AuditoriasModule.registrar('Destinatarios de la alerta de pagos actualizados', { usuarios: elegidos.join(', ') || 'ninguno' }, 'recordatorios'); } catch (e) { /* ignorar */ }
    Modal.close();
    Toast.show('Guardado. La alerta le aparecerá a ' + elegidos.length + ' usuario(s).');
    this.actualizar();
  },

  // ── PÁGINA DE ADMINISTRACIÓN ─────────────────────────────────────────
  _filtro: 'todos',

  render() {
    if (!AuthService.can('recordatorios')) {
      return `<div class="panel"><div class="panel-body" style="text-align:center;padding:40px;color:var(--muted)">No tienes permiso para acceder a este módulo.</div></div>`;
    }
    const todos = this.lista();
    const activos = todos.filter(r => r.activo);
    const pend = this.pendientes();
    const vencidos = pend.filter(r => this.estado(r) === 'vencido');
    const totalPend = pend.reduce((a, r) => a + (Number(r.monto) || 0), 0);
    const mesActual = this._hoy().slice(0, 7);
    const pagadoMes = todos.reduce((a, r) => a + (r.pagos || []).filter(p => String(p.fecha).slice(0, 7) === mesActual).reduce((s, p) => s + (Number(p.monto) || 0), 0), 0);

    const filas = this._filasOrdenadas().filter(r => this._filtro === 'todos' || r.tipo === this._filtro);
    const chip = (id, txt) => `<button class="btn btn-sm ${this._filtro === id ? 'btn-teal' : 'btn-outline'}" onclick="RecordatoriosModule.setFiltro('${id}')">${txt}</button>`;

    return `
    <div class="kpis">
      <div class="kpi warn"><div class="label">Por pagar (próx. ${this.DIAS_AVISO} días)</div><div class="value">${pend.length}</div><div class="sub">${Helpers.fmt(totalPend)} en total</div></div>
      <div class="kpi danger"><div class="label">Vencidos</div><div class="value">${vencidos.length}</div><div class="sub">${vencidos.length ? 'Requieren atención' : 'Todo al día'}</div></div>
      <div class="kpi navy"><div class="label">Pagos programados</div><div class="value">${activos.length}</div><div class="sub">${todos.length - activos.length} finalizado(s)/pausado(s)</div></div>
      <div class="kpi ok"><div class="label">Pagado este mes</div><div class="value">${Helpers.fmt(pagadoMes)}</div><div class="sub">Según lo marcado como pagado</div></div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>Pagos programados</h3>
          <div class="desc">Servicios, suplidores y empleados. Se avisa a los usuarios elegidos ${this.DIAS_AVISO} días antes de la fecha de pago.</div>
        </div>
        <div class="toolbar">
          ${chip('todos', 'Todos')}${chip('servicio', 'Servicios')}${chip('suplidor', 'Suplidores')}${chip('empleado', 'Empleados')}
          ${AuthService.isAdmin() ? '<button class="btn btn-outline btn-sm" onclick="RecordatoriosModule.formDestinatarios()">Quién ve la alerta</button>' : ''}
          <button class="btn btn-teal btn-sm" onclick="RecordatoriosModule.form()">+ Nuevo pago</button>
        </div>
      </div>
      <div class="panel-body flush table-wrap">
        <table>
          <thead><tr><th>Tipo</th><th>Pago a</th><th>Monto</th><th>Frecuencia</th><th>Próximo pago</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            ${filas.length ? filas.map(r => this._fila(r)).join('') :
              `<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--muted)">Aún no hay pagos programados${this._filtro !== 'todos' ? ' en esta categoría' : ''}. Usa «+ Nuevo pago» para agregar el primero.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>`;
  },

  _filasOrdenadas() {
    const peso = { vencido: 0, hoy: 1, proximo: 2, programado: 3, inactivo: 4 };
    return this.lista().slice().sort((a, b) => {
      const pa = peso[this.estado(a)], pb = peso[this.estado(b)];
      if (pa !== pb) return pa - pb;
      return String(a.proximoPago || '9').localeCompare(String(b.proximoPago || '9'));
    });
  },

  _fila(r) {
    const e = this.estado(r);
    const t = this.TIPOS[r.tipo] || { label: r.tipo, color: 'srv' };
    const badge = {
      vencido:    '<span class="badge danger">Vencido</span>',
      hoy:        '<span class="badge warn">Vence hoy</span>',
      proximo:    '<span class="badge warn">Próximo</span>',
      programado: '<span class="badge ok">Programado</span>',
      inactivo:   '<span class="badge">Pagado / finalizado</span>'
    }[e];
    const sub = (e === 'inactivo' || !r.proximoPago) ? '' : `<div style="font-size:11px;color:var(--muted)">${Helpers.esc(this._cuando(r))}</div>`;
    const ult = (r.pagos || []).slice(-1)[0];
    return `<tr>
      <td><span class="pg-tipo ${t.color}">${Helpers.esc(t.label)}</span></td>
      <td><b>${Helpers.esc(r.nombre)}</b>${r.notas ? `<div style="font-size:11px;color:var(--muted)">${Helpers.esc(r.notas)}</div>` : ''}${ult ? `<div style="font-size:11px;color:var(--muted)">Último pago: ${Helpers.esc(this._fechaLarga(String(ult.fecha).slice(0, 10)))}</div>` : ''}</td>
      <td>${r.monto ? Helpers.fmt(r.monto) : '<span style="color:var(--muted)">—</span>'}</td>
      <td>${Helpers.esc(this.FRECUENCIAS[r.frecuencia] || '')}</td>
      <td>${r.proximoPago ? Helpers.esc(this._fechaCorta(r.proximoPago)) : '—'}${sub}</td>
      <td>${badge}</td>
      <td style="white-space:nowrap;text-align:right">
        ${r.activo ? `<button class="btn btn-teal btn-sm" onclick="RecordatoriosModule.pagar('${r.id}')">Marcar pagado</button>` : ''}
        <button class="btn btn-outline btn-sm" onclick="RecordatoriosModule.form('${r.id}')">Editar</button>
        <button class="btn btn-outline btn-sm" onclick="RecordatoriosModule.eliminar('${r.id}')" title="Eliminar">✕</button>
      </td>
    </tr>`;
  },

  setFiltro(f) { this._filtro = f; Router.repaint(); },

  // ── FORMULARIO ───────────────────────────────────────────────────────
  _sugerencias(tipo) {
    if (tipo === 'suplidor') {
      return (DB.get('proveedores') || []).map(p => ({ nombre: p.nombre, monto: 0 }));
    }
    if (tipo === 'empleado') {
      const us = DB.get('usuarios') || {};
      return Object.keys(us).map(k => us[k]).filter(u => u && u.activo !== false && (u.salarioMensual || 0) > 0)
        .map(u => ({ nombre: u.name, monto: Number(u.salarioMensual) || 0 }));
    }
    return [{ nombre: 'Luz' }, { nombre: 'Agua' }, { nombre: 'Internet' }, { nombre: 'Teléfono' }, { nombre: 'Alquiler' }, { nombre: 'Gas' }].map(x => ({ ...x, monto: 0 }));
  },

  cambiaTipo() {
    const tipo = document.getElementById('pgTipo').value;
    const dl = document.getElementById('pgSug');
    if (dl) dl.innerHTML = this._sugerencias(tipo).map(s => `<option value="${Helpers.esc(s.nombre)}">`).join('');
  },

  // Si el nombre coincide con un empleado, propone su salario
  cambiaNombre() {
    const tipo = document.getElementById('pgTipo').value;
    const n = document.getElementById('pgNombre').value.trim().toLowerCase();
    const m = document.getElementById('pgMonto');
    if (!m || m.value) return;
    const s = this._sugerencias(tipo).find(x => String(x.nombre).toLowerCase() === n);
    if (s && s.monto) m.value = s.monto;
  },

  form(id) {
    if (!AuthService.can('recordatorios')) return Toast.show('No tienes permiso para administrar pagos programados.', 'err');
    const r = id ? this.lista().find(x => x.id === id) : null;
    const v = r || { tipo: 'servicio', nombre: '', monto: '', frecuencia: 'mensual', proximoPago: this._hoy(), notas: '' };
    const opt = (obj, sel) => Object.keys(obj).map(k => `<option value="${k}" ${k === sel ? 'selected' : ''}>${Helpers.esc(typeof obj[k] === 'string' ? obj[k] : obj[k].label)}</option>`).join('');
    Modal.open(`
      <div class="modal-head"><h3>${r ? 'Editar pago programado' : 'Nuevo pago programado'}</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div class="field"><label>Tipo de pago</label>
          <select id="pgTipo" onchange="RecordatoriosModule.cambiaTipo()">${opt(this.TIPOS, v.tipo)}</select></div>
        <div class="field"><label>Pago a <span style="color:var(--danger)">*</span></label>
          <input id="pgNombre" list="pgSug" value="${Helpers.esc(v.nombre)}" placeholder="Ej: Luz, Distribuidora Pérez, María Gómez" oninput="RecordatoriosModule.cambiaNombre()" maxlength="80" autocomplete="off">
          <datalist id="pgSug">${this._sugerencias(v.tipo).map(s => `<option value="${Helpers.esc(s.nombre)}">`).join('')}</datalist></div>
        <div class="field"><label>Monto estimado (opcional)</label>
          <input type="number" id="pgMonto" min="0" step="0.01" value="${v.monto || ''}" placeholder="0.00"></div>
        <div class="field"><label>Frecuencia</label>
          <select id="pgFrec">${opt(this.FRECUENCIAS, v.frecuencia)}</select></div>
        <div class="field"><label>Fecha del próximo pago <span style="color:var(--danger)">*</span></label>
          <input type="date" id="pgFecha" value="${v.proximoPago || ''}"></div>
        <div class="field"><label>Nota (opcional)</label>
          <input id="pgNotas" value="${Helpers.esc(v.notas || '')}" placeholder="Ej: contrato 4455, pagar en banco" maxlength="120"></div>
        <div style="font-size:11.5px;color:var(--muted)">Se mostrará una alerta a los usuarios elegidos desde ${this.DIAS_AVISO} días antes de esta fecha, hasta que se marque como pagado.</div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="RecordatoriosModule.guardar('${r ? r.id : ''}')">Guardar</button>
      </div>`);
  },

  guardar(id) {
    if (!AuthService.can('recordatorios')) return;
    const nombre = document.getElementById('pgNombre').value.trim();
    const tipo = document.getElementById('pgTipo').value;
    const monto = parseFloat(document.getElementById('pgMonto').value) || 0;
    const frecuencia = document.getElementById('pgFrec').value;
    const fecha = document.getElementById('pgFecha').value;
    const notas = document.getElementById('pgNotas').value.trim();
    if (!nombre) return Toast.show('Indica a quién se le paga.', 'err');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return Toast.show('Elige la fecha del próximo pago.', 'err');

    const lista = this.lista();
    const dia = this._parse(fecha).getDate();
    if (id) {
      const r = lista.find(x => x.id === id);
      if (!r) return;
      Object.assign(r, { tipo, nombre, monto, frecuencia, proximoPago: fecha, notas, diaBase: dia, activo: true });
    } else {
      lista.push({
        id: 'pg' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        tipo, nombre, monto, frecuencia, proximoPago: fecha, notas, diaBase: dia,
        activo: true, pagos: [], creado: new Date().toISOString()
      });
    }
    DB.save('recordatorios', lista);
    Modal.close();
    Toast.show(id ? 'Pago programado actualizado.' : 'Pago programado creado.');
    try { AuditoriasModule.registrar(id ? 'Pago programado editado' : 'Pago programado creado', { nombre, tipo, frecuencia, proximoPago: fecha }, 'recordatorios'); } catch (e) { /* ignorar */ }
    App.refresh();
    this.actualizar();
  },

  eliminar(id) {
    if (!AuthService.can('recordatorios')) return;
    const r = this.lista().find(x => x.id === id);
    if (!r) return;
    Modal.confirm('Eliminar pago programado', `Se eliminará «${r.nombre}» y su historial de avisos. No afecta pagos ya registrados en otros módulos.`, () => {
      DB.save('recordatorios', this.lista().filter(x => x.id !== id));
      try { AuditoriasModule.registrar('Pago programado eliminado', { nombre: r.nombre, tipo: r.tipo }, 'recordatorios'); } catch (e) { /* ignorar */ }
      Toast.show('Pago programado eliminado.');
      App.refresh();
      this.actualizar();
    });
  },

  // ── MARCAR COMO PAGADO (quita la alerta) ─────────────────────────────
  // Lo puede hacer cualquier usuario que vea la alerta: queda registrado quién y cuándo.
  marcarPagado(id) {
    const lista = this.lista();
    const r = lista.find(x => x.id === id);
    if (!r || !r.activo) return false;
    const s = AuthService.session();
    r.pagos = (r.pagos || []).concat([{
      fecha: new Date().toISOString(), vencia: r.proximoPago,
      monto: Number(r.monto) || 0, por: s ? (s.name || s.username) : 'sistema'
    }]).slice(-24);

    let sig = this._siguiente(r, r.proximoPago);
    // Si se pagó muy atrasado, salta a la próxima fecha que aún no ha pasado
    let guard = 0;
    while (sig && this._diff(sig) < 0 && guard++ < 60) sig = this._siguiente(r, sig);
    if (sig) { r.proximoPago = sig; }
    else { r.activo = false; }        // «una sola vez»: queda como finalizado

    DB.save('recordatorios', lista);
    try { AuditoriasModule.registrar('Pago programado marcado como pagado', { nombre: r.nombre, tipo: r.tipo, vencia: r.pagos[r.pagos.length - 1].vencia, proximo: sig || '—' }, 'recordatorios'); } catch (e) { /* ignorar */ }
    return true;
  },

  pagar(id) {      // desde la página de administración
    const r = this.lista().find(x => x.id === id);
    if (!r) return;
    Modal.confirm('Marcar como pagado', `¿Confirmas que ya se pagó «${r.nombre}»? La alerta se quitará y se programará el siguiente pago.`, () => {
      if (this.marcarPagado(id)) { Toast.show('Pago registrado. Alerta retirada.'); App.refresh(); this.actualizar(); }
    }, false);
  },

  // ═════════════════════════════════════════════════════════════════════
  //  ALERTA EN PANTALLA (solo usuarios elegidos por el administrador)
  //  · Tarjeta compacta en la esquina, sin fondo oscuro ni bloquear nada.
  //  · Se puede minimizar a una campana con contador; no reaparece sola.
  // ═════════════════════════════════════════════════════════════════════
  _min: false,           // minimizada por el usuario en esta sesión
  _confirmando: null,    // id que espera el segundo toque de «Pagado»
  _confTimer: null,
  _visto: new Set(),     // pendientes ya mostrados (para avisar sutilmente si aparece uno nuevo)
  _timer: null,
  _diaActual: '',

  iniciar() {
    this._min = false;
    this._confirmando = null;
    this._visto = new Set();
    this._diaActual = this._hoy();
    this._asegurarDOM();
    this.actualizar();
    if (this._timer) clearInterval(this._timer);
    // Cada minuto: si cambió el día, recalcula los avisos
    this._timer = setInterval(() => {
      if (!AuthService.session()) return;
      if (this._hoy() !== this._diaActual) { this._diaActual = this._hoy(); this._visto = new Set(); }
      this.actualizar();
    }, 60000);
    if (!this._vis) {
      this._vis = true;
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && AuthService.session()) this.actualizar(); });
    }
  },

  detener() {
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
    const c = document.getElementById('pgAlerta'); if (c) c.remove();
    const b = document.getElementById('pgBell'); if (b) b.remove();
  },

  _asegurarDOM() {
    if (!document.getElementById('pgAlerta')) {
      const c = document.createElement('aside');
      c.id = 'pgAlerta';
      c.className = 'pg-alerta';
      c.setAttribute('role', 'region');
      c.setAttribute('aria-label', 'Pagos próximos a vencer');
      c.hidden = true;
      document.body.appendChild(c);
    }
    if (!document.getElementById('pgBell')) {
      const right = document.querySelector('.topbar-right');
      if (right) {
        const b = document.createElement('button');
        b.id = 'pgBell';
        b.type = 'button';
        b.className = 'pg-bell';
        b.hidden = true;
        b.setAttribute('aria-label', 'Pagos próximos');
        b.onclick = () => RecordatoriosModule.abrir();
        right.insertBefore(b, right.firstChild);
      }
    }
  },

  abrir() { this._min = false; this.actualizar(); },
  minimizar() { this._min = true; this.actualizar(); },

  actualizar() {
    if (!AuthService.session()) return;
    this._asegurarDOM();
    const card = document.getElementById('pgAlerta');
    const bell = document.getElementById('pgBell');
    if (!card) return;

    const pend = this.pendientes();
    const hayNuevo = pend.some(r => !this._visto.has(r.id + '|' + r.proximoPago));

    if (!pend.length || !this._veAlertaSesion()) {
      card.hidden = true; card.innerHTML = '';
      if (bell) bell.hidden = true;
      return;
    }

    const vencidos = pend.filter(r => this.estado(r) === 'vencido').length;
    if (bell) {
      bell.hidden = false;
      bell.classList.toggle('urgente', vencidos > 0);
      bell.classList.toggle('nuevo', this._min && hayNuevo);
      bell.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.500 7.500 2.500 7.500h-17S6 15 6 9z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg><span class="n">${pend.length}</span>`;
      bell.title = pend.length + ' pago(s) por atender';
    }

    if (this._min) { card.hidden = true; return; }
    pend.forEach(r => this._visto.add(r.id + '|' + r.proximoPago));

    const total = pend.reduce((a, r) => a + (Number(r.monto) || 0), 0);
    const puedeVer = AuthService.can('recordatorios');
    const e = Helpers.esc;
    card.hidden = false;
    card.innerHTML = `
      <div class="pg-head">
        <div class="pg-title">
          <b>Pagos por atender</b>
          <span>${pend.length} ${pend.length === 1 ? 'pendiente' : 'pendientes'}${total ? ' · ' + e(Helpers.fmt(total)) : ''}</span>
        </div>
        <button class="pg-x" type="button" onclick="RecordatoriosModule.minimizar()" title="Minimizar" aria-label="Minimizar aviso">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
        </button>
      </div>
      <ul class="pg-list">
        ${pend.map(r => {
          const est = this.estado(r);
          const t = this.TIPOS[r.tipo] || { label: '', color: 'srv' };
          const conf = this._confirmando === r.id;
          return `<li class="pg-item ${est}">
            <div class="pg-main">
              <div class="pg-line1"><span class="pg-tipo ${t.color}">${e(t.label)}</span><b class="pg-nombre">${e(r.nombre)}</b></div>
              <div class="pg-line2"><span class="pg-cuando">${e(this._cuando(r))}</span><span class="pg-sep">·</span><span>${e(this._fechaCorta(r.proximoPago))}</span>${r.monto ? `<span class="pg-sep">·</span><span class="pg-monto">${e(Helpers.fmt(r.monto))}</span>` : ''}</div>
              ${r.notas ? `<div class="pg-nota">${e(r.notas)}</div>` : ''}
            </div>
            <button class="pg-pagar ${conf ? 'conf' : ''}" type="button" onclick="RecordatoriosModule.pagarDesdeAlerta('${r.id}')">${conf ? '¿Seguro?' : 'Pagado'}</button>
          </li>`;
        }).join('')}
      </ul>
      ${puedeVer ? `<div class="pg-foot"><button type="button" onclick="RecordatoriosModule.irAdministrar()">Administrar pagos programados →</button></div>` : ''}`;
  },

  // Dos toques para evitar marcar por error: «Pagado» → «¿Seguro?»
  pagarDesdeAlerta(id) {
    if (this._confirmando === id) {
      clearTimeout(this._confTimer);
      this._confirmando = null;
      const r = this.lista().find(x => x.id === id);
      if (this.marcarPagado(id)) {
        Toast.show('Pago registrado' + (r ? ' · ' + r.nombre : '') + '.');
        this.actualizar();
        if (Router.currentRoute === 'recordatorios') Router.repaint();
      }
      return;
    }
    this._confirmando = id;
    clearTimeout(this._confTimer);
    this._confTimer = setTimeout(() => { this._confirmando = null; this.actualizar(); }, 4000);
    this.actualizar();
  },

  irAdministrar() { this._min = true; this.actualizar(); Router.go('recordatorios'); }
};

window.RecordatoriosModule = RecordatoriosModule;
