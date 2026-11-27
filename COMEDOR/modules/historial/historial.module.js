/* =====================================================================
   MÓDULO: HISTORIAL - Historial de ventas
   FIX 1: Cajero/Vendedor solo ven sus propias facturas
   FIX 2: Los botones Editar/Imprimir siempre apuntan a la factura correcta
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

    // Con el permiso «Ver ventas de todos los usuarios» se ven TODAS; sin él, solo las propias.
    let facturas = [...DB.get('facturas')]
      .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

    if (!esAdmin && session) {
      facturas = facturas.filter(f => f.usuario === session.username);
    }

    const hoy = HistorialModule._localISO();
    const rango = DateFilter._state.hist || { desde: hoy, hasta: hoy };

    return `
    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>${esAdmin ? 'Historial de ventas (todos los usuarios)' : 'Mi historial de ventas'}</h3>
          <div class="desc" id="histDesc">${facturas.length} factura(s)${esAdmin ? '' : ' tuyas'}</div>
        </div>
        <div class="toolbar">
          <label style="font-size:12px;color:var(--muted);font-weight:600">Desde</label>
          <input type="date" id="histDesde" class="select-sm" value="${rango.desde}" max="${hoy}" onchange="HistorialModule.filterHist()">
          <label style="font-size:12px;color:var(--muted);font-weight:600">Hasta</label>
          <input type="date" id="histHasta" class="select-sm" value="${rango.hasta}" max="${hoy}" onchange="HistorialModule.filterHist()">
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
            <tr id="histVacio" style="display:none"><td colspan="7" style="text-align:center;padding:28px;color:var(--muted)">No hay ventas en el rango de fechas seleccionado.</td></tr>
          </tbody>
        </table>
      </div>
    </div>`;
  },

  _puedeGestionar(f) {
    if (AuthService.tiene('facturas.anteriores')) return true;
    return Helpers.isToday(f.fecha);
  },

  /* ⭐ ROW: todos los botones usan el ID exacto de la factura del loop ⭐ */
  _rowFactura(f) {
    const puede   = HistorialModule._puedeGestionar(f);
    const esAdmin = AuthService.tiene('facturas.borrar');
    // Guardar id en variable local para evitar closures incorrectas
    const fid = f.id;

    if (f.anulada) {
      return `
        <tr data-q="${Helpers.esc((f.numero + ' ' + f.clienteNombre).toLowerCase())}" data-f="${HistorialModule._localISO(new Date(f.fecha))}" style="opacity:0.5;text-decoration:line-through">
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
      <tr data-q="${Helpers.esc((f.numero + ' ' + f.clienteNombre).toLowerCase())}" data-f="${HistorialModule._localISO(new Date(f.fecha))}">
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

  /* ⭐ Navegar a facturaDetail siempre limpiando el estado de edición ⭐ */
  _irDetalle(facturaId) {
    // Resetear modo edición antes de navegar, para que siempre cargue
    // la factura correcta sin arrastrar estado de una sesión anterior.
    if (typeof FacturaDetailModule !== 'undefined') {
      FacturaDetailModule._modoEdicion    = false;
      FacturaDetailModule._facturaOriginal = null;
    }
    Router.go('facturaDetail', facturaId);
  },

  /* ⭐ Imprimir siempre la factura exacta del botón pulsado ⭐ */
  _imprimirFactura(facturaId) {
    // Print.factura es async: busca en memoria → Supabase → snapshot
    Print.factura(facturaId);
  },

  setRango(tipo) {
    const d = document.getElementById('histDesde');
    const h = document.getElementById('histHasta');
    if (!d || !h) return;
    if (tipo === 'hoy') {
      d.value = h.value = HistorialModule._localISO();
    } else {
      d.value = '';
      h.value = '';
    }
    HistorialModule.filterHist();
  },

  filterHist() {
    const q = (document.getElementById('histSearch').value || '').toLowerCase();
    let desde = document.getElementById('histDesde').value;
    let hasta = document.getElementById('histHasta').value;
    DateFilter._state.hist = { desde, hasta };
    if (desde && hasta && desde > hasta) { const t = desde; desde = hasta; hasta = t; }
    let visibles = 0;
    document.querySelectorAll('#histTable tbody tr[data-q]').forEach(tr => {
      const f = tr.dataset.f || '';
      const ok = tr.dataset.q.includes(q) && (!desde || f >= desde) && (!hasta || f <= hasta);
      tr.style.display = ok ? '' : 'none';
      if (ok) visibles++;
    });
    const vacio = document.getElementById('histVacio');
    if (vacio) vacio.style.display = visibles ? 'none' : '';
    const desc = document.getElementById('histDesc');
    if (desc) desc.textContent = `${visibles} factura(s)${AuthService.tiene('ventas.verTodas') ? '' : ' tuyas'}`;
  }
};
