/* =====================================================================
   MÓDULO: CREDITOS - Gestión de créditos
   VERSIÓN MEJORADA - Requiere caja abierta para registrar abonos
   MEJORA: Filtro por UNA sola fecha (por defecto: hoy), sin rango
   MEJORA: KPI "Total pagado" + filtro por cliente
   ===================================================================== */

const CreditosModule = {
  // Fecha local (YYYY-MM-DD) para no desfasar el día por zona horaria
  _localISO(d) {
    d = d || new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  },

  // Filtro de una sola fecha (por defecto hoy). '' = todas.
  _filtroFecha() {
    if (!DateFilter) return { fecha: this._localISO(), cliente: 'todos' };
    if (!DateFilter._state) DateFilter._state = {};
    let f = DateFilter._state.cre || { fecha: this._localISO(), cliente: 'todos' };
    // Migrar formato viejo { desde, hasta } → { fecha, cliente }
    if (f.desde !== undefined || f.hasta !== undefined) {
      f = { fecha: this._localISO(), cliente: 'todos' };
      DateFilter._state.cre = f;
    }
    if (f.fecha === undefined) f.fecha = this._localISO();
    if (f.cliente === undefined) f.cliente = 'todos';
    DateFilter._state.cre = f;
    return f;
  },

  render() {
    const list = [...DB.get('creditos')].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

    // Totales (siempre sobre TODOS los créditos, sin importar el filtro)
    const pendiente = list.filter(c => c.estado !== 'pagado').reduce((a, c) => a + c.saldo, 0);
    const pagado    = list.filter(c => c.estado === 'pagado').reduce((a, c) => a + c.monto, 0);

    // Lista única de clientes con créditos (para el select)
    const clientesUnicos = [...new Set(list.map(c => c.clienteNombre))].sort();

    const hoy = this._localISO();
    const filtro = this._filtroFecha();

    return `
    <div class="kpis">
      <div class="kpi warn"><div class="label">Saldo pendiente</div><div class="value">${Helpers.fmt(pendiente)}</div></div>
      <div class="kpi ok"><div class="label">Total pagado</div><div class="value">${Helpers.fmt(pagado)}</div></div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>Créditos a clientes</h3>
          <div class="desc" id="creDesc"></div>
        </div>
        <div class="toolbar">
          <label style="font-size:12px;color:var(--muted);font-weight:600">Fecha</label>
          <input type="date" id="creFecha" class="select-sm" value="${filtro.fecha || hoy}" max="${hoy}" onchange="CreditosModule.filterCred()">
          <label style="font-size:12px;color:var(--muted);font-weight:600">Cliente</label>
          <select id="creCliente" class="select-sm" onchange="CreditosModule.filterCred()" style="max-width:200px">
            <option value="todos" ${filtro.cliente === 'todos' ? 'selected' : ''}>Todos</option>
            ${clientesUnicos.map(cn => `<option value="${Helpers.esc(cn)}" ${filtro.cliente === cn ? 'selected' : ''}>${Helpers.esc(cn)}</option>`).join('')}
          </select>
          <button class="btn btn-outline btn-sm" onclick="CreditosModule.setRango('hoy')">Hoy</button>
          <button class="btn btn-outline btn-sm" onclick="CreditosModule.setRango('todas')">Todas</button>
        </div>
      </div>
      <div class="panel-body flush table-wrap">
        <table id="creTable">
          <thead>
            <tr>
              <th>Factura</th>
              <th>Cliente</th>
              <th>Fecha</th>
              <th>Monto</th>
              <th>Saldo</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${list.length ? list.map(c => this._rowCredito(c)).join('') : ''}
            <tr id="creVacio" style="display:none">
              <td colspan="7" style="text-align:center;padding:28px;color:var(--muted)">
                No hay créditos con esos filtros.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>`;
  },

  _rowCredito(c) {
    const f = this._localISO(new Date(c.fecha));
    const q = Helpers.esc((c.facturaNumero + ' ' + c.clienteNombre).toLowerCase());
    const clienteEsc = Helpers.esc((c.clienteNombre || '').toLowerCase());
    return `<tr data-q="${q}" data-f="${f}" data-cliente="${clienteEsc}">
      <td><b>${c.facturaNumero}</b></td>
      <td>${Helpers.esc(c.clienteNombre)}</td>
      <td>${Helpers.fmtDateTime(c.fecha)}</td>
      <td>${Helpers.fmt(c.monto)}</td>
      <td>${Helpers.fmt(c.saldo)}</td>
      <td>${Helpers.estadoBadge(c.estado)}</td>
      <td>${c.estado !== 'pagado'
        ? `<button class="btn btn-ok btn-sm" onclick="CreditosModule.abonarCredito(${c.id})">+ Abonar</button>`
        : '—'}</td>
    </tr>`;
  },

  setRango(tipo) {
    const input = document.getElementById('creFecha');
    if (!input) return;
    input.value = tipo === 'hoy' ? this._localISO() : '';
    this.filterCred();
  },

  filterCred() {
    const fecha = document.getElementById('creFecha')?.value || '';
    const cliente = document.getElementById('creCliente')?.value || 'todos';

    if (DateFilter && DateFilter._state) {
      DateFilter._state.cre = { fecha, cliente };
    }

    let visibles = 0;
    document.querySelectorAll('#creTable tbody tr[data-q]').forEach(tr => {
      const f = tr.dataset.f || '';
      const c = (tr.dataset.cliente || '').toLowerCase();
      const okFecha = !fecha || f === fecha;
      const okCliente = cliente === 'todos' || c === cliente.toLowerCase();
      const ver = okFecha && okCliente;
      tr.style.display = ver ? '' : 'none';
      if (ver) visibles++;
    });

    const vacio = document.getElementById('creVacio');
    if (vacio) vacio.style.display = visibles ? 'none' : '';

    const desc = document.getElementById('creDesc');
    if (desc) {
      const txtFecha = fecha ? Helpers.fmtDate(fecha) : 'todas las fechas';
      const txtCliente = cliente !== 'todos' ? ` · ${cliente}` : '';
      desc.textContent = visibles
        ? `${visibles} crédito(s) en ${txtFecha}${txtCliente}`
        : `Sin créditos en ${txtFecha}${txtCliente}`;
    }
  },

  // =====================================================================
  // VERIFICAR CAJA ANTES DE ABONAR
  // =====================================================================
  verificarCaja() {
    const caja = CajaService.getEstado();
    if (!caja.abierta) {
      Modal.open(`
        <div class="modal-head"><h3> Caja cerrada</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
        <div class="modal-body">
          <div style="text-align:center;padding:20px 0">
            <div style="font-size:48px;margin-bottom:16px"></div>
            <h3 style="color:var(--danger);margin-bottom:8px">No puedes registrar abonos</h3>
            <p style="color:var(--muted);font-size:14px">La caja está cerrada. Para registrar un abono a crédito,<br> primero debes abrir la caja.</p>
          </div>
        </div>
        <div class="modal-foot">
      
        </div>`);
      return false;
    }
    return true;
  },

  abonarCredito(id) {
    if (!this.verificarCaja()) return;

    const c = DB.get('creditos').find(x => x.id === id);
    if (!c) return Toast.show('Crédito no encontrado.', 'err');

    Modal.open(`<div class="modal-head"><h3> Abonar a ${c.facturaNumero}</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
    <div class="modal-body">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px;background:var(--bg);padding:12px;border-radius:8px">
        <div><span style="font-size:12px;color:var(--muted)">Cliente</span><div style="font-weight:600">${Helpers.esc(c.clienteNombre)}</div></div>
        <div><span style="font-size:12px;color:var(--muted)">Saldo pendiente</span><div style="font-weight:600;color:var(--navy)">${Helpers.fmt(c.saldo)}</div></div>
      </div>
      <div class="field"><label>Monto a abonar</label><input type="number" id="abMonto" min="0.01" max="${c.saldo}" step="0.01" value="${c.saldo}"></div>
      <div class="field"><label>Método de pago</label>
        <select id="abMetodo" style="width:100%;padding:8px 12px;border:1px solid var(--line);border-radius:6px;background:white">
          <option value="efectivo"> Efectivo</option>
          <option value="tarjeta"> Tarjeta</option>
          <option value="transferencia"> Transferencia</option>
        </select>
      </div>
      <div style="margin-top:12px;padding:8px 12px;background:#f0fdf4;border-radius:6px;font-size:12px;color:var(--ok)">
         Caja abierta - Puedes registrar el abono
      </div>
    </div>
    <div class="modal-foot"><button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
    <button class="btn btn-teal" onclick="CreditosModule.saveAbono(${id})"> Registrar abono</button></div>`);
  },

  saveAbono(id) {
    if (!AuthService.tiene('creditos.abonar')) return Toast.show('No tienes permiso para registrar abonos.', 'err');
    if (!this.verificarCaja()) return;

    const creditos = DB.get('creditos');
    const c = creditos.find(x => x.id === id);
    if (!c) return Toast.show('Crédito no encontrado.', 'err');

    let monto = parseFloat(document.getElementById('abMonto').value) || 0;
    if (monto <= 0) return Toast.show('Ingresa un monto válido.', 'err');
    if (monto > c.saldo) monto = c.saldo;

    const metodo = document.getElementById('abMetodo')?.value || 'efectivo';
    const session = AuthService.session();

    c.saldo -= monto;
    if (c.saldo <= 0.001) { c.saldo = 0; c.estado = 'pagado'; }

    const clientes = DB.get('clientes');
    const cliente = clientes.find(x => x.id === c.clienteId);
    if (cliente) cliente.saldoCredito = Math.max(0, cliente.saldoCredito - monto);
    DB.save('clientes', clientes);

    const abonos = DB.get('abonos');
    abonos.push({
      id: DB.nextSeq('abono'),
      creditoId: id,
      facturaNumero: c.facturaNumero,
      clienteNombre: c.clienteNombre,
      monto,
      metodo,
      fecha: new Date().toISOString(),
      usuario: session ? session.username : 'sistema',
      cajaId: null
    });
    DB.save('abonos', abonos);

    const facturas = DB.get('facturas');
    const f = facturas.find(x => x.id === c.facturaId);
    if (f && c.saldo === 0) f.estado = 'pagada';
    DB.save('facturas', facturas);

    const contabilidad = DB.get('contabilidad');
    contabilidad.push({
      id: DB.nextSeq('contab'),
      fecha: new Date().toISOString(),
      concepto: `Abono crédito ${c.facturaNumero} — ${c.clienteNombre} (${metodo})`,
      monto,
      tipo: 'ingreso',
      metodo,
      usuario: session ? session.username : 'sistema'
    });
    DB.save('contabilidad', contabilidad);

    if (metodo === 'efectivo') {
      CajaService.agregarAbono(monto);
    }

    DB.save('creditos', creditos);
    Modal.close();
    Toast.show(` Abono de ${Helpers.fmt(monto)} registrado correctamente.`);
    App.refresh();
    App.updateCajaStatus();

    AuditoriasModule.registrar('Abono registrado', {
      factura: c.facturaNumero,
      cliente: c.clienteNombre,
      monto: monto,
      metodo: metodo
    }, 'creditos');
  },

  abonarDesdeFactura(facturaId) {
    if (!this.verificarCaja()) return;

    const creditos = DB.get('creditos');
    const c = creditos.find(x => x.facturaId === facturaId && x.estado !== 'pagado');
    if (!c) return Toast.show('No hay crédito pendiente para esta factura.', 'err');

    this.abonarCredito(c.id);
  },

  verHistorial(id) {
    const abonos = DB.get('abonos').filter(a => a.creditoId === id);
    const c = DB.get('creditos').find(x => x.id === id);
    if (!c) return Toast.show('Crédito no encontrado.', 'err');

    Modal.open(`
      <div class="modal-head"><h3> Historial de abonos - ${c.facturaNumero}</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div style="margin-bottom:12px;padding:8px 12px;background:var(--bg);border-radius:6px">
          <span style="font-weight:600">Cliente:</span> ${Helpers.esc(c.clienteNombre)}
          <span style="margin-left:16px;font-weight:600">Saldo pendiente:</span> ${Helpers.fmt(c.saldo)}
        </div>
        ${abonos.length ? abonos.map(a => `
          <div style="border:1px solid var(--line);border-radius:6px;padding:8px 12px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center">
            <div>
              <span style="font-weight:600">${Helpers.fmt(a.monto)}</span>
              <span style="margin-left:12px;font-size:12px;color:var(--muted)">${a.metodo || 'efectivo'}</span>
            </div>
            <div style="font-size:12px;color:var(--muted)">${Helpers.fmtDateTime(a.fecha)}</div>
          </div>
        `).join('') : '<div class="cart-empty">No hay abonos registrados.</div>'}
      </div>
      <div class="modal-foot"><button class="btn btn-outline" onclick="Modal.close()">Cerrar</button></div>`);
  }
};