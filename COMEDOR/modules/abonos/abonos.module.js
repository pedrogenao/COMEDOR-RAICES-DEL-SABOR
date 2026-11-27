/* =====================================================================
   MÓDULO: ABONOS - Historial de abonos
   ===================================================================== */

const AbonosModule = {
  render() {
    const list = [...DB.get('abonos')].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    return `<div class="panel"><div class="panel-head"><div><h3>Historial de abonos</h3><div class="desc" id="aboDesc"></div></div><div class="toolbar">${DateFilter.toolbar('abo')}</div></div>
    <div class="panel-body flush table-wrap"><table id="aboTable"><thead><tr><th>Factura</th><th>Cliente</th><th>Monto</th><th>Fecha</th></tr></thead>
    <tbody>${list.length ? list.map(a => `<tr ${DateFilter.attrs(a.fecha, a.monto)}><td><b>${a.facturaNumero}</b></td><td>${Helpers.esc(a.clienteNombre)}</td><td>${Helpers.fmt(a.monto)}</td><td>${Helpers.fmtDateTime(a.fecha)}</td></tr>`).join('') : ''}${DateFilter.vacioRow('abo', 4, 'No hay abonos en el rango de fechas seleccionado.')}</tbody></table></div></div>`;
  }
};