/* =====================================================================
   MÓDULO: PAGOS - Historial de pagos recibidos
   ===================================================================== */

const PagosModule = {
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
    const total = list.reduce((a, p) => a + p.monto, 0);

    return `<div class="kpis"><div class="kpi ok"><div class="label">Total cobrado</div><div class="value">${Helpers.fmt(total)}</div></div></div>
    <div class="panel"><div class="panel-head"><div><h3>Historial de pagos recibidos</h3><div class="desc" id="pagDesc"></div></div><div class="toolbar">${DateFilter.toolbar('pag')}</div></div>
    <div class="panel-body flush table-wrap"><table id="pagTable"><thead><tr><th>Concepto</th><th>Método</th><th>Monto</th><th>Fecha</th></tr></thead>
    <tbody>${list.length ? list.map(p => `<tr ${DateFilter.attrs(p.fecha, p.monto)}><td>${Helpers.esc(p.concepto)}</td><td>${Helpers.cap(p.metodo)}</td><td>${Helpers.fmt(p.monto)}</td><td>${Helpers.fmtDateTime(p.fecha)}</td></tr>`).join('') : ''}${DateFilter.vacioRow('pag', 4, 'No hay pagos en el rango de fechas seleccionado.')}</tbody></table></div></div>`;
  }
};