/* =====================================================================
   MÓDULO: ABONOS - Historial de abonos
   MEJORA: Filtro por UNA sola fecha (por defecto: hoy), sin rango
   MEJORA: KPI "Total abonado" recalculado + filtro por cliente
   ===================================================================== */

const AbonosModule = {
  // Fecha local (YYYY-MM-DD) para no desfasar el día por zona horaria
  _localISO(d) {
    d = d || new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  },

  // Filtro: una sola fecha (por defecto hoy) + cliente. '' = todas.
  _filtroFecha() {
    if (!DateFilter) return { fecha: this._localISO(), cliente: 'todos' };
    if (!DateFilter._state) DateFilter._state = {};
    let f = DateFilter._state.abo || { fecha: this._localISO(), cliente: 'todos' };
    // Migrar formato viejo → nuevo
    if (f.desde !== undefined || f.hasta !== undefined) {
      f = { fecha: this._localISO(), cliente: 'todos' };
      DateFilter._state.abo = f;
    }
    if (f.fecha === undefined) f.fecha = this._localISO();
    if (f.cliente === undefined) f.cliente = 'todos';
    DateFilter._state.abo = f;
    return f;
  },

  render() {
    const list = [...DB.get('abonos')].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    const totalHistorico = list.reduce((a, x) => a + x.monto, 0);

    // Lista única de clientes con abonos (para el select)
    const clientesUnicos = [...new Set(list.map(a => a.clienteNombre))].sort();

    const hoy = this._localISO();
    const filtro = this._filtroFecha();

    return `
    <div class="kpis">
      <div class="kpi ok">
        <div class="label" id="aboTotalLabel">Total abonado del día</div>
        <div class="value" id="aboTotalValue">${Helpers.fmt(0)}</div>
        <div class="sub" id="aboTotalSub"></div>
      </div>
      <div class="kpi navy">
        <div class="label">Histórico total</div>
        <div class="value">${Helpers.fmt(totalHistorico)}</div>
        <div class="sub">${list.length} abono(s) registrado(s)</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>Historial de abonos</h3>
          <div class="desc" id="aboDesc"></div>
        </div>
        <div class="toolbar">
          <label style="font-size:12px;color:var(--muted);font-weight:600">Fecha</label>
          <input type="date" id="aboFecha" class="select-sm" value="${filtro.fecha || hoy}" max="${hoy}" onchange="AbonosModule.filterAbonos()">
          <label style="font-size:12px;color:var(--muted);font-weight:600">Cliente</label>
          <select id="aboCliente" class="select-sm" onchange="AbonosModule.filterAbonos()" style="max-width:200px">
            <option value="todos" ${filtro.cliente === 'todos' ? 'selected' : ''}>Todos</option>
            ${clientesUnicos.map(cn => `<option value="${Helpers.esc(cn)}" ${filtro.cliente === cn ? 'selected' : ''}>${Helpers.esc(cn)}</option>`).join('')}
          </select>
          <button class="btn btn-outline btn-sm" onclick="AbonosModule.setRango('hoy')">Hoy</button>
          <button class="btn btn-outline btn-sm" onclick="AbonosModule.setRango('todas')">Todas</button>
        </div>
      </div>
      <div class="panel-body flush table-wrap">
        <table id="aboTable">
          <thead>
            <tr>
              <th>Factura</th>
              <th>Cliente</th>
              <th>Monto</th>
              <th>Fecha</th>
            </tr>
          </thead>
          <tbody>
            ${list.length ? list.map(a => this._rowAbono(a)).join('') : ''}
            <tr id="aboVacio" style="display:none">
              <td colspan="4" style="text-align:center;padding:28px;color:var(--muted)">
                No hay abonos con esos filtros.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>`;
  },

  _rowAbono(a) {
    const f = this._localISO(new Date(a.fecha));
    const q = Helpers.esc((a.facturaNumero + ' ' + a.clienteNombre).toLowerCase());
    const clienteEsc = Helpers.esc((a.clienteNombre || '').toLowerCase());
    return `<tr data-q="${q}" data-f="${f}" data-cliente="${clienteEsc}" data-monto="${Number(a.monto) || 0}">
      <td><b>${a.facturaNumero}</b></td>
      <td>${Helpers.esc(a.clienteNombre)}</td>
      <td>${Helpers.fmt(a.monto)}</td>
      <td>${Helpers.fmtDateTime(a.fecha)}</td>
    </tr>`;
  },

  setRango(tipo) {
    const input = document.getElementById('aboFecha');
    if (!input) return;
    if (tipo === 'hoy') {
      input.value = this._localISO();
    } else {
      input.value = ''; // '' = mostrar todas
    }
    this.filterAbonos();
  },

  filterAbonos() {
    const fecha = document.getElementById('aboFecha')?.value || '';
    const cliente = document.getElementById('aboCliente')?.value || 'todos';

    if (DateFilter && DateFilter._state) {
      DateFilter._state.abo = { fecha, cliente };
    }

    let visibles = 0;
    let totalFiltro = 0;

    document.querySelectorAll('#aboTable tbody tr[data-q]').forEach(tr => {
      const f = tr.dataset.f || '';
      const c = (tr.dataset.cliente || '').toLowerCase();
      const monto = parseFloat(tr.dataset.monto) || 0;
      const okFecha = !fecha || f === fecha;
      const okCliente = cliente === 'todos' || c === cliente.toLowerCase();
      const ver = okFecha && okCliente;
      tr.style.display = ver ? '' : 'none';
      if (ver) {
        visibles++;
        totalFiltro += monto;
      }
    });

    // Actualizar KPI del total filtrado
    const labelEl = document.getElementById('aboTotalLabel');
    const valueEl = document.getElementById('aboTotalValue');
    const subEl   = document.getElementById('aboTotalSub');

    if (labelEl) labelEl.textContent = fecha ? 'Total abonado del día' : 'Total abonado';
    if (valueEl) valueEl.textContent = Helpers.fmt(totalFiltro);

    let subTxt = fecha ? Helpers.fmtDate(fecha) : 'Todas las fechas';
    if (cliente !== 'todos') subTxt += ` · ${cliente}`;
    if (subEl) subEl.textContent = subTxt;

    const vacio = document.getElementById('aboVacio');
    if (vacio) vacio.style.display = visibles ? 'none' : '';

    const desc = document.getElementById('aboDesc');
    if (desc) {
      const txtFecha = fecha ? Helpers.fmtDate(fecha) : 'todas las fechas';
      const txtCliente = cliente !== 'todos' ? ` · ${cliente}` : '';
      desc.textContent = visibles
        ? `${visibles} abono(s) en ${txtFecha}${txtCliente}`
        : `Sin abonos en ${txtFecha}${txtCliente}`;
    }
  }
};