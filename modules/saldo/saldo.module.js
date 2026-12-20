/* =====================================================================
   MÓDULO: SALDO - Patrimonio / flujo de dinero del negocio
   
   Lee desde DB.saldos (acumulador en Supabase) — disponible en
   cualquier dispositivo sin importar si tiene historial local.
   
   Flujo:
     Cada módulo que registra un movimiento → DB.save('contabilidad', ...)
     → DB intercepta automáticamente → actualiza saldos + movimientosRecientes
     → saldos sube a Supabase (debounce 3s) → disponible en todos los dispositivos
   ===================================================================== */

const SaldoModule = {
  _clasificar(concepto) {
    const c = (concepto || '').toLowerCase();
    if (c.startsWith('venta')) return 'Ventas';
    if (c.startsWith('abono')) return 'Abonos / pagos de crédito';
    if (c.includes('préstamo recibido') || c.includes('prestamo recibido')) return 'Préstamos recibidos';
    if (c.includes('pago de préstamo') || c.includes('pago de prestamo')) return 'Pagos de préstamos';
    if (c.includes('suplidor')) return 'Pagos a suplidores';
    if (c.startsWith('gasto')) return 'Gastos / servicios';
    if (c.includes('nómina') || c.includes('nomina') || c.includes('empleado')) return 'Nómina';
    if (c.includes('anulación') || c.includes('anulacion')) return 'Anulaciones';
    if (c.includes('crédito pendiente') || c.includes('credito pendiente')) return 'Cuentas por cobrar';
    return 'Otros movimientos';
  },

  render() {
    if (!AuthService.can('saldo')) {
      return `<div class="panel"><div class="panel-body" style="text-align:center;padding:40px;color:var(--muted)"> No tienes permiso para acceder a este módulo.</div></div>`;
    }

    const saldos   = DB.get('saldos');
    const recientes = DB.get('movimientosRecientes');

    const totalIngresos = saldos.totalIngresos || 0;
    const totalEgresos  = saldos.totalEgresos  || 0;
    const saldo         = totalIngresos - totalEgresos;
    const ultima        = saldos.ultimaActualizacion
      ? Helpers.fmtDateTime(saldos.ultimaActualizacion)
      : 'Sin datos aún';

    // Desglose por categoría desde el acumulador (no del array completo)
    const cats = saldos.porCategoria || {};

    // Si no hay datos en saldos pero sí en localStorage (primer uso)
    const sinDatos = totalIngresos === 0 && totalEgresos === 0;

    return `
    <div class="kpis">
      <div class="kpi ${saldo >= 0 ? 'ok' : 'danger'}">
        <div class="label">Saldo disponible del negocio</div>
        <div class="value" style="font-size:28px">${Helpers.fmt(saldo)}</div>
        <div class="sub">${saldo >= 0 ? ' Patrimonio positivo' : ' Patrimonio negativo'}</div>
      </div>
      <div class="kpi teal"><div class="label">Total ingresos</div><div class="value">${Helpers.fmt(totalIngresos)}</div></div>
      <div class="kpi warn"><div class="label">Total egresos</div><div class="value">${Helpers.fmt(totalEgresos)}</div></div>
    </div>

    ${sinDatos ? `
    <div style="background:#fff3cd;padding:14px 18px;border-radius:10px;margin-bottom:14px;border-left:4px solid #ffc107;font-size:13px">
      <b>⚠️ Sin movimientos registrados.</b> Los datos aparecerán automáticamente al registrar ventas, gastos u otros movimientos.
    </div>` : `
    <div style="font-size:11px;color:var(--muted);text-align:right;margin-bottom:6px">
      🔄 Sincronizado: ${ultima}
    </div>`}

    <div class="panel" style="margin-top:14px">
      <div class="panel-head"><div><h3> Desglose por categoría</h3><div class="desc">Acumulado total del negocio — disponible en todos los dispositivos</div></div></div>
      <div class="panel-body flush table-wrap">
        <table><thead><tr><th>Categoría</th><th>Ingresos</th><th>Egresos</th><th>Neto</th></tr></thead>
        <tbody>${Object.keys(cats).length ? Object.keys(cats).sort().map(cat => {
          const neto = (cats[cat].ingreso || 0) - (cats[cat].egreso || 0);
          return `<tr>
            <td>${Helpers.esc(SaldoModule._clasificar(cat))}</td>
            <td>${Helpers.fmt(cats[cat].ingreso || 0)}</td>
            <td>${Helpers.fmt(cats[cat].egreso  || 0)}</td>
            <td><span class="badge ${neto >= 0 ? 'ok' : 'danger'}">${Helpers.fmt(neto)}</span></td>
          </tr>`;
        }).join('') : Helpers.emptyRow('No hay movimientos registrados', '')}</tbody></table>
      </div>
    </div>

    <div class="panel" style="margin-top:14px">
      <div class="panel-head">
        <h3>📋 Últimos 60 movimientos</h3>
        <span style="font-size:11px;color:var(--muted)">Sincronizados en Supabase</span>
      </div>
      <div class="panel-body flush table-wrap">
        <table><thead><tr><th>Fecha</th><th>Concepto</th><th>Tipo</th><th>Monto</th></tr></thead>
        <tbody>${recientes.length ? recientes.map(m => `
          <tr><td>${Helpers.fmtDateTime(m.fecha)}</td><td>${Helpers.esc(m.concepto)}</td>
          <td><span class="badge ${m.tipo === 'ingreso' ? 'ok' : 'danger'}">${m.tipo}</span></td>
          <td>${m.tipo === 'egreso' ? '− ' : '+ '}${Helpers.fmt(m.monto)}</td></tr>
        `).join('') : Helpers.emptyRow('No hay movimientos', '')}</tbody></table>
      </div>
    </div>`;
  }
};
