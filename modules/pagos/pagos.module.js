/* =====================================================================
   MÓDULO: PAGOS - Historial de pagos recibidos
   MEJORA: Filtro por UNA sola fecha (por defecto: hoy), sin rango
   MEJORA: KPI "Total cobrado" se recalcula según la fecha filtrada
   ===================================================================== */

const PagosModule = {
  // Fecha local (YYYY-MM-DD) para no desfasar el día por zona horaria
  _localISO(d) {
    d = d || new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  },

  // Filtro de una sola fecha (por defecto hoy). '' = todas.
  _filtroFecha() {
    if (!DateFilter) return { fecha: this._localISO() };
    if (!DateFilter._state) DateFilter._state = {};
    let f = DateFilter._state.pag || { fecha: this._localISO() };
    // Migrar formato viejo { desde, hasta } → { fecha }
    if (f.desde !== undefined || f.hasta !== undefined) {
      f = { fecha: this._localISO() };
      DateFilter._state.pag = f;
    }
    if (f.fecha === undefined) {
      f = { fecha: this._localISO() };
      DateFilter._state.pag = f;
    }
    return f;
  },

  render() {
    const facturas = DB.get('facturas');
    const abonos = DB.get('abonos');
    const ventas = facturas.filter(f => f.metodo !== 'credito' && f.estado !== 'anulada').map(f => ({
      fecha: f.fecha,
      concepto: `Venta ${f.numero} — ${f.clienteNombre}`,
      monto: f.total,
      metodo: f.metodo
    }));
    const abonosData = abonos.map(a => ({
      fecha: a.fecha,
      concepto: `Abono ${a.facturaNumero} — ${a.clienteNombre}`,
      monto: a.monto,
      metodo: 'abono'
    }));
    const list = [...ventas, ...abonosData].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    const totalHistorico = list.reduce((a, p) => a + p.monto, 0);

    const hoy = this._localISO();
    const filtro = this._filtroFecha();

    return `
    <div class="kpis">
      <div class="kpi ok">
        <div class="label" id="pagTotalLabel">Total cobrado</div>
        <div class="value" id="pagTotalValue">${Helpers.fmt(totalHistorico)}</div>
        <div class="sub" id="pagTotalSub"></div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>Historial de pagos recibidos</h3>
          <div class="desc" id="pagDesc"></div>
        </div>
        <div class="toolbar">
          <label style="font-size:12px;color:var(--muted);font-weight:600">Fecha</label>
          <input type="date" id="pagFecha" class="select-sm" value="${filtro.fecha || hoy}" max="${hoy}" onchange="PagosModule.filterPagos()">
          <button class="btn btn-outline btn-sm" onclick="PagosModule.setRango('hoy')">Hoy</button>
          <button class="btn btn-outline btn-sm" onclick="PagosModule.setRango('todas')">Todas</button>
        </div>
      </div>
      <div class="panel-body flush table-wrap">
        <table id="pagTable">
          <thead>
            <tr>
              <th>Concepto</th>
              <th>Método</th>
              <th>Monto</th>
              <th>Fecha</th>
            </tr>
          </thead>
          <tbody>
            ${list.length ? list.map(p => this._rowPago(p)).join('') : ''}
            <tr id="pagVacio" style="display:none">
              <td colspan="4" style="text-align:center;padding:28px;color:var(--muted)">
                No hay pagos en la fecha seleccionada.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>`;
  },

  _rowPago(p) {
    const f = this._localISO(new Date(p.fecha));
    const q = Helpers.esc((p.concepto + ' ' + p.metodo).toLowerCase());
    return `<tr data-q="${q}" data-f="${f}" data-monto="${Number(p.monto) || 0}">
      <td>${Helpers.esc(p.concepto)}</td>
      <td>${Helpers.cap(p.metodo)}</td>
      <td>${Helpers.fmt(p.monto)}</td>
      <td>${Helpers.fmtDateTime(p.fecha)}</td>
    </tr>`;
  },

  setRango(tipo) {
    const input = document.getElementById('pagFecha');
    if (!input) return;
    if (tipo === 'hoy') {
      input.value = this._localISO();
    } else {
      input.value = ''; // '' = mostrar todas
    }
    this.filterPagos();
  },

  filterPagos() {
    const fecha = document.getElementById('pagFecha')?.value || '';
    if (DateFilter && DateFilter._state) DateFilter._state.pag = { fecha };

    let visibles = 0;
    let totalFiltrado = 0;

    document.querySelectorAll('#pagTable tbody tr[data-q]').forEach(tr => {
      const f = tr.dataset.f || '';
      const monto = parseFloat(tr.dataset.monto) || 0;
      const okFecha = !fecha || f === fecha;
      tr.style.display = okFecha ? '' : 'none';
      if (okFecha) {
        visibles++;
        totalFiltrado += monto;
      }
    });

    // Actualizar KPI con el total filtrado
    const totalEl  = document.getElementById('pagTotalValue');
    const labelEl  = document.getElementById('pagTotalLabel');
    const subEl    = document.getElementById('pagTotalSub');

    if (totalEl) totalEl.textContent = Helpers.fmt(totalFiltrado);
    if (labelEl) labelEl.textContent = fecha ? 'Total del día' : 'Total cobrado';
    if (subEl) subEl.textContent = fecha
      ? Helpers.fmtDate(fecha)
      : 'Histórico completo';

    const vacio = document.getElementById('pagVacio');
    if (vacio) vacio.style.display = visibles ? 'none' : '';

    const desc = document.getElementById('pagDesc');
    if (desc) desc.textContent = visibles ? `${visibles} pago(s) en la fecha` : 'Sin pagos en la fecha';
  }
};