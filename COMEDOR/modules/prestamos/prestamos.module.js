/* =====================================================================
   MÓDULO: PRESTAMOS - Préstamos solicitados para mantener el flujo de
   dinero del negocio activo. Acceso EXCLUSIVO para administrador.
   ===================================================================== */

const PrestamosModule = {
  render() {
    if (!AuthService.can('prestamos')) {
      return `<div class="panel"><div class="panel-body" style="text-align:center;padding:40px;color:var(--muted)"> No tienes permiso para acceder a este módulo.</div></div>`;
    }
    const prestamos = [...DB.get('prestamos')].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    const totalActivo = prestamos.filter(p => p.estado !== 'pagado').reduce((a, p) => a + p.saldo, 0);
    const totalRecibido = prestamos.reduce((a, p) => a + p.monto, 0);
    const pagosPrestamos = DB.get('pagosPrestamos') || [];
    const totalPagado = pagosPrestamos.reduce((a, p) => a + p.monto, 0);

    return `
    <div class="kpis">
      <div class="kpi navy"><div class="label">Total recibido en préstamos</div><div class="value">${Helpers.fmt(totalRecibido)}</div></div>
      <div class="kpi warn"><div class="label">Saldo pendiente por pagar</div><div class="value">${Helpers.fmt(totalActivo)}</div></div>
      <div class="kpi ok"><div class="label">Total pagado a préstamos</div><div class="value">${Helpers.fmt(totalPagado)}</div></div>
    </div>
    <div class="panel">
      <div class="panel-head">
        <div><h3> Préstamos</h3><div class="desc">Préstamos solicitados para mantener el negocio activo con flujo de dinero</div></div>
        ${AuthService.tiene('prestamos.registrar') ? `<button class="btn btn-teal btn-sm" onclick="PrestamosModule.formPrestamo()">+ Registrar préstamo</button>` : ''}
      </div>
      <div class="panel-body flush table-wrap">
        <table><thead><tr><th>Fecha</th><th>Prestamista</th><th>Motivo</th><th>Monto</th><th>Saldo</th><th>Estado</th><th>Acciones</th></tr></thead>
        <tbody>${prestamos.length ? prestamos.map(p => PrestamosModule._row(p)).join('') : Helpers.emptyRow('No hay préstamos registrados', '')}</tbody></table>
      </div>
    </div>`;
  },

  _row(p) {
    return `<tr>
      <td>${Helpers.fmtDate(p.fecha)}</td>
      <td><b>${Helpers.esc(p.prestamista)}</b></td>
      <td>${Helpers.esc(p.motivo || '—')}</td>
      <td>${Helpers.fmt(p.monto)}</td>
      <td>${Helpers.fmt(p.saldo)}</td>
      <td>${Helpers.estadoBadge(p.estado === 'pagado' ? 'pagado' : 'pendiente')}</td>
      <td>
        ${p.estado !== 'pagado' && AuthService.tiene('prestamos.pagar') ? `<button class="btn btn-ok btn-sm" onclick="PrestamosModule.pagarPrestamo(${p.id})"> Pagar/Abonar</button>` : '—'}
        <button class="icon-btn" title="Ver pagos" onclick="PrestamosModule.verPagos(${p.id})">👁️</button>
      </td></tr>`;
  },

  formPrestamo() {
    if (!AuthService.tiene('prestamos.registrar')) return Toast.show('No tienes permiso para registrar préstamos.', 'err');
    if (!App.soloAdmin()) return;
    Modal.open(`
      <div class="modal-head"><h3> Registrar préstamo</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div class="field"><label>Prestamista / Entidad</label><input id="prPrestamista" placeholder="Ej: Banco, particular, cooperativa…"></div>
        <div class="field"><label>Motivo</label><input id="prMotivo" placeholder="Ej: Capital de trabajo, compra de mercancía…"></div>
        <div class="field"><label>Monto recibido</label><input type="number" id="prMonto" min="0.01" step="0.01" placeholder="0.00"></div>
        <div class="field"><label>Fecha</label><input type="date" id="prFecha" value="${Helpers.todayISO()}"></div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="PrestamosModule.savePrestamo()">Registrar</button>
      </div>`);
  },

  savePrestamo() {
    if (!AuthService.tiene('prestamos.registrar')) return Toast.show('No tienes permiso para registrar préstamos.', 'err');
    if (!App.soloAdmin()) return;
    const prestamista = document.getElementById('prPrestamista').value.trim();
    const motivo = document.getElementById('prMotivo').value.trim();
    const monto = parseFloat(document.getElementById('prMonto').value) || 0;
    const fecha = document.getElementById('prFecha').value || Helpers.todayISO();
    if (!prestamista) return Toast.show('Ingresa el nombre del prestamista.', 'err');
    if (monto <= 0) return Toast.show('Ingresa un monto válido.', 'err');

    const session = AuthService.session();
    const prestamos = DB.get('prestamos');
    const id = DB.nextSeq('prestamo');
    prestamos.push({
      id, prestamista, motivo, monto, saldo: monto,
      fecha: Helpers.dateFromInput(fecha),
      estado: 'pendiente',
      usuario: session ? session.username : 'sistema'
    });
    DB.save('prestamos', prestamos);

    // El préstamo es dinero que ENTRA al negocio
    const contabilidad = DB.get('contabilidad');
    contabilidad.push({
      id: DB.nextSeq('contab'),
      fecha: Helpers.dateFromInput(fecha),
      concepto: `Préstamo recibido — ${prestamista}${motivo ? ' (' + motivo + ')' : ''}`,
      monto,
      tipo: 'ingreso'
    });
    DB.save('contabilidad', contabilidad);
    // DB.saveAll() eliminado — el debounce de 3s agrupa las escrituras

    Modal.close();
    Toast.show('Préstamo registrado correctamente.');
    
    // ⭐ AUDITORÍA: Préstamo registrado
    AuditoriasModule.registrar('Préstamo registrado', {
      prestamista: prestamista,
      motivo: motivo || 'Sin motivo',
      monto: monto,
      fecha: fecha
    }, 'prestamos');
    
    App.refresh();
  },

  pagarPrestamo(id) {
    if (!AuthService.tiene('prestamos.pagar')) return Toast.show('No tienes permiso para pagar préstamos.', 'err');
    if (!App.soloAdmin()) return;
    const p = DB.get('prestamos').find(x => x.id === id);
    if (!p) return;
    Modal.open(`
      <div class="modal-head"><h3>Pagar préstamo — ${Helpers.esc(p.prestamista)}</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <p style="font-size:13px;color:var(--muted);margin-bottom:12px">Saldo pendiente: <b style="color:var(--navy)">${Helpers.fmt(p.saldo)}</b></p>
        <div class="field"><label>Monto a pagar/abonar</label><input type="number" id="ppMonto" min="0.01" max="${p.saldo}" step="0.01" value="${p.saldo}"></div>
        <div class="field"><label>Método de pago</label>
          <select id="ppMetodo"><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option><option value="tarjeta">Tarjeta</option></select>
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="PrestamosModule.confirmarPago(${id})">Registrar pago</button>
      </div>`);
  },

  confirmarPago(id) {
    if (!App.soloAdmin()) return;
    const prestamos = DB.get('prestamos');
    const p = prestamos.find(x => x.id === id);
    if (!p) return;
    let monto = parseFloat(document.getElementById('ppMonto').value) || 0;
    const metodo = document.getElementById('ppMetodo').value;
    if (monto <= 0) return Toast.show('Ingresa un monto válido.', 'err');
    if (monto > p.saldo) monto = p.saldo;

    const saldoAnterior = p.saldo;
    p.saldo -= monto;
    if (p.saldo <= 0.001) { p.saldo = 0; p.estado = 'pagado'; }
    DB.save('prestamos', prestamos);

    const session = AuthService.session();
    const pagos = DB.get('pagosPrestamos');
    pagos.push({
      id: DB.nextSeq('pagoPrestamo'),
      prestamoId: p.id, prestamista: p.prestamista,
      monto, metodo,
      fecha: new Date().toISOString(),
      usuario: session ? session.username : 'sistema'
    });
    DB.save('pagosPrestamos', pagos);

    // El pago del préstamo es dinero que SALE del negocio
    const contabilidad = DB.get('contabilidad');
    contabilidad.push({
      id: DB.nextSeq('contab'),
      fecha: new Date().toISOString(),
      concepto: `Pago de préstamo — ${p.prestamista}`,
      monto,
      tipo: 'egreso'
    });
    DB.save('contabilidad', contabilidad);
    // DB.saveAll() eliminado — el debounce de 3s agrupa las escrituras

    Modal.close();
    Toast.show('Pago de préstamo registrado.');
    
    // ⭐ AUDITORÍA: Pago de préstamo
    AuditoriasModule.registrar('Pago de préstamo', {
      prestamista: p.prestamista,
      monto: monto,
      metodo: metodo,
      saldoAnterior: saldoAnterior,
      saldoActual: p.saldo,
      estado: p.estado
    }, 'prestamos');
    
    App.refresh();
  },

  verPagos(id) {
    const p = DB.get('prestamos').find(x => x.id === id);
    if (!p) return;
    const pagos = (DB.get('pagosPrestamos') || []).filter(x => x.prestamoId === id);
    Modal.open(`
      <div class="modal-head"><h3>Pagos — ${Helpers.esc(p.prestamista)}</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div style="margin-bottom:12px;padding:8px 12px;background:var(--bg);border-radius:6px">
          <span style="font-weight:600">Monto recibido:</span> ${Helpers.fmt(p.monto)}
          <span style="margin-left:16px;font-weight:600">Saldo pendiente:</span> ${Helpers.fmt(p.saldo)}
        </div>
        ${pagos.length ? pagos.map(x => `
          <div style="border:1px solid var(--line);border-radius:6px;padding:8px 12px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center">
            <div><span style="font-weight:600">${Helpers.fmt(x.monto)}</span><span style="margin-left:12px;font-size:12px;color:var(--muted)">${x.metodo}</span></div>
            <div style="font-size:12px;color:var(--muted)">${Helpers.fmtDateTime(x.fecha)}</div>
          </div>`).join('') : '<div class="cart-empty">No hay pagos registrados.</div>'}
      </div>
      <div class="modal-foot"><button class="btn btn-outline" onclick="Modal.close()">Cerrar</button></div>`);
  }
};