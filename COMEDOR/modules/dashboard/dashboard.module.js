/* =====================================================================
   MÓDULO: DASHBOARD - Panel principal
   - Filtro de ventas por fecha (por defecto: hoy)
   - Admin: todas las ventas del día
   - Cajero / Vendedor / Inventario: solo las suyas
   ===================================================================== */

const DashboardModule = {
  // Fecha seleccionada en el filtro (YYYY-MM-DD). Por defecto: hoy.
  _fechaFiltro: null,

  _fechaActual() {
    return DashboardModule._fechaFiltro || Helpers.todayISO();
  },

  _esMismaFecha(iso, fechaYYYYMMDD) {
    return (iso || '').slice(0, 10) === fechaYYYYMMDD;
  },

  render() {
    try {
      const session = AuthService.session();
      const esAdmin = AuthService.tiene('ventas.verTodas');   // ve las ventas de todos (permiso por rol/usuario)
      const fecha = DashboardModule._fechaActual();
      const esHoy = fecha === Helpers.todayISO();

      // Admin ve TODAS las facturas. Resto solo las propias.
      let facturas = DB.get('facturas') || [];
      if (!Array.isArray(facturas)) facturas = [];
      if (!esAdmin && session) {
        facturas = facturas.filter(f => f.usuario === session.username);
      }

      const productos = DB.get('productos') || [];
      const creditos = DB.get('creditos') || [];

      // Ventas del día filtrado (pagadas y no anuladas)
      const ventasDia = facturas.filter(
        f => DashboardModule._esMismaFecha(f.fecha, fecha) && f.estado === 'pagada' && !f.anulada
      );
      const totalDia = ventasDia.reduce((a, f) => a + (Number(f.total) || 0), 0);

      // Créditos: admin ve todos; otros solo los de sus facturas
      let creditosPend;
      if (esAdmin) {
        creditosPend = (creditos || []).filter(c => c.estado !== 'pagado');
      } else {
        const misFacturasIds = new Set(facturas.map(f => f.id));
        creditosPend = (creditos || []).filter(c => c.estado !== 'pagado' && misFacturasIds.has(c.facturaId));
      }
      const totalCredito = creditosPend.reduce((a, c) => a + (Number(c.saldo) || 0), 0);

      const listaProductos = Array.isArray(productos) ? productos : [];
      const activos = listaProductos.filter(p => p.activo !== false).length;
      const inactivos = listaProductos.length - activos;

      // Lista de ventas del día seleccionado (ordenadas, más recientes primero)
      const listaDia = [...ventasDia].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

      let roiData = DB.get('roi') || [];
      if (!Array.isArray(roiData)) roiData = [];
      const totalRoi = roiData.reduce((a, r) => a + (Number(r.roi) || 0), 0);
      const avgRoi = roiData.length ? totalRoi / roiData.length : 0;

      const labelDia = esHoy ? 'hoy' : Helpers.fmtDate(fecha + 'T12:00:00');
      const tituloVentas = esAdmin
        ? `Ventas del ${labelDia} (todos)`
        : `Mis ventas del ${labelDia}`;

      return `
    <div class="kpis">
      <div class="kpi teal">
        <div class="label">${esAdmin ? 'Ventas del día (total)' : 'Mis ventas del día'}</div>
        <div class="value">${Helpers.fmt(totalDia)}</div>
        <div class="sub">${ventasDia.length} factura(s) · ${esHoy ? 'Hoy' : Helpers.fmtDate(fecha + 'T12:00:00')}</div>
      </div>
      <div class="kpi ok" ${AuthService.can('productos') ? 'style="cursor:pointer" onclick="Router.go(\'productos\')"' : ''}>
        <div class="label">Productos activos</div>
        <div class="value">${activos}</div>
        <div class="sub">${inactivos} inactivo(s)</div>
      </div>
      <div class="kpi warn">
        <div class="label">Créditos pendientes</div>
        <div class="value">${Helpers.fmt(totalCredito)}</div>
        <div class="sub">${creditosPend.length} cliente(s)</div>
      </div>
      <div class="kpi navy">
        <div class="label">ROI promedio</div>
        <div class="value">${avgRoi ? avgRoi.toFixed(1) + '%' : '—'}</div>
        <div class="sub">${roiData.length} cálculo(s)</div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-head" style="flex-wrap:wrap;gap:10px">
        <div>
          <h3>${tituloVentas}</h3>
          <div class="desc">${esAdmin ? 'Todas las facturas del día seleccionado' : 'Solo tus facturas del día seleccionado'}</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <label style="font-size:12px;color:var(--muted);font-weight:600">Fecha</label>
          <input type="date" id="dashFechaFiltro" value="${fecha}"
            style="padding:6px 10px;border:1px solid var(--line);border-radius:8px;font-size:13px"
            onchange="DashboardModule.cambiarFecha(this.value)">
          <button type="button" class="btn btn-outline btn-sm" onclick="DashboardModule.irAHoy()" title="Ver hoy">Hoy</button>
          ${AuthService.can('ventas') ? '<button class="btn btn-teal btn-sm" onclick="Router.go(\'ventas\')">+ Nueva venta</button>' : ''}
        </div>
      </div>
      <div class="panel-body flush table-wrap">
        <table>
          <thead><tr>
            <th>Factura</th>
            <th>Cliente</th>
            ${esAdmin ? '<th>Usuario</th>' : ''}
            <th>Fecha</th>
            <th>Total</th>
            <th>Estado</th>
          </tr></thead>
          <tbody>
            ${listaDia.length
              ? listaDia.map(f => `
                  <tr style="cursor:pointer" onclick="Router.go('facturaDetail', '${Helpers.esc(String(f.id))}')">
                    <td><b>${Helpers.esc(String(f.numero || ''))}</b></td>
                    <td>${Helpers.esc(f.clienteNombre || 'CLIENTE AL CONTADO')}</td>
                    ${esAdmin ? `<td>${Helpers.esc(f.usuario || '—')}</td>` : ''}
                    <td>${Helpers.fmtDateTime(f.fecha)}</td>
                    <td>${Helpers.fmt(f.total)}</td>
                    <td>${Helpers.estadoBadge(f.estado)}</td>
                  </tr>`).join('')
              : Helpers.emptyRow(esHoy ? 'No hay ventas registradas hoy' : 'No hay ventas en esta fecha', '')}
          </tbody>
        </table>
      </div>
    </div>`;
    } catch (err) {
      console.error('DashboardModule.render error:', err);
      return `<div class="panel"><div class="panel-body" style="padding:24px;color:var(--danger)">
        Error al cargar el panel principal. ${Helpers.esc(err.message || String(err))}
      </div></div>`;
    }
  },

  cambiarFecha(fechaStr) {
    if (!fechaStr) return;
    DashboardModule._fechaFiltro = String(fechaStr).slice(0, 10);
    if (Router.currentRoute === 'dashboard') {
      document.getElementById('content').innerHTML = DashboardModule.render();
      if (typeof App !== 'undefined' && App.updateCajaStatus) App.updateCajaStatus();
    }
  },

  irAHoy() {
    DashboardModule._fechaFiltro = Helpers.todayISO();
    DashboardModule.cambiarFecha(DashboardModule._fechaFiltro);
  }
};

window.DashboardModule = DashboardModule;
