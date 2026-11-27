/* =====================================================================
   MÓDULO: CAJA - Templates HTML (MEJORADO)
   Cuadre de caja con selector de RANGO DE FECHAS (calendario)
   ===================================================================== */

const CajaTemplates = {
  // =====================================================================
  // CUADRE PRINCIPAL
  // =====================================================================
  cuadre() {
    const esAdmin = AuthService.isAdmin();
    if (esAdmin) {
      const usuarios = AuthService.getUsers();
      const empleados = Object.entries(usuarios)
        .filter(([u, d]) => d.role !== ROLES.ADMIN)
        .map(([u, d]) => ({ username: u, name: d.name, role: d.role }));

      // Fechas por defecto: últimos 7 días
      const hoy = new Date();
      const fechaFin = hoy.toISOString().slice(0, 10);
      const fechaInicio = new Date(hoy);
      fechaInicio.setDate(fechaInicio.getDate() - 6);
      const fechaInicioStr = fechaInicio.toISOString().slice(0, 10);

      return `
      <div class="panel" style="margin-bottom:14px">
        <div class="panel-head">
          <div>
            <h3> Filtrar cuadre</h3>
            <div class="desc">Selecciona un empleado y un rango de fechas para consultar ventas y cierres</div>
          </div>
        </div>
        <div class="panel-body" style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-end">
          <div class="field" style="min-width:200px;margin:0">
            <label>Cajero / Vendedor</label>
            <select id="cuadreFiltroEmpleado" onchange="CajaModule.refrescarCuadre()">
              <option value="todos"> Todos los empleados</option>
              ${empleados.map(e => `<option value="${Helpers.esc(e.username)}">${Helpers.esc(e.name)} (${ROLE_LABELS[e.role] || e.role})</option>`).join('')}
            </select>
          </div>
          <div class="field" style="min-width:160px;margin:0">
            <label> Desde</label>
            <input type="date" id="cuadreFechaDesde" value="${fechaInicioStr}" onchange="CajaModule.refrescarCuadre()" style="padding:8px 12px;border:1px solid var(--line);border-radius:6px;width:100%">
          </div>
          <div class="field" style="min-width:160px;margin:0">
            <label> Hasta</label>
            <input type="date" id="cuadreFechaHasta" value="${fechaFin}" onchange="CajaModule.refrescarCuadre()" style="padding:8px 12px;border:1px solid var(--line);border-radius:6px;width:100%">
          </div>
          <div style="display:flex;gap:8px;align-items:center;padding-bottom:2px">
            <button class="btn btn-outline btn-sm" onclick="CajaModule.refrescarCuadre()"> Aplicar filtro</button>
            <button class="btn btn-outline btn-sm" onclick="CajaModule._resetFechas()">↺ Resetear</button>
          </div>
        </div>
      </div>
      <div id="cuadreResultados">${CajaTemplates.cuadreResultadosAdmin('todos', fechaInicioStr, fechaFin)}</div>`;
    }

    // Cajero / vendedor: siempre ve sus propias ventas del día actual
    return CajaTemplates.cuadreResultadosUsuario();
  },

  // =====================================================================
  // RESETEAR FECHAS (últimos 7 días)
  // =====================================================================
  _resetFechas() {
    const hoy = new Date();
    const fechaFin = hoy.toISOString().slice(0, 10);
    const fechaInicio = new Date(hoy);
    fechaInicio.setDate(fechaInicio.getDate() - 6);
    const fechaInicioStr = fechaInicio.toISOString().slice(0, 10);
    
    const desde = document.getElementById('cuadreFechaDesde');
    const hasta = document.getElementById('cuadreFechaHasta');
    if (desde) desde.value = fechaInicioStr;
    if (hasta) hasta.value = fechaFin;
    
    CajaModule.refrescarCuadre();
  },

  // =====================================================================
  // VISTA ADMIN (filtrable por rango de fechas)
  // =====================================================================
  cuadreResultadosAdmin(empleadoFiltro, desdeISO, hastaISO) {
    // Si no se pasan fechas, usar las del DOM o por defecto últimos 7 días
    if (!desdeISO || !hastaISO) {
      const desdeInput = document.getElementById('cuadreFechaDesde');
      const hastaInput = document.getElementById('cuadreFechaHasta');
      if (desdeInput && hastaInput) {
        desdeISO = desdeInput.value;
        hastaISO = hastaInput.value;
      }
      if (!desdeISO || !hastaISO) {
        const hoy = new Date();
        hastaISO = hoy.toISOString().slice(0, 10);
        const inicio = new Date(hoy);
        inicio.setDate(inicio.getDate() - 6);
        desdeISO = inicio.toISOString().slice(0, 10);
      }
    }

    const enRango = (iso) => {
      if (!iso) return false;
      const f = (iso || '').slice(0, 10);
      return f >= desdeISO && f <= hastaISO;
    };
    const porEmpleado = (u) => empleadoFiltro === 'todos' || u === empleadoFiltro;

    const facturas = DB.get('facturas');
    const ventas = facturas.filter(f => enRango(f.fecha) && f.estado === 'pagada' && !f.anulada && porEmpleado(f.usuario));
    const totalVentas = ventas.reduce((a, f) => a + f.total, 0);
    const creditos = facturas.filter(f => enRango(f.fecha) && f.metodo === 'credito' && !f.anulada && porEmpleado(f.usuario));
    const totalCreditos = creditos.reduce((a, f) => a + f.total, 0);
    const abonos = (DB.get('abonos') || []).filter(a => enRango(a.fecha) && porEmpleado(a.usuario));
    const totalAbonos = abonos.reduce((a, x) => a + x.monto, 0);
    const cierres = (DB.get('cierres') || []).filter(c => enRango(c.fecha) && porEmpleado(c.usuarioUsername));

    // Detalle de productos vendidos
    const detalleProductos = this._getDetalleProductos(ventas, empleadoFiltro);

    // Formatear fechas para mostrar
    const fmtFecha = (iso) => {
      if (!iso) return '—';
      const d = new Date(iso + 'T00:00:00');
      return d.toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' });
    };

    return `
    <div style="background:var(--bg);padding:10px 16px;border-radius:8px;margin-bottom:16px;font-size:13px;color:var(--muted)">
       Período: <b>${fmtFecha(desdeISO)}</b> al <b>${fmtFecha(hastaISO)}</b>
      ${empleadoFiltro !== 'todos' ? ` ·  ${empleadoFiltro}` : ' ·  Todos los empleados'}
    </div>

    <div class="kpis">
      <div class="kpi teal"><div class="label"> Ventas</div><div class="value">${Helpers.fmt(totalVentas)}</div></div>
      <div class="kpi ok"><div class="label"> Abonos/pagos de crédito</div><div class="value">${Helpers.fmt(totalAbonos)}</div></div>
      <div class="kpi warn"><div class="label"> Ventas a crédito (no cobradas)</div><div class="value">${Helpers.fmt(totalCreditos)}</div></div>
      <div class="kpi navy"><div class="label"> Total dinero recibido</div><div class="value">${Helpers.fmt(totalVentas + totalAbonos)}</div></div>
    </div>

    <!-- DETALLE DE PRODUCTOS VENDIDOS -->
    <div class="panel">
      <div class="panel-head">
        <div>
          <h3> Productos vendidos</h3>
          <div class="desc">${ventas.length} factura(s) · ${detalleProductos.totalItems} producto(s) vendidos</div>
        </div>
      </div>
      <div class="panel-body flush table-wrap">
        <table>
          <thead>
            <tr>
              <th>Producto</th>
              <th style="text-align:center">Cantidad</th>
              <th style="text-align:center">Precio</th>
              <th style="text-align:right">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            ${detalleProductos.items.length ? detalleProductos.items.map(item => `
              <tr>
                <td><b>${Helpers.esc(item.nombre)}</b></td>
                <td style="text-align:center"><span class="badge teal">${item.cantidad}</span></td>
                <td style="text-align:center">${Helpers.fmt(item.precio)}</td>
                <td style="text-align:right">${Helpers.fmt(item.total)}</td>
              </tr>
            `).join('') : Helpers.emptyRow('No hay productos vendidos en este período', '')}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="3" style="text-align:right;font-weight:700;border-top:2px solid var(--line)">TOTAL PRODUCTOS</td>
              <td style="text-align:right;font-weight:700;border-top:2px solid var(--line)">${detalleProductos.totalItems}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>

    <!-- DETALLE DE VENTAS -->
    <div class="panel">
      <div class="panel-head"><h3> Detalle de ventas</h3></div>
      <div class="panel-body flush table-wrap">
        <table><thead><tr><th>Fecha</th><th>Factura</th><th>Cliente</th><th>Vendedor/Cajero</th><th>Productos</th><th>Monto</th><th>Método</th><th>Estado</th></tr></thead>
        <tbody>${ventas.length || creditos.length ?
          [...ventas, ...creditos].sort((a, b) => new Date(b.fecha) - new Date(a.fecha)).map(f => {
            const totalItems = f.items.reduce((sum, item) => sum + item.cantidad, 0);
            return `<tr><td>${Helpers.fmtDateTime(f.fecha)}</td><td><b>${f.numero}</b></td><td>${Helpers.esc(f.clienteNombre)}</td>
            <td>${Helpers.esc(f.usuario)}</td>
            <td style="text-align:center"><span class="badge navy">${totalItems}</span></td>
            <td>${Helpers.fmt(f.total)}</td><td>${Helpers.cap(f.metodo)}</td>
            <td>${Helpers.estadoBadge(f.estado)}</td></tr>`;
          }).join('') : Helpers.emptyRow('No hay ventas en este período', '')}
        </tbody></table>
      </div>
    </div>

    <!-- ABONOS -->
    <div class="panel">
      <div class="panel-head"><h3> Abonos y pagos de crédito recibidos</h3></div>
      <div class="panel-body flush table-wrap">
        <table><thead><tr><th>Factura</th><th>Cliente</th><th>Cobrado por</th><th>Monto</th><th>Método</th><th>Fecha</th></tr></thead>
        <tbody>${abonos.length ? abonos.sort((a, b) => new Date(b.fecha) - new Date(a.fecha)).map(a => `
            <tr><td><b>${a.facturaNumero}</b></td><td>${Helpers.esc(a.clienteNombre)}</td><td>${Helpers.esc(a.usuario)}</td><td>${Helpers.fmt(a.monto)}</td><td>${Helpers.cap(a.metodo || 'efectivo')}</td><td>${Helpers.fmtDateTime(a.fecha)}</td></tr>
          `).join('') : Helpers.emptyRow('No hay abonos en este período', '')}
        </tbody></table>
      </div>
    </div>

    <!-- CIERRES -->
    <div class="panel"><div class="panel-head"><h3> Cierres de caja</h3></div>
    <div class="panel-body flush table-wrap">
      <table><thead><tr><th>Fecha</th><th>Usuario</th><th>Ventas sistema</th><th>Contado</th><th>Diferencia</th><th>Estado</th><th>Ajuste nómina</th></tr></thead>
      <tbody>${cierres.length ? cierres.sort((a, b) => new Date(b.fecha) - new Date(a.fecha)).map(c => {
        const estado = c.estado || (c.diferencia < -0.009 ? 'faltante' : c.diferencia > 0.009 ? 'sobrante' : 'exacto');
        const estadoBadge = { exacto: '<span class="badge ok"> Sin faltante</span>', faltante: '<span class="badge danger"> Falta dinero</span>', sobrante: '<span class="badge teal"> Dinero de más</span>' }[estado];
        const ajuste = estado === 'faltante'
          ? `<span style="color:var(--danger);font-weight:700">− ${Helpers.fmt(Math.abs(c.diferencia))}</span>${c.motivoFaltante ? `<div style="font-size:11px;color:var(--muted)">${Helpers.esc(c.motivoFaltante)}</div>` : ''}`
          : estado === 'sobrante'
            ? `<span style="color:var(--teal-dark);font-weight:700">+ ${Helpers.fmt(c.diferencia)}</span>`
            : '—';
        return `<tr><td>${Helpers.fmtDateTime(c.fecha)}</td><td>${Helpers.esc(c.usuario)}</td><td>${Helpers.fmt(c.ventasSistema)}</td><td>${Helpers.fmt(c.contado)}</td>
        <td><span class="badge ${Math.abs(c.diferencia) < 0.01 ? 'ok' : 'danger'}">${Helpers.fmt(c.diferencia)}</span></td>
        <td>${estadoBadge}</td>
        <td>${ajuste}</td></tr>`;
      }).join('') : Helpers.emptyRow('No hay cierres en este período', '')}</tbody></table>
    </div></div>`;
  },

  // =====================================================================
  // VISTA CAJERO/VENDEDOR: día actual
  // =====================================================================
  cuadreResultadosUsuario() {
    const session = AuthService.session();
    const username = session?.username;
    const hoyISO = Helpers.todayISO();

    const facturas = DB.get('facturas').filter(f => 
      f.usuario === username && 
      (f.fecha || '').slice(0, 10) === hoyISO && 
      !f.anulada
    );
    
    const ventas = facturas.filter(f => f.estado === 'pagada');
    const totalVentas = ventas.reduce((a, f) => a + f.total, 0);
    const creditos = facturas.filter(f => f.metodo === 'credito');
    const totalCreditos = creditos.reduce((a, f) => a + f.total, 0);
    const abonos = (DB.get('abonos') || []).filter(a => 
      a.usuario === username && 
      (a.fecha || '').slice(0, 10) === hoyISO
    );
    const totalAbonos = abonos.reduce((a, x) => a + x.monto, 0);
    const cierres = (DB.get('cierres') || []).filter(c => 
      c.usuarioUsername === username && 
      (c.fecha || '').slice(0, 10) === hoyISO
    );

    const detalleProductos = this._getDetalleProductos(ventas);

    return `
    <div style="background:var(--bg);padding:10px 16px;border-radius:8px;margin-bottom:16px;font-size:13px;color:var(--muted)">
       Hoy: <b>${Helpers.fmtDate(hoyISO)}</b> ·  ${Helpers.esc(session?.name || username)}
    </div>

    <div class="kpis">
      <div class="kpi teal"><div class="label"> Mis ventas hoy</div><div class="value">${Helpers.fmt(totalVentas)}</div></div>
      <div class="kpi ok"><div class="label"> Mis abonos cobrados hoy</div><div class="value">${Helpers.fmt(totalAbonos)}</div></div>
      <div class="kpi warn"><div class="label"> Ventas a crédito (no cobradas)</div><div class="value">${Helpers.fmt(totalCreditos)}</div></div>
      <div class="kpi navy"><div class="label"> Total recibido hoy</div><div class="value">${Helpers.fmt(totalVentas + totalAbonos)}</div></div>
    </div>

    <!-- DETALLE DE PRODUCTOS VENDIDOS HOY -->
    <div class="panel">
      <div class="panel-head">
        <div>
          <h3> Mis productos vendidos hoy</h3>
          <div class="desc">${ventas.length} factura(s) · ${detalleProductos.totalItems} producto(s) vendidos</div>
        </div>
      </div>
      <div class="panel-body flush table-wrap">
        <table>
          <thead>
            <tr>
              <th>Producto</th>
              <th style="text-align:center">Cantidad</th>
              <th style="text-align:center">Precio</th>
              <th style="text-align:right">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            ${detalleProductos.items.length ? detalleProductos.items.map(item => `
              <tr>
                <td><b>${Helpers.esc(item.nombre)}</b></td>
                <td style="text-align:center"><span class="badge teal">${item.cantidad}</span></td>
                <td style="text-align:center">${Helpers.fmt(item.precio)}</td>
                <td style="text-align:right">${Helpers.fmt(item.total)}</td>
              </tr>
            `).join('') : Helpers.emptyRow('No has vendido productos hoy', '')}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="3" style="text-align:right;font-weight:700;border-top:2px solid var(--line)">TOTAL PRODUCTOS</td>
              <td style="text-align:right;font-weight:700;border-top:2px solid var(--line)">${detalleProductos.totalItems}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>

    <!-- VENTAS DE HOY -->
    <div class="panel">
      <div class="panel-head"><div><h3> Mis ventas de hoy</h3><div class="desc">${Helpers.fmtDate(hoyISO)}</div></div></div>
      <div class="panel-body flush">
        ${ventas.length ? ventas.sort((a, b) => new Date(b.fecha) - new Date(a.fecha)).map(f => {
          const totalItems = f.items.reduce((sum, item) => sum + item.cantidad, 0);
          return `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid var(--line)">
            <div>
              <div style="font-weight:700;font-size:13px">${f.numero} — ${Helpers.esc(f.clienteNombre)}</div>
              <div style="font-size:12px;color:var(--muted);margin-top:2px">
                ${Helpers.cap(f.metodo)} · ${totalItems} producto(s) · ${Helpers.fmtDateTime(f.fecha)}
              </div>
            </div>
            <div style="font-weight:700;font-size:15px;color:var(--teal)">${Helpers.fmt(f.total)}</div>
          </div>`;
        }).join('') : '<div style="padding:20px;text-align:center;color:var(--muted)">No has vendido hoy.</div>'}
      </div>
    </div>

    <!-- ABONOS -->
    <div class="panel">
      <div class="panel-head"><h3> Mis abonos y pagos de crédito recibidos hoy</h3></div>
      <div class="panel-body flush table-wrap">
        <table><thead><tr><th>Factura</th><th>Cliente</th><th>Monto</th><th>Método</th><th>Fecha</th></tr></thead>
        <tbody>${abonos.length ? abonos.sort((a, b) => new Date(b.fecha) - new Date(a.fecha)).map(a => `
            <tr><td><b>${a.facturaNumero}</b></td><td>${Helpers.esc(a.clienteNombre)}</td><td>${Helpers.fmt(a.monto)}</td><td>${Helpers.cap(a.metodo || 'efectivo')}</td><td>${Helpers.fmtDateTime(a.fecha)}</td></tr>
          `).join('') : Helpers.emptyRow('No hay abonos hoy', '')}
        </tbody></table>
      </div>
    </div>

    <!-- CIERRES -->
    <div class="panel"><div class="panel-head"><h3> Mis cierres de caja</h3></div>
    <div class="panel-body flush table-wrap">
      <table><thead><tr><th>Fecha</th><th>Ventas sistema</th><th>Contado</th><th>Diferencia</th><th>Estado</th><th>Ajuste nómina</th></tr></thead>
      <tbody>${cierres.length ? cierres.sort((a, b) => new Date(b.fecha) - new Date(a.fecha)).map(c => {
        const estado = c.estado || (c.diferencia < -0.009 ? 'faltante' : c.diferencia > 0.009 ? 'sobrante' : 'exacto');
        const estadoBadge = { exacto: '<span class="badge ok"> Sin faltante</span>', faltante: '<span class="badge danger"> Falta dinero</span>', sobrante: '<span class="badge teal"> Dinero de más</span>' }[estado];
        const ajuste = estado === 'faltante'
          ? `<span style="color:var(--danger);font-weight:700">− ${Helpers.fmt(Math.abs(c.diferencia))}</span>${c.motivoFaltante ? `<div style="font-size:11px;color:var(--muted)">${Helpers.esc(c.motivoFaltante)}</div>` : ''}`
          : estado === 'sobrante'
            ? `<span style="color:var(--teal-dark);font-weight:700">+ ${Helpers.fmt(c.diferencia)}</span>`
            : '—';
        return `<tr><td>${Helpers.fmtDateTime(c.fecha)}</td><td>${Helpers.fmt(c.ventasSistema)}</td><td>${Helpers.fmt(c.contado)}</td>
        <td><span class="badge ${Math.abs(c.diferencia) < 0.01 ? 'ok' : 'danger'}">${Helpers.fmt(c.diferencia)}</span></td>
        <td>${estadoBadge}</td>
        <td>${ajuste}</td></tr>`;
      }).join('') : Helpers.emptyRow('No hay cierres hoy', '')}</tbody></table>
    </div></div>`;
  },

  // =====================================================================
  // Obtener detalle de productos vendidos
  // =====================================================================
  _getDetalleProductos(ventas, filtroEmpleado) {
    const mapaProductos = {};
    let totalItems = 0;

    ventas.forEach(factura => {
      if (filtroEmpleado && filtroEmpleado !== 'todos' && factura.usuario !== filtroEmpleado) {
        return;
      }
      (factura.items || []).forEach(item => {
        const nombre = item.nombre || 'Producto sin nombre';
        if (!mapaProductos[nombre]) {
          mapaProductos[nombre] = {
            nombre: nombre,
            cantidad: 0,
            precio: item.precio || 0,
            total: 0
          };
        }
        mapaProductos[nombre].cantidad += item.cantidad || 0;
        mapaProductos[nombre].total += (item.precio || 0) * (item.cantidad || 0);
        totalItems += item.cantidad || 0;
      });
    });

    const items = Object.values(mapaProductos)
      .sort((a, b) => b.cantidad - a.cantidad);

    return { items, totalItems };
  },

  // =====================================================================
  // RESUMEN PERSONAL
  // =====================================================================
  resumenPersonal() {
    const session = AuthService.session();
    if (!session) return '';
    const caja = CajaService.getEstado();
    const username = session.username;

    const facturas = DB.get('facturas');
    const misFacturasHoy = facturas.filter(f => f.usuario === username && Helpers.isToday(f.fecha) && !f.anulada);

    const porMetodo = (m) => misFacturasHoy.filter(f => f.metodo === m).reduce((a, f) => a + f.total, 0);
    const ventasEfectivo = porMetodo('efectivo');
    const ventasTarjeta = porMetodo('tarjeta');
    const ventasTransferencia = porMetodo('transferencia');
    const ventasCredito = porMetodo('credito');
    const totalVendidoHoy = misFacturasHoy.reduce((a, f) => a + f.total, 0);
    const cantidadVentas = misFacturasHoy.length;

    const totalProductosHoy = misFacturasHoy.reduce((sum, f) => {
      return sum + (f.items || []).reduce((s, item) => s + (item.cantidad || 0), 0);
    }, 0);

    const abonosHoy = (DB.get('abonos') || []).filter(a => a.usuario === username && Helpers.isToday(a.fecha));
    const abonosEfectivo = abonosHoy.filter(a => (a.metodo || 'efectivo') === 'efectivo').reduce((a, x) => a + x.monto, 0);
    const totalAbonos = abonosHoy.reduce((a, x) => a + x.monto, 0);

    const gastosHoy = (DB.get('gastos') || []).filter(g => g.usuario === username && Helpers.isToday(g.fecha));
    const gastosEfectivo = gastosHoy.filter(g => g.metodo === 'efectivo');
    const totalGastosEfectivo = gastosEfectivo.reduce((a, g) => a + g.monto, 0);

    const pagosSuplidoresHoy = (DB.get('pagosSuplidores') || []).filter(p => p.usuario === username && Helpers.isToday(p.fecha));
    const pagosSuplidoresEfectivo = pagosSuplidoresHoy.filter(p => p.metodo === 'efectivo');
    const totalPagosSuplidoresEfectivo = pagosSuplidoresEfectivo.reduce((a, p) => a + p.monto, 0);

    if (!caja.abierta && !cantidadVentas && !gastosHoy.length) return '';

    return `
    <div class="panel" style="margin-bottom:14px">
      <div class="panel-head"><div><h3> Mi resumen de caja</h3><div class="desc">${Helpers.esc(session.name)} · ${caja.abierta ? `Abierta desde ${Helpers.fmtDateTime(caja.fechaApertura)}` : 'Caja cerrada'}</div></div></div>
      <div class="panel-body">
        <div class="kpis" style="margin-bottom:14px">
          <div class="kpi navy"><div class="label"> Abrí caja con</div><div class="value">${Helpers.fmt(caja.fondoInicial || 0)}</div></div>
          <div class="kpi teal"><div class="label"> Vendí hoy (${cantidadVentas} venta${cantidadVentas === 1 ? '' : 's'})</div><div class="value">${Helpers.fmt(totalVendidoHoy)}</div></div>
          <div class="kpi ok"><div class="label"> Productos vendidos</div><div class="value">${totalProductosHoy}</div></div>
          <div class="kpi warn"><div class="label"> Pagué en servicios (efectivo)</div><div class="value">${Helpers.fmt(totalGastosEfectivo)}</div></div>
          <div class="kpi ok"><div class="label"> Se espera en caja</div><div class="value">${Helpers.fmt(caja.totalVentas || 0)}</div></div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;background:var(--bg);padding:14px;border-radius:8px;margin-bottom:14px">
          <div><div style="font-size:11px;color:var(--muted);text-transform:uppercase"> Efectivo</div><div style="font-weight:700;font-size:15px">${Helpers.fmt(ventasEfectivo)}</div></div>
          <div><div style="font-size:11px;color:var(--muted);text-transform:uppercase"> Tarjeta</div><div style="font-weight:700;font-size:15px">${Helpers.fmt(ventasTarjeta)}</div></div>
          <div><div style="font-size:11px;color:var(--muted);text-transform:uppercase"> Transferencia</div><div style="font-weight:700;font-size:15px">${Helpers.fmt(ventasTransferencia)}</div></div>
          <div><div style="font-size:11px;color:var(--muted);text-transform:uppercase"> Crédito (no cobrado)</div><div style="font-weight:700;font-size:15px;color:var(--muted)">${Helpers.fmt(ventasCredito)}</div></div>
          <div><div style="font-size:11px;color:var(--muted);text-transform:uppercase"> Abonos cobrados</div><div style="font-weight:700;font-size:15px">${Helpers.fmt(totalAbonos)}</div></div>
          <div><div style="font-size:11px;color:var(--muted);text-transform:uppercase">└ en efectivo</div><div style="font-weight:700;font-size:15px">${Helpers.fmt(abonosEfectivo)}</div></div>
        </div>

        <div style="background:#eef1f8;padding:12px 14px;border-radius:8px;border-left:4px solid var(--navy);margin-bottom:${gastosEfectivo.length ? '14px' : '0'};font-size:13px">
          <b>${Helpers.fmt(caja.fondoInicial || 0)}</b> (fondo inicial) + <b>${Helpers.fmt(ventasEfectivo + abonosEfectivo)}</b> (cobrado en efectivo)
          ${totalGastosEfectivo > 0 ? `− <b>${Helpers.fmt(totalGastosEfectivo)}</b> (pagos de servicio)` : ''}
          ${totalPagosSuplidoresEfectivo > 0 ? `− <b>${Helpers.fmt(totalPagosSuplidoresEfectivo)}</b> (pagos a suplidores)` : ''}
          = <b style="color:var(--ok)">${Helpers.fmt(caja.totalVentas || 0)}</b> esperado al cerrar
        </div>

        ${gastosEfectivo.length ? `
        <div style="border-top:1px solid var(--line);padding-top:12px">
          <div style="font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:8px"> Pagos de servicio que hice en efectivo hoy</div>
          <table><thead><tr><th>Hora</th><th>Concepto</th><th>Categoría</th><th style="text-align:right">Monto</th></tr></thead>
          <tbody>${gastosEfectivo.map(g => `
            <tr><td>${Helpers.fmtDateTime(g.fecha)}</td><td>${Helpers.esc(g.concepto)}</td><td>${Helpers.esc(g.categoria)}</td><td style="text-align:right">− ${Helpers.fmt(g.monto)}</td></tr>
          `).join('')}</tbody></table>
        </div>` : ''}
      </div>
    </div>`;
  },

  // =====================================================================
  // CIERRE DE CAJA
  // =====================================================================
  cierre() {
    const caja = CajaService.getEstado();
    const esAdmin = AuthService.isAdmin();
    const resumen = esAdmin ? CajaTemplates._estadoCajaAdmin(caja) : CajaTemplates.resumenPersonal();
    if (caja.abierta) {
      return resumen + `
      <div style="text-align:center;padding:12px;background:var(--warn-bg);border-radius:8px;margin-top:12px">
        ${AuthService.puedeCerrarCaja() ? '<button class="btn btn-danger" onclick="CajaModule.cerrarCaja()"> Realizar cierre de caja</button>' : '<span style="color:var(--muted)">No tienes permiso para cerrar la caja</span>'}
      </div>`;
    } else {
      return resumen + `
      <div style="text-align:center;padding:12px;background:var(--teal-light);border-radius:8px;margin-top:12px">
        ${AuthService.puedeAbrirCaja() ? '<button class="btn btn-teal" onclick="CajaModule.abrirCaja()"> Abrir caja</button>' : '<span style="color:var(--muted)">No tienes permiso para abrir la caja</span>'}
      </div>`;
    }
  },

  // =====================================================================
  // ESTADO DE CAJA PARA ADMIN
  // =====================================================================
  _estadoCajaAdmin(caja) {
    return `
    <div class="panel" style="margin-bottom:14px">
      <div class="panel-head"><div><h3> Estado de tu caja</h3><div class="desc">${caja.abierta ? `Abierta desde ${Helpers.fmtDateTime(caja.fechaApertura)}` : 'Caja cerrada'}</div></div></div>
      <div class="panel-body">
        <div class="kpis">
          <div class="kpi navy"><div class="label"> Abriste con</div><div class="value">${Helpers.fmt(caja.fondoInicial || 0)}</div></div>
          <div class="kpi ok"><div class="label"> Se espera en caja</div><div class="value">${Helpers.fmt(caja.totalVentas || 0)}</div></div>
        </div>
        <div style="font-size:12px;color:var(--muted);margin-top:6px">Para ver el detalle completo de ventas por empleado y periodo, consulta <b> Cuadre de Caja</b>.</div>
      </div>
    </div>`;
  }
};

// ⭐ ASIGNAR FUNCIONES AL CAJAMODULE
CajaModule.renderCuadre = CajaTemplates.cuadre;
CajaModule.renderCierre = CajaTemplates.cierre;
CajaModule._resetFechas = CajaTemplates._resetFechas;

window.CajaTemplates = CajaTemplates;
console.log(' CajaTemplates cargado correctamente con selector de rango de fechas');