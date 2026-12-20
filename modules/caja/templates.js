/* =====================================================================
   MÓDULO: CAJA - Templates HTML (MEJORADO v2)
   Cuadre con pestañas: Productos / Ventas / Cierres
   ===================================================================== */

const CajaTemplates = {
  // =====================================================================
  // CUADRE PRINCIPAL
  // =====================================================================
  cuadre() {
    const esAdmin = AuthService.isAdmin();
    const sesion = AuthService.session();
    const usuarios = AuthService.getUsers();
    const empleados = Object.entries(usuarios)
      .filter(([u, d]) => d.role !== ROLES.ADMIN)
      .map(([u, d]) => ({ username: u, name: d.name, role: d.role }));

    const fechaHoy = Helpers.todayLocalISO();
    const modoInicial = 'productos-fecha';
    CajaModule._cuadreModo = modoInicial;

    // Admin: puede ver a todos o filtrar por empleado. Resto: solo su propio cuadre.
    const filtroEmpleado = esAdmin ? `
          <div class="field" style="min-width:200px;margin:0">
            <label>Cajero / Vendedor</label>
            <select id="cuadreFiltroEmpleado" onchange="CajaModule.refrescarCuadre()">
              <option value="todos"> Todos los empleados</option>
              ${empleados.map(e => `<option value="${Helpers.esc(e.username)}">${Helpers.esc(e.name)} (${ROLE_LABELS[e.role] || e.role})</option>`).join('')}
            </select>
          </div>` : '';

    return `
      <div class="panel" style="margin-bottom:14px">
        <div class="panel-head">
          <div>
            <h3> Filtrar cuadre</h3>
            <div class="desc">${esAdmin ? 'Selecciona un empleado y una fecha para consultar ventas y cierres' : 'Selecciona una fecha para consultar tu cuadre'}</div>
          </div>
        </div>
        <div class="panel-body" style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-end">
          ${filtroEmpleado}
          <div class="field" style="min-width:160px;margin:0">
            <label> Fecha</label>
            <input type="date" id="cuadreFecha" value="${fechaHoy}" onchange="CajaModule.refrescarCuadre()" style="padding:8px 12px;border:1px solid var(--line);border-radius:6px;width:100%">
          </div>
          <div style="display:flex;gap:8px;align-items:center;padding-bottom:2px">
            <button class="btn btn-outline btn-sm" onclick="CajaModule.refrescarCuadre()"> Aplicar filtro</button>
            <button class="btn btn-outline btn-sm" onclick="CajaModule._resetFechas()">↺ Hoy</button>
          </div>
        </div>
      </div>
      <div id="cuadreResultados">${CajaTemplates.cuadreResultadosAdmin(esAdmin ? 'todos' : sesion?.username, fechaHoy, modoInicial)}</div>`;
  },

  // =====================================================================
  // RESETEAR FECHAS
  // =====================================================================
  _resetFechas() {
    const f = document.getElementById('cuadreFecha');
    if (f) f.value = Helpers.todayLocalISO();
    CajaModule.refrescarCuadre();
  },

  // =====================================================================
  // VISTA ADMIN CON PESTAÑAS
  // =====================================================================
  cuadreResultadosAdmin(empleadoFiltro, fechaISO, modo, productoFiltro) {
    if (!fechaISO) {
      fechaISO = document.getElementById('cuadreFecha')?.value || Helpers.todayLocalISO();
    }
    // Seguridad: quien no es admin solo puede ver sus propios datos
    if (!AuthService.isAdmin()) empleadoFiltro = AuthService.session()?.username;
    modo = modo || CajaModule._cuadreModo || 'productos-fecha';
    productoFiltro = productoFiltro || 'todos';

    // Comparación por día LOCAL (no UTC) para que no se corra la fecha de noche.
    const enRango = (iso) => !!iso && Helpers.localDateOf(iso) === fechaISO;
    const porEmpleado = (u) => empleadoFiltro === 'todos' || u === empleadoFiltro;

    const facturas = DB.get('facturas');
    const ventas = facturas.filter(f => enRango(f.fecha) && f.estado === 'pagada' && !f.anulada && porEmpleado(f.usuario));
    const creditos = facturas.filter(f => enRango(f.fecha) && f.metodo === 'credito' && !f.anulada && porEmpleado(f.usuario));
    const abonos = (DB.get('abonos') || []).filter(a => enRango(a.fecha) && porEmpleado(a.usuario));
    const cierres = (DB.get('cierres') || []).filter(c => enRango(c.fecha) && porEmpleado(c.usuarioUsername));

    const fmtFecha = (iso) => {
      if (!iso) return '—';
      const d = new Date(iso + 'T00:00:00');
      return d.toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' });
    };

    let contenido = '';
    if (modo.startsWith('productos')) {
      contenido = this._renderProductos(ventas, modo, productoFiltro);
    } else if (modo.startsWith('ventas')) {
      contenido = this._renderVentas(ventas, creditos, modo);
    } else if (modo.startsWith('cierres')) {
      contenido = this._renderCierres(cierres, modo);
    }

    return `
    <div style="background:var(--bg);padding:10px 16px;border-radius:8px;margin-bottom:14px;font-size:13px;color:var(--muted)">
       Fecha: <b>${fmtFecha(fechaISO)}</b>
      ${empleadoFiltro !== 'todos' ? ` ·  ${Helpers.esc(empleadoFiltro)}` : ' ·  Todos los empleados'}
    </div>

    <div class="cuadre-tabs">
      <button class="cuadre-tab ${modo.startsWith('productos') ? 'active' : ''}" data-modo="productos-fecha" onclick="CajaModule.refrescarCuadre('productos-fecha')">📦 Productos vendidos</button>
      <button class="cuadre-tab ${modo.startsWith('ventas') ? 'active' : ''}" data-modo="ventas-fecha" onclick="CajaModule.refrescarCuadre('ventas-fecha')">🧾 Detalle de ventas</button>
      <button class="cuadre-tab ${modo.startsWith('cierres') ? 'active' : ''}" data-modo="cierres-fecha" onclick="CajaModule.refrescarCuadre('cierres-fecha')">💰 Cierres de caja</button>
    </div>

    ${modo.startsWith('productos') ? `
      <div class="cuadre-tabs" style="background:transparent;padding:0;border:none;margin-bottom:14px">
        <button class="cuadre-tab ${modo === 'productos-fecha' ? 'active' : ''}" data-modo="productos-fecha" onclick="CajaModule.refrescarCuadre('productos-fecha')">Por fecha</button>
        <button class="cuadre-tab ${modo === 'productos-producto' ? 'active' : ''}" data-modo="productos-producto" onclick="CajaModule.refrescarCuadre('productos-producto')">Por producto</button>
        <button class="cuadre-tab ${modo === 'productos-top' ? 'active' : ''}" data-modo="productos-top" onclick="CajaModule.refrescarCuadre('productos-top')">🏆 TOP</button>
      </div>` : ''}
    ${modo.startsWith('ventas') ? `
      <div class="cuadre-tabs" style="background:transparent;padding:0;border:none;margin-bottom:14px">
        <button class="cuadre-tab ${modo === 'ventas-fecha' ? 'active' : ''}" data-modo="ventas-fecha" onclick="CajaModule.refrescarCuadre('ventas-fecha')">Por fecha</button>
        <button class="cuadre-tab ${modo === 'ventas-usuario' ? 'active' : ''}" data-modo="ventas-usuario" onclick="CajaModule.refrescarCuadre('ventas-usuario')">Por usuario</button>
        <button class="cuadre-tab ${modo === 'ventas-top' ? 'active' : ''}" data-modo="ventas-top" onclick="CajaModule.refrescarCuadre('ventas-top')">🏆 Usuario TOP</button>
      </div>` : ''}
    ${modo.startsWith('cierres') ? `
      <div class="cuadre-tabs" style="background:transparent;padding:0;border:none;margin-bottom:14px">
        <button class="cuadre-tab ${modo === 'cierres-fecha' ? 'active' : ''}" data-modo="cierres-fecha" onclick="CajaModule.refrescarCuadre('cierres-fecha')">Por fecha</button>
        <button class="cuadre-tab ${modo === 'cierres-usuario' ? 'active' : ''}" data-modo="cierres-usuario" onclick="CajaModule.refrescarCuadre('cierres-usuario')">Por usuario</button>
        <button class="cuadre-tab ${modo === 'cierres-promedio' ? 'active' : ''}" data-modo="cierres-promedio" onclick="CajaModule.refrescarCuadre('cierres-promedio')"> Hora promedio</button>
      </div>` : ''}

    ${contenido}`;
  },

  // =====================================================================
  // PRODUCTOS VENDIDOS
  // =====================================================================
  _renderProductos(ventas, modo, productoFiltro) {
    const detalle = this._getDetalleProductos(ventas);
    const totalVendido = ventas.reduce((a, f) => a + f.total, 0);
    const top = detalle.items[0];

    const kpis = `
      <div class="cuadre-kpis">
        <div class="cuadre-kpi">
          <div class="ck-label">Total facturado</div>
          <div class="ck-value">${Helpers.fmt(totalVendido)}</div>
          <div class="ck-sub">${ventas.length} factura(s)</div>
        </div>
        <div class="cuadre-kpi">
          <div class="ck-label">Productos vendidos</div>
          <div class="ck-value">${detalle.totalItems}</div>
          <div class="ck-sub">unidades totales</div>
        </div>
        ${top ? `
          <div class="cuadre-kpi is-top">
            <div class="ck-label">🏆 Producto TOP</div>
            <div class="ck-value" style="font-size:15px">${Helpers.esc(top.nombre)}</div>
            <div class="ck-sub">${top.cantidad} u. · ${Helpers.fmt(top.total)}</div>
          </div>` : ''}
      </div>`;

    if (modo === 'productos-fecha') {
      return kpis + `
        <div class="panel">
          <div class="panel-head">
            <div><h3>Productos vendidos</h3><div class="desc">${detalle.items.length} producto(s) distintos</div></div>
          </div>
          <div class="panel-body flush table-wrap">
            <table>
              <thead><tr><th>Producto</th><th style="text-align:center">Cantidad</th><th style="text-align:center">Precio</th><th style="text-align:right">Subtotal</th></tr></thead>
              <tbody>
                ${detalle.items.length ? detalle.items.map(item => `
                  <tr>
                    <td><b>${Helpers.esc(item.nombre)}</b></td>
                    <td style="text-align:center"><span class="badge teal">${item.cantidad}</span></td>
                    <td style="text-align:center">${Helpers.fmt(item.precio)}</td>
                    <td style="text-align:right">${Helpers.fmt(item.total)}</td>
                  </tr>`).join('') : Helpers.emptyRow('No hay productos vendidos en este período', '')}
              </tbody>
              <tfoot>
                <tr>
                  <td colspan="2" style="text-align:right;font-weight:700;border-top:2px solid var(--line)">TOTAL</td>
                  <td style="text-align:center;border-top:2px solid var(--line)">${detalle.items.length}</td>
                  <td style="text-align:right;font-weight:700;border-top:2px solid var(--line)">${Helpers.fmt(totalVendido)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>`;
    }

    if (modo === 'productos-producto') {
      const productos = detalle.items.map(i => i.nombre);
      const productoActual = productoFiltro !== 'todos' ? productoFiltro : (productos[0] || '');

      const historial = [];
      ventas.forEach(f => {
        (f.items || []).forEach(it => {
          if (it.nombre === productoActual) {
            historial.push({
              fecha: f.fecha,
              factura: f.numero,
              cliente: f.clienteNombre,
              usuario: f.usuario,
              cantidad: it.cantidad,
              precio: it.precio,
              subtotal: it.precio * it.cantidad
            });
          }
        });
      });
      const totalProducto = historial.reduce((a, h) => a + h.subtotal, 0);
      const cantProducto = historial.reduce((a, h) => a + h.cantidad, 0);

      return kpis + `
        <div class="panel" style="margin-bottom:14px">
          <div class="panel-body" style="display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap">
            <div class="field" style="flex:1;min-width:220px;margin:0">
              <label>Producto</label>
              <select id="cuadreFiltroProducto" onchange="CajaModule.refrescarCuadre('productos-producto')">
                ${productos.map(p => `<option value="${Helpers.esc(p)}" ${p === productoActual ? 'selected' : ''}>${Helpers.esc(p)}</option>`).join('')}
              </select>
            </div>
          </div>
        </div>

        <div class="cuadre-kpis">
          <div class="cuadre-kpi">
            <div class="ck-label">Unidades vendidas</div>
            <div class="ck-value">${cantProducto}</div>
          </div>
          <div class="cuadre-kpi">
            <div class="ck-label">Total facturado</div>
            <div class="ck-value">${Helpers.fmt(totalProducto)}</div>
          </div>
          <div class="cuadre-kpi">
            <div class="ck-label">Nº de ventas</div>
            <div class="ck-value">${historial.length}</div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h3>Historial — ${Helpers.esc(productoActual || '—')}</h3></div>
          <div class="panel-body flush table-wrap">
            <table>
              <thead><tr><th>Fecha</th><th>Factura</th><th>Cliente</th><th>Usuario</th><th style="text-align:center">Cant.</th><th style="text-align:right">Subtotal</th></tr></thead>
              <tbody>
                ${historial.length ? historial.sort((a, b) => new Date(b.fecha) - new Date(a.fecha)).map(h => `
                  <tr>
                    <td>${Helpers.fmtDateTime(h.fecha)}</td>
                    <td><b>${h.factura}</b></td>
                    <td>${Helpers.esc(h.cliente)}</td>
                    <td>${Helpers.esc(h.usuario)}</td>
                    <td style="text-align:center">${h.cantidad}</td>
                    <td style="text-align:right">${Helpers.fmt(h.subtotal)}</td>
                  </tr>`).join('') : Helpers.emptyRow('No se ha vendido este producto en el período', '')}
              </tbody>
            </table>
          </div>
        </div>`;
    }

    if (modo === 'productos-top') {
      return kpis + `
        <div class="panel">
          <div class="panel-head">
            <div><h3>🏆 Productos más vendidos</h3><div class="desc">Ordenados por unidades vendidas</div></div>
          </div>
          <div class="panel-body">
            <div class="cuadre-rank">
              ${detalle.items.length ? detalle.items.map((item, i) => `
                <div class="cuadre-rank-row ${i === 0 ? 'is-first' : ''}">
                  <div class="cuadre-rank-pos">${i + 1}</div>
                  <div class="cuadre-rank-name">${Helpers.esc(item.nombre)}</div>
                  <div class="cuadre-rank-amount">${Helpers.fmt(item.total)}</div>
                  <div class="cuadre-rank-qty">${item.cantidad} u.</div>
                </div>`).join('') : '<div class="cuadre-empty"><span class="ic">📦</span>No hay ventas en esta fecha</div>'}
            </div>
          </div>
        </div>`;
    }

    return kpis;
  },

  // =====================================================================
  // DETALLE DE VENTAS
  // =====================================================================
  _renderVentas(ventas, creditos, modo) {
    const todas = [...ventas, ...creditos];
    const totalFacturado = ventas.reduce((a, f) => a + f.total, 0);

    const porUsuario = {};
    ventas.forEach(f => {
      if (!porUsuario[f.usuario]) porUsuario[f.usuario] = { usuario: f.usuario, total: 0, count: 0 };
      porUsuario[f.usuario].total += f.total;
      porUsuario[f.usuario].count += 1;
    });
    const rankingUsuarios = Object.values(porUsuario).sort((a, b) => b.total - a.total);
    const usuarioTop = rankingUsuarios[0];

    const kpis = `
      <div class="cuadre-kpis">
        <div class="cuadre-kpi">
          <div class="ck-label">Total facturado</div>
          <div class="ck-value">${Helpers.fmt(totalFacturado)}</div>
          <div class="ck-sub">${ventas.length} venta(s)</div>
        </div>
        <div class="cuadre-kpi">
          <div class="ck-label">Ticket promedio</div>
          <div class="ck-value">${ventas.length ? Helpers.fmt(totalFacturado / ventas.length) : Helpers.fmt(0)}</div>
        </div>
        ${usuarioTop ? `
          <div class="cuadre-kpi is-top">
            <div class="ck-label">🏆 Usuario TOP</div>
            <div class="ck-value" style="font-size:15px">${Helpers.esc(usuarioTop.usuario)}</div>
            <div class="ck-sub">${usuarioTop.count} ventas · ${Helpers.fmt(usuarioTop.total)}</div>
          </div>` : ''}
      </div>`;

    if (modo === 'ventas-fecha') {
      return kpis + `
        <div class="panel">
          <div class="panel-head"><h3>Detalle de ventas</h3></div>
          <div class="panel-body flush table-wrap">
            <table>
              <thead><tr><th>Fecha</th><th>Factura</th><th>Cliente</th><th>Usuario</th><th style="text-align:center">Items</th><th>Monto</th><th>Método</th><th>Estado</th></tr></thead>
              <tbody>
                ${todas.length ? todas.sort((a, b) => new Date(b.fecha) - new Date(a.fecha)).map(f => {
                  const items = f.items.reduce((s, i) => s + i.cantidad, 0);
                  return `<tr>
                    <td>${Helpers.fmtDateTime(f.fecha)}</td>
                    <td><b>${f.numero}</b></td>
                    <td>${Helpers.esc(f.clienteNombre)}</td>
                    <td>${Helpers.esc(f.usuario)}</td>
                    <td style="text-align:center"><span class="badge navy">${items}</span></td>
                    <td>${Helpers.fmt(f.total)}</td>
                    <td>${Helpers.cap(f.metodo)}</td>
                    <td>${Helpers.estadoBadge(f.estado)}</td>
                  </tr>`;
                }).join('') : Helpers.emptyRow('No hay ventas en esta fecha', '')}
              </tbody>
            </table>
          </div>
        </div>`;
    }

    if (modo === 'ventas-usuario') {
      const usuarios = Object.keys(porUsuario).sort();
      return kpis + (usuarios.length ? usuarios.map(u => {
        const ventasU = ventas.filter(f => f.usuario === u).sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
        const totalU = ventasU.reduce((a, f) => a + f.total, 0);
        return `
          <div class="panel">
            <div class="panel-head">
              <div><h3>${Helpers.esc(u)}</h3><div class="desc">${ventasU.length} venta(s) · ${Helpers.fmt(totalU)}</div></div>
            </div>
            <div class="panel-body flush table-wrap">
              <table>
                <thead><tr><th>Fecha</th><th>Factura</th><th>Cliente</th><th>Monto</th><th>Método</th></tr></thead>
                <tbody>
                  ${ventasU.map(f => `<tr>
                    <td>${Helpers.fmtDateTime(f.fecha)}</td>
                    <td><b>${f.numero}</b></td>
                    <td>${Helpers.esc(f.clienteNombre)}</td>
                    <td>${Helpers.fmt(f.total)}</td>
                    <td>${Helpers.cap(f.metodo)}</td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>`;
      }).join('') : '<div class="panel"><div class="panel-body"><div class="cuadre-empty"><span class="ic">🧾</span>Sin ventas en esta fecha</div></div></div>');
    }

    if (modo === 'ventas-top') {
      return kpis + `
        <div class="panel">
          <div class="panel-head"><h3>🏆 Ranking de usuarios</h3></div>
          <div class="panel-body">
            <div class="cuadre-rank">
              ${rankingUsuarios.length ? rankingUsuarios.map((u, i) => `
                <div class="cuadre-rank-row ${i === 0 ? 'is-first' : ''}">
                  <div class="cuadre-rank-pos">${i + 1}</div>
                  <div class="cuadre-rank-name">${Helpers.esc(u.usuario)}</div>
                  <div class="cuadre-rank-amount">${Helpers.fmt(u.total)}</div>
                  <div class="cuadre-rank-qty">${u.count} ventas</div>
                </div>`).join('') : '<div class="cuadre-empty"><span class="ic">🧾</span>Sin ventas en esta fecha</div>'}
            </div>
          </div>
        </div>`;
    }

    return kpis;
  },

  // =====================================================================
  // CIERRES DE CAJA
  // =====================================================================
  _renderCierres(cierres, modo) {
    const totalCierres = cierres.length;
    const montoCerrado = cierres.reduce((a, c) => a + (c.contado || 0), 0);

    const horas = cierres.map(c => {
      if (!c.fecha) return null;
      const d = new Date(c.fecha);
      return d.getHours() * 60 + d.getMinutes();
    }).filter(h => h !== null);
    const promMinutos = horas.length ? Math.round(horas.reduce((a, h) => a + h, 0) / horas.length) : 0;
    const promHoras = Math.floor(promMinutos / 60);
    const promMins = promMinutos % 60;
    const horaPromedioStr = horas.length ? `${String(promHoras).padStart(2, '0')}:${String(promMins).padStart(2, '0')}` : '—';

    const porUsuario = {};
    cierres.forEach(c => {
      const u = c.usuario || c.usuarioUsername || '—';
      porUsuario[u] = (porUsuario[u] || 0) + 1;
    });
    const usuarioTop = Object.entries(porUsuario).sort((a, b) => b[1] - a[1])[0];

    const kpis = `
      <div class="cuadre-kpis">
        <div class="cuadre-kpi">
          <div class="ck-label">Total cierres</div>
          <div class="ck-value">${totalCierres}</div>
        </div>
        <div class="cuadre-kpi">
          <div class="ck-label">Monto cerrado</div>
          <div class="ck-value">${Helpers.fmt(montoCerrado)}</div>
        </div>
        <div class="cuadre-kpi">
          <div class="ck-label"> Hora promedio</div>
          <div class="ck-value">${horaPromedioStr}</div>
          <div class="ck-sub">${horas.length} cierre(s) contados</div>
        </div>
        ${usuarioTop ? `
          <div class="cuadre-kpi is-top">
            <div class="ck-label">🏆 Más cierres</div>
            <div class="ck-value" style="font-size:15px">${Helpers.esc(usuarioTop[0])}</div>
            <div class="ck-sub">${usuarioTop[1]} cierre(s)</div>
          </div>` : ''}
      </div>`;

    const renderTablaCierres = (lista) => `
      <table>
        <thead><tr><th>Fecha</th><th>Hora</th><th>Usuario</th><th>Ventas sistema</th><th>Contado</th><th>Diferencia</th><th>Estado</th></tr></thead>
        <tbody>
          ${lista.length ? lista.sort((a, b) => new Date(b.fecha) - new Date(a.fecha)).map(c => {
            const estado = c.estado || (c.diferencia < -0.009 ? 'faltante' : c.diferencia > 0.009 ? 'sobrante' : 'exacto');
            const badge = { exacto: '<span class="badge ok">Sin faltante</span>', faltante: '<span class="badge danger">Falta dinero</span>', sobrante: '<span class="badge teal">Dinero de más</span>' }[estado];
            const hora = c.fecha ? new Date(c.fecha).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' }) : '—';
            return `<tr>
              <td>${Helpers.fmtDate(c.fecha)}</td>
              <td><b>${hora}</b></td>
              <td>${Helpers.esc(c.usuario || c.usuarioUsername || '—')}</td>
              <td>${Helpers.fmt(c.ventasSistema)}</td>
              <td>${Helpers.fmt(c.contado)}</td>
              <td><span class="badge ${Math.abs(c.diferencia) < 0.01 ? 'ok' : 'danger'}">${Helpers.fmt(c.diferencia)}</span></td>
              <td>${badge}</td>
            </tr>`;
          }).join('') : Helpers.emptyRow('No hay cierres en esta fecha', '')}
        </tbody>
      </table>`;

    if (modo === 'cierres-fecha') {
      return kpis + `
        <div class="panel">
          <div class="panel-head"><h3>Cierres de caja</h3></div>
          <div class="panel-body flush table-wrap">${renderTablaCierres(cierres)}</div>
        </div>`;
    }

    if (modo === 'cierres-usuario') {
      const usuarios = [...new Set(cierres.map(c => c.usuario || c.usuarioUsername))].sort();
      return kpis + (usuarios.length ? usuarios.map(u => {
        const lista = cierres.filter(c => (c.usuario || c.usuarioUsername) === u);
        const total = lista.reduce((a, c) => a + (c.contado || 0), 0);
        return `
          <div class="panel">
            <div class="panel-head">
              <div><h3>${Helpers.esc(u)}</h3><div class="desc">${lista.length} cierre(s) · ${Helpers.fmt(total)}</div></div>
            </div>
            <div class="panel-body flush table-wrap">${renderTablaCierres(lista)}</div>
          </div>`;
      }).join('') : '<div class="panel"><div class="panel-body"><div class="cuadre-empty"><span class="ic">💰</span>Sin cierres</div></div></div>');
    }

    if (modo === 'cierres-promedio') {
      const porHora = {};
      cierres.forEach(c => {
        if (!c.fecha) return;
        const h = new Date(c.fecha).getHours();
        porHora[h] = (porHora[h] || 0) + 1;
      });
      const horasOrdenadas = Object.entries(porHora).sort((a, b) => a[0] - b[0]);
      const maxHora = Math.max(...horasOrdenadas.map(h => h[1]), 1);

      return kpis + `
        <div class="panel">
          <div class="panel-head">
            <div><h3>Distribución de cierres por hora</h3><div class="desc">Cuántos cierres se hacen a cada hora del día</div></div>
          </div>
          <div class="panel-body">
            ${horasOrdenadas.length ? horasOrdenadas.map(([h, count]) => `
              <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
                <div style="width:50px;font-weight:700;font-size:13px">${String(h).padStart(2, '0')}:00</div>
                <div style="flex:1;height:22px;background:var(--surface-2);border-radius:6px;overflow:hidden;position:relative">
                  <div style="height:100%;width:${(count / maxHora) * 100}%;background:linear-gradient(90deg,var(--accent-soft),var(--accent));border-radius:6px;transition:width .3s"></div>
                </div>
                <div style="width:40px;text-align:right;font-weight:650;color:var(--navy)">${count}</div>
              </div>`).join('') : '<div class="cuadre-empty"><span class="ic">🕐</span>Sin datos</div>'}
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h3>Detalle por cierre</h3></div>
          <div class="panel-body flush table-wrap">${renderTablaCierres(cierres)}</div>
        </div>`;
    }

    return kpis;
  },

  // =====================================================================
  // VISTA CAJERO/VENDEDOR: día actual
  // =====================================================================
  cuadreResultadosUsuario() {
    const session = AuthService.session();
    const username = session?.username;
    const hoyISO = Helpers.todayLocalISO();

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
    const historial = CajaTemplates._panelHistorialCierres();
    if (caja.abierta) {
      return resumen + `
      <div style="text-align:center;padding:12px;background:var(--warn-bg);border-radius:8px;margin-top:12px">
        ${AuthService.puedeCerrarCaja() ? '<button class="btn btn-danger" onclick="CajaModule.cerrarCaja()"> Realizar cierre de caja</button>' : '<span style="color:var(--muted)">No tienes permiso para cerrar la caja</span>'}
      </div>` + historial;
    } else {
      return resumen + `
      <div style="text-align:center;padding:12px;background:var(--teal-light);border-radius:8px;margin-top:12px">
        ${AuthService.puedeAbrirCaja() ? '<button class="btn btn-teal" onclick="CajaModule.abrirCaja()"> Abrir caja</button>' : '<span style="color:var(--muted)">No tienes permiso para abrir la caja</span>'}
      </div>` + historial;
    }
  },

  // =====================================================================
  // HISTORIAL DE CIERRES (una sola fecha; por defecto hoy)
  //  - Admin: ve los cierres de todos los usuarios
  //  - Resto: solo los suyos
  // =====================================================================
  _panelHistorialCierres() {
    const esAdmin = AuthService.isAdmin();
    return `
    <div class="panel" style="margin-top:14px">
      <div class="panel-head">
        <div>
          <h3> ${esAdmin ? 'Cierres de caja' : 'Mis cierres de caja'}</h3>
          <div class="desc">${esAdmin ? 'Todos los usuarios' : 'Solo tus cierres'} · filtrado por fecha</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <input type="date" id="cierresFecha" value="${Helpers.todayLocalISO()}" onchange="CajaModule.refrescarCierres()" style="padding:8px 12px;border:1px solid var(--line);border-radius:6px">
          <button class="btn btn-outline btn-sm" onclick="CajaModule.hoyCierres()">↺ Hoy</button>
        </div>
      </div>
      <div class="panel-body flush table-wrap" id="cierresListado">${CajaTemplates.tablaCierresDelDia(Helpers.todayLocalISO())}</div>
    </div>`;
  },

  tablaCierresDelDia(fechaISO) {
    const esAdmin = AuthService.isAdmin();
    const username = AuthService.session()?.username;
    const lista = (DB.get('cierres') || [])
      .filter(c => c.fecha && Helpers.localDateOf(c.fecha) === fechaISO)
      .filter(c => esAdmin || c.usuarioUsername === username)
      .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

    const totVentas = lista.reduce((a, c) => a + (Number(c.ventasSistema) || 0), 0);
    const totContado = lista.reduce((a, c) => a + (Number(c.contado) || 0), 0);
    const totDif = lista.reduce((a, c) => a + (Number(c.diferencia) || 0), 0);
    const kpis = `
      <div class="kpis" style="padding:14px 16px 0">
        <div class="kpi navy"><div class="label"> Cierres</div><div class="value">${lista.length}</div></div>
        <div class="kpi teal"><div class="label"> Total ventas sistema</div><div class="value">${Helpers.fmt(totVentas)}</div></div>
        <div class="kpi ok"><div class="label"> Total contado</div><div class="value">${Helpers.fmt(totContado)}</div></div>
        <div class="kpi ${Math.abs(totDif) < 0.01 ? 'ok' : 'warn'}"><div class="label"> Diferencia total</div><div class="value">${Helpers.fmt(totDif)}</div></div>
      </div>`;

    return kpis + `<table>
      <thead><tr><th>Hora</th>${esAdmin ? '<th>Usuario</th>' : ''}<th>Ventas sistema</th><th>Contado</th><th>Diferencia</th><th>Estado</th></tr></thead>
      <tbody>${lista.length ? lista.map(c => {
        const estado = c.estado || (c.diferencia < -0.009 ? 'faltante' : c.diferencia > 0.009 ? 'sobrante' : 'exacto');
        const badge = { exacto: '<span class="badge ok">Sin faltante</span>', faltante: '<span class="badge danger">Falta dinero</span>', sobrante: '<span class="badge teal">Dinero de más</span>' }[estado];
        const hora = new Date(c.fecha).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' });
        return `<tr>
          <td><b>${hora}</b></td>
          ${esAdmin ? `<td>${Helpers.esc(c.usuario || c.usuarioUsername || '—')}</td>` : ''}
          <td>${Helpers.fmt(c.ventasSistema)}</td>
          <td>${Helpers.fmt(c.contado)}</td>
          <td><span class="badge ${Math.abs(c.diferencia) < 0.01 ? 'ok' : 'danger'}">${Helpers.fmt(c.diferencia)}</span></td>
          <td>${badge}</td>
        </tr>`;
      }).join('') : Helpers.emptyRow('No hay cierres en esta fecha', '')}</tbody>
      ${lista.length ? `<tfoot><tr>
        <td${esAdmin ? ' colspan="2"' : ''} style="font-weight:700;border-top:2px solid var(--line)">TOTAL</td>
        <td style="font-weight:700;border-top:2px solid var(--line)">${Helpers.fmt(totVentas)}</td>
        <td style="font-weight:700;border-top:2px solid var(--line)">${Helpers.fmt(totContado)}</td>
        <td style="font-weight:700;border-top:2px solid var(--line)">${Helpers.fmt(totDif)}</td>
        <td style="border-top:2px solid var(--line)"></td>
      </tr></tfoot>` : ''}
    </table>`;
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
console.log(' CajaTemplates cargado correctamente con pestañas y sub-vistas');