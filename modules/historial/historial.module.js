/* =====================================================================
   MÓDULO: HISTORIAL - Historial de ventas
   FIX 1: Cajero/Vendedor solo ven sus propias facturas
   FIX 2: Los botones Editar/Imprimir siempre apuntan a la factura correcta
   MEJORA: Filtro por UNA sola fecha (por defecto: hoy), sin rango
   MEJORA: Total $ que se recalcula con el filtro (día o todas)
   ===================================================================== */

const HistorialModule = {
  // Fecha local (YYYY-MM-DD) para no desfasar el día por la zona horaria
  _localISO(d) {
    d = d || new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  },

  render() {
    const esAdmin = AuthService.tiene('ventas.verTodas');
    const session = AuthService.session();

    let facturas = [...DB.get('facturas')]
      .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

    if (!esAdmin && session) {
      facturas = facturas.filter(f => f.usuario === session.username);
    }

    const hoy = HistorialModule._localISO();

    let filtro = DateFilter._state.hist || { fecha: hoy };
    if (filtro.desde !== undefined || filtro.hasta !== undefined) {
      filtro = { fecha: hoy };
      DateFilter._state.hist = filtro;
    }

    return `
    <div class="kpis">
      <div class="kpi ok">
        <div class="label" id="histTotalLabel">Total del día</div>
        <div class="value" id="histTotalValue">${Helpers.fmt(0)}</div>
        <div class="sub" id="histTotalSub"></div>
      </div>
      <div class="kpi teal">
        <div class="label">Facturas</div>
        <div class="value" id="histCount">0</div>
        <div class="sub" id="histCountSub"></div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>${esAdmin ? 'Historial de ventas (todos los usuarios)' : 'Mi historial de ventas'}</h3>
          <div class="desc" id="histDesc">${facturas.length} factura(s)${esAdmin ? '' : ' tuyas'}</div>
        </div>
        <div class="toolbar">
          <label style="font-size:12px;color:var(--muted);font-weight:600">Fecha</label>
          <input type="date" id="histFecha" class="select-sm" value="${filtro.fecha || hoy}" max="${hoy}" onchange="HistorialModule.filterHist()">
          <button class="btn btn-outline btn-sm" onclick="HistorialModule.setRango('hoy')">Hoy</button>
          <button class="btn btn-outline btn-sm" onclick="HistorialModule.setRango('todas')">Todas</button>
          <div class="search-box">
            <input id="histSearch" placeholder="Buscar…" oninput="HistorialModule.filterHist()">
          </div>
        </div>
      </div>
      <div class="panel-body flush table-wrap">
        <table id="histTable">
          <thead>
            <tr>
              <th>Factura</th>
              <th>Cliente</th>
              <th>Fecha</th>
              <th>Método</th>
              <th>Total</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${facturas.length
              ? facturas.map(f => HistorialModule._rowFactura(f)).join('')
              : Helpers.emptyRow('Sin ventas', '')}
            <tr id="histVacio" style="display:none"><td colspan="7" style="text-align:center;padding:28px;color:var(--muted)">No hay ventas en la fecha seleccionada.</td></tr>
          </tbody>
        </table>
      </div>
    </div>`;
  },

  _puedeGestionar(f) {
    if (AuthService.tiene('facturas.anteriores')) return true;
    return Helpers.isToday(f.fecha);
  },

  /* ⭐ ROW: guarda el monto en data-monto para poder sumarlo con el filtro */
  _rowFactura(f) {
    const esAdmin = AuthService.tiene('facturas.borrar');
    const fid = f.id;
    const fechaISO = HistorialModule._localISO(new Date(f.fecha));

    if (f.anulada) {
      return `
        <tr data-q="${Helpers.esc((f.numero + ' ' + f.clienteNombre).toLowerCase())}" data-f="${fechaISO}" data-monto="0" data-anulada="1" style="opacity:0.5;text-decoration:line-through">
          <td><b>${f.numero}</b></td>
          <td>${Helpers.esc(f.clienteNombre)}</td>
          <td>${Helpers.fmtDateTime(f.fecha)}</td>
          <td>${Helpers.cap(f.metodo)}</td>
          <td>${Helpers.fmt(f.total)}</td>
          <td><span class="badge danger">ANULADA</span></td>
          <td>
            <button class="icon-btn" title="Ver detalle"
              onclick="HistorialModule._irDetalle(${fid})">👁️</button>
            ${esAdmin ? `<button class="icon-btn" title="Borrar definitivamente"
              onclick="HistorialModule._irDetalle(${fid})"
              style="color:var(--danger)">🗑️</button>` : ''}
          </td>
        </tr>`;
    }

    return `
      <tr data-q="${Helpers.esc((f.numero + ' ' + f.clienteNombre).toLowerCase())}" data-f="${fechaISO}" data-monto="${Number(f.total) || 0}">
        <td><b>${f.numero}</b></td>
        <td>${Helpers.esc(f.clienteNombre)}</td>
        <td>${Helpers.fmtDateTime(f.fecha)}</td>
        <td>${Helpers.cap(f.metodo)}</td>
        <td>${Helpers.fmt(f.total)}</td>
        <td>${Helpers.estadoBadge(f.estado)}</td>
        <td>
          <button class="icon-btn" title="Reimprimir"
            onclick="HistorialModule._imprimirFactura(${fid})">🖨️</button>
          <button class="icon-btn" title="Ver / Editar detalle"
            onclick="HistorialModule._irDetalle(${fid})">👁️</button>
        </td>
      </tr>`;
  },

  _irDetalle(facturaId) {
    if (typeof FacturaDetailModule !== 'undefined') {
      FacturaDetailModule._modoEdicion    = false;
      FacturaDetailModule._facturaOriginal = null;
    }
    Router.go('facturaDetail', facturaId);
  },

  _imprimirFactura(facturaId) {
    Print.factura(facturaId);
  },

  setRango(tipo) {
    const input = document.getElementById('histFecha');
    if (!input) return;
    if (tipo === 'hoy') {
      input.value = HistorialModule._localISO();
    } else {
      input.value = '';
    }
    HistorialModule.filterHist();
  },

  filterHist() {
    const q = (document.getElementById('histSearch').value || '').toLowerCase();
    const fecha = document.getElementById('histFecha').value; // '' = todas

    DateFilter._state.hist = { fecha };

    let visibles = 0;
    let totalMonto = 0;

    document.querySelectorAll('#histTable tbody tr[data-q]').forEach(tr => {
      const f = tr.dataset.f || '';
      const monto = parseFloat(tr.dataset.monto) || 0;
      const okFecha = !fecha || f === fecha;
      const okTexto = tr.dataset.q.includes(q);
      const ver = okFecha && okTexto;
      tr.style.display = ver ? '' : 'none';
      if (ver) {
        visibles++;
        // Solo sumar montos de facturas NO anuladas
        if (!tr.dataset.anulada) totalMonto += monto;
      }
    });

    // Actualizar totales en los KPIs
    const totalEl   = document.getElementById('histTotalValue');
    const totalLbl  = document.getElementById('histTotalLabel');
    const totalSub  = document.getElementById('histTotalSub');
    const countEl   = document.getElementById('histCount');
    const countSub  = document.getElementById('histCountSub');

    if (totalEl) totalEl.textContent = Helpers.fmt(totalMonto);
    if (totalLbl) totalLbl.textContent = fecha ? 'Total del día' : 'Total (todas)';
    if (totalSub) totalSub.textContent = fecha
      ? Helpers.fmtDate(fecha)
      : 'Todas las fechas';
    if (countEl) countEl.textContent = String(visibles);
    if (countSub) countSub.textContent = fecha
      ? 'Facturas del día'
      : 'Facturas en total';

    const vacio = document.getElementById('histVacio');
    if (vacio) vacio.style.display = visibles ? 'none' : '';

    const desc = document.getElementById('histDesc');
    if (desc) desc.textContent = `${visibles} factura(s)${AuthService.tiene('ventas.verTodas') ? '' : ' tuyas'}`;
  }
};