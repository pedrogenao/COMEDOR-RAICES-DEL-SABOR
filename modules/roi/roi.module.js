/* =====================================================================
   MÓDULO: ROI - Rentabilidad (solo admin)
   VERSIÓN COMPLETA - Procesa TODO el flujo del negocio:
   - INGRESOS: Ventas (pagadas) + Abonos de crédito
   - INVERSIÓN: Costo × Cantidad de todos los productos en inventario
   - EGRESOS: De contabilidad (tipo: "egreso")
   ===================================================================== */

console.log(' Cargando RoiModule...');

const RoiModule = {
  filtroAnio: 'todos',
  filtroMes: 'todos',

  _matchFiltro(fechaIso) {
    if (!fechaIso) return false;
    const d = new Date(fechaIso);
    if (this.filtroAnio !== 'todos' && String(d.getFullYear()) !== String(this.filtroAnio)) return false;
    if (this.filtroMes !== 'todos' && String(d.getMonth() + 1) !== String(this.filtroMes)) return false;
    return true;
  },

  _aniosDisponibles() {
    const fechas = [];
    DB.get('facturas').forEach(f => fechas.push(f.fecha));
    (DB.get('contabilidad') || []).forEach(c => fechas.push(c.fecha));
    (DB.get('abonos') || []).forEach(a => fechas.push(a.fecha));
    const anios = new Set(fechas.filter(Boolean).map(f => new Date(f).getFullYear()));
    anios.add(new Date().getFullYear());
    return [...anios].sort((a, b) => b - a);
  },

  render() {
    console.log(' RoiModule.render() ejecutado');
    
    if (!AuthService.can('roi')) {
      console.log(' Acceso denegado');
      return `<p>Acceso denegado.</p>`;
    }

    // ============================================================
    // 1. DATOS
    // ============================================================
    const productos = DB.get('productos');
    const facturas = DB.get('facturas').filter(f => !f.anulada);
    const contabilidad = DB.get('contabilidad') || [];
    const abonos = DB.get('abonos') || [];

    // ⭐ CORREGIDO: Usar RoiModule._matchFiltro en lugar de this._matchFiltro
    const facturasF = facturas.filter(f => RoiModule._matchFiltro(f.fecha));
    const contabilidadF = contabilidad.filter(c => RoiModule._matchFiltro(c.fecha));
    const abonosF = abonos.filter(a => RoiModule._matchFiltro(a.fecha));

    console.log(` Productos: ${productos.length}`);
    console.log(` Facturas filtradas: ${facturasF.length}`);
    console.log(` Contabilidad filtrada: ${contabilidadF.length}`);
    console.log(` Abonos filtrados: ${abonosF.length}`);

    // ============================================================
    // 2. INVERSIÓN = suma (costo × cantidad) de TODOS los productos
    // ============================================================
    const inversionTotal = productos.reduce((acc, p) => {
      return acc + ((p.costo || 0) * (p.cantidad || 0));
    }, 0);
    console.log(` Inversión total: ${inversionTotal}`);

    // ============================================================
    // 3. INGRESOS = Ventas pagadas + Abonos
    // ============================================================
    const ventasPagadas = facturasF.filter(f => f.estado === 'pagada');
    const totalVentas = ventasPagadas.reduce((acc, f) => acc + f.total, 0);
    console.log(` Ventas pagadas: ${totalVentas}`);

    const totalAbonos = abonosF.reduce((acc, a) => acc + (a.monto || 0), 0);
    console.log(` Abonos: ${totalAbonos}`);

    const ingresosTotales = totalVentas + totalAbonos;
    console.log(` Ingresos totales: ${ingresosTotales}`);

    // ============================================================
    // 4. EGRESOS = de contabilidad con tipo "egreso"
    // ============================================================
    const egresos = contabilidadF.filter(c => c.tipo === 'egreso');
    const totalEgresos = egresos.reduce((acc, c) => acc + (c.monto || 0), 0);
    console.log(` Egresos encontrados: ${egresos.length}`);
    console.log(` Total egresos: ${totalEgresos}`);
    
    egresos.forEach(e => {
      console.log(`  - ${e.concepto}: ${Helpers.fmt(e.monto)}`);
    });

    // ============================================================
    // 5. RESULTADOS
    // ============================================================
    const beneficioBruto = totalVentas - inversionTotal;
    const beneficioNeto = ingresosTotales - inversionTotal - totalEgresos;
    const roi = inversionTotal > 0 ? (beneficioNeto / inversionTotal) * 100 : 0;

    console.log(` Beneficio bruto: ${beneficioBruto}`);
    console.log(` Beneficio neto: ${beneficioNeto}`);
    console.log(` ROI: ${roi.toFixed(1)}%`);

    // ============================================================
    // 6. DESGLOSES
    // ============================================================
    const inversionPorCategoria = productos.reduce((acc, p) => {
      const cat = p.categoria || 'Sin categoría';
      acc[cat] = (acc[cat] || 0) + ((p.costo || 0) * (p.cantidad || 0));
      return acc;
    }, {});

    const egresosPorCategoria = {};
    egresos.forEach(e => {
      const cat = e.categoria || 'Otros';
      egresosPorCategoria[cat] = (egresosPorCategoria[cat] || 0) + e.monto;
    });

    const anios = RoiModule._aniosDisponibles();
    const meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

    const estado = roi >= 0 ? ' Rentable' : ' No rentable';
    const estadoColor = roi >= 0 ? 'var(--ok)' : 'var(--danger)';

    // ============================================================
    // 7. RENDER
    // ============================================================
    return `
    <div class="panel" style="margin-bottom:14px">
      <div class="panel-body" style="display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap">
        <div class="field" style="margin:0">
          <label>Año</label>
          <select onchange="RoiModule.setFiltro('anio', this.value)" style="padding:8px 12px;border:1px solid var(--line);border-radius:6px">
            <option value="todos" ${this.filtroAnio === 'todos' ? 'selected' : ''}>Todos</option>
            ${anios.map(a => `<option value="${a}" ${String(this.filtroAnio) === String(a) ? 'selected' : ''}>${a}</option>`).join('')}
          </select>
        </div>
        <div class="field" style="margin:0">
          <label>Mes</label>
          <select onchange="RoiModule.setFiltro('mes', this.value)" style="padding:8px 12px;border:1px solid var(--line);border-radius:6px">
            <option value="todos" ${this.filtroMes === 'todos' ? 'selected' : ''}>Todos</option>
            ${meses.map((m, i) => `<option value="${i + 1}" ${String(this.filtroMes) === String(i + 1) ? 'selected' : ''}>${m}</option>`).join('')}
          </select>
        </div>
        <div style="font-size:12px;color:var(--muted)">Los datos se actualizan automáticamente</div>
      </div>
    </div>

    <div class="kpis">
      <div class="kpi ${roi >= 0 ? 'ok' : 'danger'}">
        <div class="label">ROI / Rentabilidad Real</div>
        <div class="value">${roi.toFixed(1)}%</div>
        <div style="font-size:12px;color:var(--muted)">${estado}</div>
      </div>
      <div class="kpi teal">
        <div class="label"> Ingresos Totales</div>
        <div class="value">${Helpers.fmt(ingresosTotales)}</div>
        <div style="font-size:12px;color:var(--muted)">Ventas + Abonos</div>
      </div>
      <div class="kpi danger">
        <div class="label"> Egresos Totales</div>
        <div class="value" style="color:var(--danger)">${Helpers.fmt(totalEgresos)}</div>
        <div style="font-size:12px;color:var(--muted)">De contabilidad (tipo: egreso)</div>
      </div>
      <div class="kpi ${beneficioNeto >= 0 ? 'ok' : 'danger'}">
        <div class="label"> Beneficio Neto</div>
        <div class="value" style="color:${beneficioNeto >= 0 ? 'var(--ok)' : 'var(--danger)'}">${Helpers.fmt(beneficioNeto)}</div>
        <div style="font-size:12px;color:var(--muted)">Ingresos − Inversión − Egresos</div>
      </div>
    </div>

    <div class="kpis" style="grid-template-columns: repeat(auto-fit, minmax(150px, 1fr))">
      <div class="kpi navy">
        <div class="label"> Inversión</div>
        <div class="value" style="font-size:20px">${Helpers.fmt(inversionTotal)}</div>
        <div style="font-size:11px;color:var(--muted)">Costo × Cantidad</div>
      </div>
      <div class="kpi ok">
        <div class="label"> Ventas</div>
        <div class="value" style="font-size:20px">${Helpers.fmt(totalVentas)}</div>
        <div style="font-size:11px;color:var(--muted)">${facturasF.length} facturas</div>
      </div>
      <div class="kpi teal">
        <div class="label"> Abonos</div>
        <div class="value" style="font-size:20px">${Helpers.fmt(totalAbonos)}</div>
        <div style="font-size:11px;color:var(--muted)">${abonosF.length} abonos</div>
      </div>
      <div class="kpi warn">
        <div class="label"> Beneficio Bruto</div>
        <div class="value" style="font-size:20px;color:${beneficioBruto >= 0 ? 'var(--ok)' : 'var(--danger)'}">${Helpers.fmt(beneficioBruto)}</div>
        <div style="font-size:11px;color:var(--muted)">Ventas − Inversión</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3> Desglose completo del flujo financiero</h3>
          <div class="desc">Datos automáticos del período seleccionado</div>
        </div>
      </div>
      <div class="panel-body flush table-wrap">
        <table>
          <thead>
            <tr>
              <th>Concepto</th>
              <th style="text-align:right">Monto</th>
              <th style="text-align:right">% del total</th>
            </tr>
          </thead>
          <tbody>
            <tr style="background:var(--bg-subtle)">
              <td><b> INVERSIÓN TOTAL (costo × cantidad)</b></td>
              <td style="text-align:right"><b>${Helpers.fmt(inversionTotal)}</b></td>
              <td style="text-align:right"><b>100%</b></td>
            </tr>
            ${Object.entries(inversionPorCategoria).map(([cat, monto]) => `
              <tr>
                <td style="padding-left:24px">└ ${cat}</td>
                <td style="text-align:right">${Helpers.fmt(monto)}</td>
                <td style="text-align:right">${inversionTotal > 0 ? ((monto / inversionTotal) * 100).toFixed(1) : 0}%</td>
              </tr>
            `).join('')}
            
            <tr><td colspan="3" style="border-bottom:2px solid var(--line)"></td></tr>
            
            <tr style="background:#e6f7ef">
              <td><b> INGRESOS TOTALES</b></td>
              <td style="text-align:right"><b style="color:var(--ok)">${Helpers.fmt(ingresosTotales)}</b></td>
              <td style="text-align:right">—</td>
            </tr>
            <tr>
              <td style="padding-left:24px">└ Ventas (pagadas)</td>
              <td style="text-align:right">${Helpers.fmt(totalVentas)}</td>
              <td style="text-align:right">${ingresosTotales > 0 ? ((totalVentas / ingresosTotales) * 100).toFixed(1) : 0}%</td>
            </tr>
            <tr>
              <td style="padding-left:24px">└ Abonos de crédito</td>
              <td style="text-align:right">${Helpers.fmt(totalAbonos)}</td>
              <td style="text-align:right">${ingresosTotales > 0 ? ((totalAbonos / ingresosTotales) * 100).toFixed(1) : 0}%</td>
            </tr>
            
            <tr><td colspan="3" style="border-bottom:2px solid var(--line)"></td></tr>
            
            <tr style="background:#fdecec">
              <td><b> EGRESOS TOTALES</b></td>
              <td style="text-align:right"><b style="color:var(--danger)">${Helpers.fmt(totalEgresos)}</b></td>
              <td style="text-align:right">—</td>
            </tr>
            ${Object.entries(egresosPorCategoria).map(([cat, monto]) => `
              <tr>
                <td style="padding-left:24px">└ ${cat}</td>
                <td style="text-align:right">${Helpers.fmt(monto)}</td>
                <td style="text-align:right">${totalEgresos > 0 ? ((monto / totalEgresos) * 100).toFixed(1) : 0}%</td>
              </tr>
            `).join('')}
            ${totalEgresos === 0 ? `<tr><td style="padding-left:24px;color:var(--muted)">No hay egresos registrados en este período</td><td style="text-align:right">—</td><td style="text-align:right">—</td></tr>` : ''}
            
            <tr><td colspan="3" style="border-bottom:2px solid var(--line)"></td></tr>
            
            <tr style="background:${beneficioNeto >= 0 ? '#e6f7ef' : '#fdecec'}">
              <td><b> BENEFICIO NETO</b></td>
              <td style="text-align:right"><b style="color:${beneficioNeto >= 0 ? 'var(--ok)' : 'var(--danger)'}">${Helpers.fmt(beneficioNeto)}</b></td>
              <td style="text-align:right"><b>${inversionTotal > 0 ? roi.toFixed(1) : 0}% ROI</b></td>
            </tr>
            <tr>
              <td style="padding-left:24px;font-size:12px;color:var(--muted)">Fórmula: Ingresos − Inversión − Egresos</td>
              <td style="text-align:right;font-size:12px;color:var(--muted)">${Helpers.fmt(ingresosTotales)} − ${Helpers.fmt(inversionTotal)} − ${Helpers.fmt(totalEgresos)}</td>
              <td style="text-align:right;font-size:12px;color:var(--muted)">= ${Helpers.fmt(beneficioNeto)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel" style="background:var(--bg-subtle);border-left:4px solid ${estadoColor}">
      <div class="panel-body" style="display:flex;gap:30px;flex-wrap:wrap;font-size:14px">
        <div><b> Período:</b> ${this.filtroMes === 'todos' ? 'Todos los meses' : meses[parseInt(this.filtroMes)-1]} ${this.filtroAnio === 'todos' ? '(todos los años)' : this.filtroAnio}</div>
        <div><b> Facturas:</b> ${facturasF.length}</div>
        <div><b> Productos:</b> ${productos.length}</div>
        <div><b> Estado:</b> <span style="color:${estadoColor};font-weight:700">${estado}</span></div>
        <div><b> ROI:</b> <span style="color:${estadoColor};font-weight:700">${roi.toFixed(1)}%</span></div>
      </div>
    </div>`;
  },

  setFiltro(tipo, val) {
    console.log(` Cambiando filtro: ${tipo} = ${val}`);
    if (tipo === 'anio') this.filtroAnio = val;
    if (tipo === 'mes') this.filtroMes = val;
    App.refresh();
  }
};

// ⭐ EXPORTAR AL WINDOW
console.log(' RoiModule cargado correctamente');
window.RoiModule = RoiModule;