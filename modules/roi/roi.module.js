/* =====================================================================
   MÓDULO: ROI / Rentabilidad (solo admin)
   ---------------------------------------------------------------------
   Suma TODO el dinero que ENTRA y TODO el que SALE dentro del rango de
   fechas elegido (Desde – Hasta), usando el libro de movimientos
   («contabilidad»), que es donde cada módulo anota lo que cobra y lo que paga:

     ENTRADAS: ventas cobradas (contado/tarjeta/transferencia), abonos a
               créditos, préstamos recibidos, ajustes a favor.
     SALIDAS : pagos a suplidores, pagos a empleados, pagos de servicio/gastos,
               pagos de préstamos, devoluciones por facturas anuladas/editadas.

   Beneficio neto = Entradas − Salidas.
   ROI = Beneficio neto ÷ Salidas × 100 (lo que se ganó por cada peso que salió).
   Las ventas a crédito entran cuando se cobran (abonos), no al facturarlas.
   El valor del inventario (costo × cantidad) se muestra solo como referencia:
   lo que se pagó por esa mercancía ya está en las salidas (pagos a suplidores).
   ===================================================================== */

const RoiModule = {
  desde: null,     // 'YYYY-MM-DD'
  hasta: null,
  _iniciado: false,   // true una vez fijado el rango (así «Todo» = sin fechas no vuelve al mes)

  // ── FECHAS (día local, igual que el resto del sistema) ───────────────
  _iso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  },
  _dia(fechaIso) {
    if (!fechaIso) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) return fechaIso;
    const d = new Date(fechaIso);
    return isNaN(d) ? '' : this._iso(d);
  },
  _asegurarRango() {
    if (this._iniciado) return;
    this._iniciado = true;
    const n = new Date();
    this.desde = this._iso(new Date(n.getFullYear(), n.getMonth(), 1));
    this.hasta = this._iso(n);
  },
  _enRango(fechaIso) {
    const d = this._dia(fechaIso);
    if (!d) return false;
    if (this.desde && d < this.desde) return false;
    if (this.hasta && d > this.hasta) return false;
    return true;
  },

  // ── CLASIFICACIÓN de cada movimiento del libro ───────────────────────
  _origenEntrada(c) {
    const t = String(c.concepto || '');
    if (/^Venta /.test(t)) return 'Ventas cobradas';
    if (/^Nueva factura /.test(t)) return 'Ventas cobradas';
    if (/^Abono crédito/.test(t)) return 'Abonos de créditos';
    if (/^Préstamo recibido/.test(t)) return 'Préstamos recibidos';
    return 'Otros ingresos / ajustes';
  },
  _origenSalida(c) {
    const t = String(c.concepto || '');
    if (/^Gasto \(/.test(t)) return 'Servicios y gastos';
    if (/suplidor/i.test(t)) return 'Pagos a suplidores';
    if (/^Pago de préstamo/.test(t)) return 'Pago de préstamos';
    if (/^Anulación de factura|^Devolución/.test(t)) return 'Devoluciones (facturas anuladas / editadas)';
    return 'Pagos a empleados';
  },

  setRango(desde, hasta) {
    this.desde = desde || null;
    this.hasta = hasta || null;
    if (this.desde && this.hasta && this.desde > this.hasta) { const t = this.desde; this.desde = this.hasta; this.hasta = t; }
    App.refresh();
  },
  cambiarFecha(cual, val) {
    if (cual === 'desde') this.desde = val || null; else this.hasta = val || null;
    if (this.desde && this.hasta && this.desde > this.hasta) {
      if (cual === 'desde') this.hasta = this.desde; else this.desde = this.hasta;
    }
    App.refresh();
  },
  atajo(tipo) {
    const n = new Date(), y = n.getFullYear(), m = n.getMonth();
    if (tipo === 'hoy') return this.setRango(this._iso(n), this._iso(n));
    if (tipo === 'semana') { const d = new Date(n); d.setDate(d.getDate() - 6); return this.setRango(this._iso(d), this._iso(n)); }
    if (tipo === 'mes') return this.setRango(this._iso(new Date(y, m, 1)), this._iso(n));
    if (tipo === 'mesPasado') return this.setRango(this._iso(new Date(y, m - 1, 1)), this._iso(new Date(y, m, 0)));
    if (tipo === 'anio') return this.setRango(this._iso(new Date(y, 0, 1)), this._iso(n));
    if (tipo === 'todo') { this.desde = null; this.hasta = null; App.refresh(); }
  },

  render() {
    if (!AuthService.can('roi')) return `<p>Acceso denegado.</p>`;
    this._asegurarRango();
    const e = Helpers.esc, fmt = Helpers.fmt;

    // ── 1. Movimientos del rango ────────────────────────────────────────
    const mov = (DB.get('contabilidad') || []).filter(c => this._enRango(c.fecha) && (c.tipo === 'ingreso' || c.tipo === 'egreso'));
    const entradas = mov.filter(c => c.tipo === 'ingreso');
    const salidas = mov.filter(c => c.tipo === 'egreso');
    const totalEntradas = entradas.reduce((a, c) => a + (Number(c.monto) || 0), 0);
    const totalSalidas = salidas.reduce((a, c) => a + (Number(c.monto) || 0), 0);
    const neto = totalEntradas - totalSalidas;
    const roi = totalSalidas > 0 ? (neto / totalSalidas) * 100 : 0;

    const agrupar = (lista, fn) => {
      const o = {};
      lista.forEach(c => { const k = fn(c); o[k] = (o[k] || 0) + (Number(c.monto) || 0); });
      return Object.entries(o).sort((a, b) => b[1] - a[1]);
    };
    const porEntrada = agrupar(entradas, c => this._origenEntrada(c));
    const porSalida = agrupar(salidas, c => this._origenSalida(c));

    // ── 2. Información de referencia ───────────────────────────────────
    const inventario = (DB.get('productos') || []).reduce((a, p) => a + ((p.costo || 0) * (p.cantidad || 0)), 0);
    const porCobrar = (DB.get('creditos') || []).reduce((a, c) => a + (Number(c.saldo) > 0 ? Number(c.saldo) : 0), 0);
    const facturasRango = (DB.get('facturas') || []).filter(f => !f.anulada && f.estado !== 'anulada' && this._enRango(f.fecha));
    const ventasFacturadas = facturasRango.reduce((a, f) => a + (Number(f.total) || 0), 0);
    const ventasACredito = facturasRango.filter(f => f.metodo === 'credito').reduce((a, f) => a + (Number(f.total) || 0), 0);

    const ok = neto >= 0;
    const estado = ok ? 'Rentable' : 'No rentable';
    const col = ok ? 'var(--ok)' : 'var(--danger)';

    const filaGrupo = (lista, total, color) => lista.map(([k, m]) => `
      <tr><td style="padding-left:24px">└ ${e(k)}</td>
      <td style="text-align:right;color:${color}">${fmt(m)}</td>
      <td style="text-align:right">${total > 0 ? ((m / total) * 100).toFixed(1) : '0.0'}%</td></tr>`).join('');

    const atajoBtn = (id, t) => `<button class="btn btn-outline btn-sm" onclick="RoiModule.atajo('${id}')">${t}</button>`;

    return `
    <div class="panel" style="margin-bottom:14px">
      <div class="panel-body" style="display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap">
        <div class="field" style="margin:0"><label>Desde</label>
          <input type="date" value="${this.desde || ''}" onchange="RoiModule.cambiarFecha('desde', this.value)" style="padding:8px 12px;border:1px solid var(--line);border-radius:6px"></div>
        <div class="field" style="margin:0"><label>Hasta</label>
          <input type="date" value="${this.hasta || ''}" onchange="RoiModule.cambiarFecha('hasta', this.value)" style="padding:8px 12px;border:1px solid var(--line);border-radius:6px"></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${atajoBtn('hoy', 'Hoy')}${atajoBtn('semana', '7 días')}${atajoBtn('mes', 'Este mes')}${atajoBtn('mesPasado', 'Mes pasado')}${atajoBtn('anio', 'Este año')}${atajoBtn('todo', 'Todo')}
        </div>
      </div>
    </div>

    <div class="kpis">
      <div class="kpi ok"><div class="label">Dinero que entró</div><div class="value">${fmt(totalEntradas)}</div><div style="font-size:12px;color:var(--muted)">${entradas.length} movimiento(s)</div></div>
      <div class="kpi danger"><div class="label">Dinero que salió</div><div class="value" style="color:var(--danger)">${fmt(totalSalidas)}</div><div style="font-size:12px;color:var(--muted)">${salidas.length} movimiento(s)</div></div>
      <div class="kpi ${ok ? 'ok' : 'danger'}"><div class="label">Beneficio neto</div><div class="value" style="color:${col}">${fmt(neto)}</div><div style="font-size:12px;color:var(--muted)">Entradas − Salidas</div></div>
      <div class="kpi ${ok ? 'ok' : 'danger'}"><div class="label">ROI / Rentabilidad</div><div class="value">${roi.toFixed(1)}%</div><div style="font-size:12px;color:var(--muted)">${estado} · sobre lo que salió</div></div>
    </div>

    <div class="panel">
      <div class="panel-head"><div><h3>Desglose del período</h3>
        <div class="desc">${this.desde ? e(Helpers.fmtDate(this.desde + 'T12:00:00')) : 'Inicio'} — ${this.hasta ? e(Helpers.fmtDate(this.hasta + 'T12:00:00')) : 'hoy'}</div></div></div>
      <div class="panel-body flush table-wrap">
        <table>
          <thead><tr><th>Concepto</th><th style="text-align:right">Monto</th><th style="text-align:right">% del total</th></tr></thead>
          <tbody>
            <tr style="background:#e6f7ef"><td><b>ENTRADAS (dinero que entró)</b></td><td style="text-align:right"><b style="color:var(--ok)">${fmt(totalEntradas)}</b></td><td style="text-align:right">—</td></tr>
            ${filaGrupo(porEntrada, totalEntradas, 'inherit') || '<tr><td style="padding-left:24px;color:var(--muted)">Sin entradas en este rango</td><td></td><td></td></tr>'}
            <tr><td colspan="3" style="border-bottom:2px solid var(--line)"></td></tr>
            <tr style="background:#fdecec"><td><b>SALIDAS (dinero que salió)</b></td><td style="text-align:right"><b style="color:var(--danger)">${fmt(totalSalidas)}</b></td><td style="text-align:right">—</td></tr>
            ${filaGrupo(porSalida, totalSalidas, 'inherit') || '<tr><td style="padding-left:24px;color:var(--muted)">Sin salidas en este rango</td><td></td><td></td></tr>'}
            <tr><td colspan="3" style="border-bottom:2px solid var(--line)"></td></tr>
            <tr style="background:${ok ? '#e6f7ef' : '#fdecec'}"><td><b>BENEFICIO NETO</b></td><td style="text-align:right"><b style="color:${col}">${fmt(neto)}</b></td><td style="text-align:right"><b>${roi.toFixed(1)}% ROI</b></td></tr>
            <tr><td style="padding-left:24px;font-size:12px;color:var(--muted)">Fórmula: Entradas − Salidas</td>
              <td style="text-align:right;font-size:12px;color:var(--muted)">${fmt(totalEntradas)} − ${fmt(totalSalidas)}</td>
              <td style="text-align:right;font-size:12px;color:var(--muted)">= ${fmt(neto)}</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><div><h3>Para referencia (no suman al beneficio)</h3></div></div>
      <div class="panel-body flush table-wrap"><table><tbody>
        <tr><td>Facturado en el rango (${facturasRango.length} facturas)</td><td style="text-align:right">${fmt(ventasFacturadas)}</td></tr>
        <tr><td style="padding-left:24px">└ de eso, ventas a crédito (se cuentan cuando se cobran)</td><td style="text-align:right">${fmt(ventasACredito)}</td></tr>
        <tr><td>Créditos pendientes de cobro (total actual)</td><td style="text-align:right">${fmt(porCobrar)}</td></tr>
        <tr><td>Valor del inventario actual (costo × cantidad)</td><td style="text-align:right">${fmt(inventario)}</td></tr>
      </tbody></table></div>
    </div>`;
  }
};

window.RoiModule = RoiModule;
