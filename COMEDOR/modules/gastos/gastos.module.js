/* =====================================================================
   MÓDULO: GASTOS - Pago de servicio / gastos operativos
   Visible para quien tenga el permiso 'gastos' asignado en Roles y Usuarios
   (por defecto, solo el administrador, pero puede habilitarse para
   cajeros/vendedores). Si un cajero/vendedor paga en efectivo, el monto
   se descuenta de SU propia caja, para que el cierre cuadre correctamente.
   ===================================================================== */

const GastosModule = {
  render() {
    if (!AuthService.can('gastos')) {
      return `<div class="panel"><div class="panel-body" style="text-align:center;padding:40px;color:var(--muted)"> No tienes permiso para acceder a este módulo.</div></div>`;
    }
    const esAdmin = AuthService.isAdmin();
    const gastosTodos = [...DB.get('gastos')].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    // Un cajero/vendedor solo ve sus propios pagos; el admin ve todos.
    const gastos = (esAdmin || AuthService.tiene('gastos.verTodos')) ? gastosTodos : gastosTodos.filter(g => g.usuario === AuthService.session()?.username);
    const hoy = gastos.filter(g => Helpers.isToday(g.fecha)).reduce((a, g) => a + g.monto, 0);
    const total = gastos.reduce((a, g) => a + g.monto, 0);

    return `
    <div class="kpis">
      <div class="kpi danger"><div class="ic"></div><div class="label">Gastos de hoy</div><div class="value">${Helpers.fmt(hoy)}</div></div>
      <div class="kpi navy"><div class="ic"></div><div class="label">Total histórico</div><div class="value">${Helpers.fmt(total)}</div></div>
    </div>
    <div class="panel">
      <div class="panel-head">
        <div><h3> Pago de servicio / gastos</h3><div class="desc">Luz, agua, internet, alquiler, suministros, mantenimiento, etc.</div><div class="desc" id="gasDesc" style="font-weight:600"></div></div>
        <div class="toolbar">${DateFilter.toolbar('gas')}
        <button class="btn btn-teal btn-sm" onclick="GastosModule.formGasto()">+ Registrar pago</button></div>
      </div>
      <div class="panel-body flush table-wrap">
        <table id="gasTable"><thead><tr><th>Fecha</th><th>Concepto</th><th>Categoría</th><th>Método</th><th>Monto</th><th>Registrado por</th></tr></thead>
        <tbody>${gastos.length ? gastos.map(g => `<tr ${DateFilter.attrs(g.fecha, g.monto)}>
          <td>${Helpers.fmtDateTime(g.fecha)}</td>
          <td>${Helpers.esc(g.concepto)}</td>
          <td>${Helpers.esc(g.categoria)}</td>
          <td>${Helpers.cap(g.metodo)}</td>
          <td>${Helpers.fmt(g.monto)}</td>
          <td>${Helpers.esc(g.usuario)}</td>
        </tr>`).join('') : ''}${DateFilter.vacioRow('gas', 6, 'No hay pagos de servicio en el rango de fechas seleccionado.')}</tbody></table>
      </div>
    </div>`;
  },

  formGasto() {
    if (!AuthService.can('gastos')) return Toast.show('No tienes permiso para registrar pagos de servicio.', 'err');
    if (!AuthService.isAdmin()) {
      const caja = CajaService.getEstado();
      if (!caja.abierta) return Toast.show('Debes tener tu caja abierta para registrar pagos de servicio.', 'err');
    }
    const esAdmin = AuthService.isAdmin();
    const caja = esAdmin ? null : CajaService.getEstado();
    Modal.open(`
      <div class="modal-head"><h3> Pago de servicio / gasto</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        ${!esAdmin ? `
        <div style="background:var(--bg);padding:10px 12px;border-radius:8px;margin-bottom:14px;font-size:12px;display:flex;justify-content:space-between;align-items:center">
          <span>Tu caja: <b>${caja.abierta ? 'Abierta' : 'Cerrada'}</b></span>
          ${caja.abierta ? `<span>Disponible: <b>${Helpers.fmt(caja.totalVentas || 0)}</b></span>` : ''}
        </div>` : ''}
        <div class="field"><label>Concepto</label><input id="gsConcepto" placeholder="Ej: Pago de luz, agua, internet, alquiler…"></div>
        <div class="field"><label>Categoría</label>
          <select id="gsCategoria">
            <option value="Servicios">Servicios (luz, agua, internet, teléfono)</option>
            <option value="Alquiler">Alquiler</option>
            <option value="Suministros">Suministros / insumos</option>
            <option value="Mantenimiento">Mantenimiento</option>
            <option value="Transporte">Transporte</option>
            <option value="Otro">Otro</option>
          </select>
        </div>
        <div class="field"><label>Monto</label><input type="number" id="gsMonto" min="0.01" step="0.01" placeholder="0.00"></div>
        <div class="field"><label>Método de pago</label>
          <select id="gsMetodo"><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option><option value="tarjeta">Tarjeta</option></select>
        </div>
        ${!esAdmin ? `<div style="font-size:11px;color:var(--muted);margin-top:-6px">Si pagas en efectivo, el monto se descontará de tu caja y quedará reflejado en tu cierre.</div>` : ''}
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="GastosModule.confirmarPagoGasto()">Registrar pago</button>
      </div>`);
  },

  confirmarPagoGasto() {
    if (!AuthService.can('gastos')) return Toast.show('No tienes permiso para registrar pagos de servicio.', 'err');
    const concepto = document.getElementById('gsConcepto').value.trim();
    const categoria = document.getElementById('gsCategoria').value;
    const monto = parseFloat(document.getElementById('gsMonto').value) || 0;
    const metodo = document.getElementById('gsMetodo').value;
    if (!concepto) return Toast.show('Ingresa el concepto del pago.', 'err');
    if (monto <= 0) return Toast.show('Ingresa un monto válido.', 'err');

    const session = AuthService.session();
    const esAdmin = AuthService.isAdmin();

    // Cajeros / vendedores: el pago en efectivo SALE de su propia caja.
    // No se permite si la caja está cerrada o no tiene saldo suficiente.
    if (!esAdmin && metodo === 'efectivo') {
      const caja = CajaService.getEstado();
      if (!caja.abierta) {
        return Toast.show('Debes tener tu caja abierta para pagar un servicio en efectivo.', 'err');
      }
      if ((caja.totalVentas || 0) < monto) {
        return Toast.show(`Saldo insuficiente en caja. Disponible: ${Helpers.fmt(caja.totalVentas || 0)}`, 'err');
      }
    }

    const gastos = DB.get('gastos');
    gastos.push({
      id: DB.nextSeq('gasto'),
      fecha: new Date().toISOString(),
      concepto, categoria, monto, metodo,
      usuario: session ? session.username : 'sistema'
    });
    DB.save('gastos', gastos);

    // Descuenta de la caja del usuario SOLO si fue en efectivo y no es admin,
    // para que el dinero contado al cerrar caja cuadre con lo realmente disponible.
    if (!esAdmin && metodo === 'efectivo') {
      CajaService.descontarEfectivo(monto);
    }

    const contabilidad = DB.get('contabilidad');
    contabilidad.push({
      id: DB.nextSeq('contab'),
      fecha: new Date().toISOString(),
      concepto: `Gasto (${categoria}): ${concepto}`,
      monto,
      tipo: 'egreso'
    });
    DB.save('contabilidad', contabilidad);
    // DB.saveAll() eliminado — el debounce de 3s agrupa las escrituras

    Modal.close();
    Toast.show('Pago de servicio/gasto registrado.');
    App.refresh();
    // En confirmarPagoGasto()
    AuditoriasModule.registrar('Gasto registrado', {
      concepto: concepto,
      categoria: categoria,
      monto: monto,
      metodo: metodo
    }, 'gastos');
  }
};
