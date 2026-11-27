/* =====================================================================
   MÓDULO: NOMINA - Pago a empleados
   Lo usa el administrador y cualquier rol al que el administrador
   le haya activado el permiso "Pago a Empleados" (Roles y Usuarios).
   ===================================================================== */

const NominaModule = {
  // ¿El usuario actual puede pagar empleados? (admin siempre; otros roles si el admin lo permitió)
  puede() {
    return AuthService.can('nomina');
  },

  _sinPermiso() {
    if (!this.puede()) { Toast.show('No tienes permiso para pagar empleados.', 'err'); return true; }
    return false;
  },

  render() {
    if (!NominaModule.puede()) {
      return `<div class="panel"><div class="panel-body" style="text-align:center;padding:40px;color:var(--muted)">No tienes permiso para pagar empleados. Solicítalo al administrador.</div></div>`;
    }
    const pagos = [...DB.get('pagosNomina')].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    const hoy = pagos.filter(p => Helpers.isToday(p.fecha)).reduce((a, p) => a + p.monto, 0);
    const total = pagos.reduce((a, p) => a + p.monto, 0);

    return `
    <div class="kpis">
      <div class="kpi danger"><div class="ic"></div><div class="label">Pagado hoy</div><div class="value">${Helpers.fmt(hoy)}</div></div>
      <div class="kpi navy"><div class="ic"></div><div class="label">Total histórico</div><div class="value">${Helpers.fmt(total)}</div></div>
    </div>
    <div class="panel">
      <div class="panel-head">
        <div><h3>Pago a empleados</h3><div class="desc">Pagos de salario / nómina. Los faltantes de caja se descuentan y los sobrantes se suman automáticamente al sueldo</div><div class="desc" id="nomDesc" style="font-weight:600"></div></div>
        <div class="toolbar">${DateFilter.toolbar('nom')}
        <button class="btn btn-teal btn-sm" onclick="NominaModule.pagoEmpleado()">+ Registrar pago</button></div>
      </div>
      <div class="panel-body flush table-wrap">
        <table id="nomTable"><thead><tr><th>Fecha</th><th>Empleado</th><th>Concepto</th><th>Monto</th><th>Registrado por</th></tr></thead>
        <tbody>${pagos.length ? pagos.map(p => `<tr ${DateFilter.attrs(p.fecha, p.monto)}>
          <td>${Helpers.fmtDateTime(p.fecha)}</td>
          <td>${Helpers.esc(p.nombre)}</td>
          <td>${Helpers.esc(p.concepto)}</td>
          <td>${Helpers.fmt(p.monto)}</td>
          <td>${Helpers.esc(p.registradoPor)}</td>
        </tr>`).join('') : ''}${DateFilter.vacioRow('nom', 5, 'No hay pagos de nómina en el rango de fechas seleccionado.')}</tbody></table>
      </div>
    </div>`;
  },

  pagoEmpleado() {
    if (this._sinPermiso()) return;
    const users = AuthService.getUsers();
    const yo = AuthService.session()?.username;
    // No se lista a los administradores ni a la persona que está registrando el pago
    const list = Object.entries(users).filter(([u, d]) => d.role !== ROLES.ADMIN && d.activo !== false && u !== yo);
    if (!list.length) return Toast.show('No hay empleados registrados.', 'warn');
    Modal.open(`
      <div class="modal-head"><h3> Pago a empleados</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div class="field"><label>Empleado</label>
          <select id="peUser" onchange="NominaModule.actualizarMontoEmpleado()">
            <option value="">Selecciona…</option>
            ${list.map(([u, d]) => `<option value="${u}">${Helpers.esc(d.name)} — ${ROLE_LABELS[d.role] || d.role}</option>`).join('')}
          </select>
        </div>
        <div id="peInfo" style="font-size:12px;color:var(--muted);margin-bottom:10px"></div>
        <div class="field"><label>Monto a pagar</label><input type="number" id="peMonto" min="0.01" step="0.01" value="0"></div>
        <div class="field"><label>Concepto</label><input id="peConcepto" placeholder="Ej: Pago de nómina quincenal" value="Pago de nómina"></div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="NominaModule.confirmarPagoEmpleado()">Registrar pago</button>
      </div>`);
  },

  actualizarMontoEmpleado() {
    const uname = document.getElementById('peUser').value;
    const users = AuthService.getUsers();
    const u = users[uname];
    const info = document.getElementById('peInfo');
    const montoInput = document.getElementById('peMonto');
    if (!u) { if (info) info.innerHTML = ''; return; }
    const descuentos = (CajaService.getDescuentosNomina ? CajaService.getDescuentosNomina() : []).filter(d => d.usuario === uname && !d.aplicado);
    const totalDesc = descuentos.reduce((a, d) => a + d.monto, 0);
    const bonos = (CajaService.getBonosNomina ? CajaService.getBonosNomina() : []).filter(b => b.usuario === uname && !b.aplicado);
    const totalBonos = bonos.reduce((a, b) => a + b.monto, 0);
    const neto = Math.max(0, (u.salarioMensual || 0) - totalDesc + totalBonos);
    if (info) info.innerHTML = `Salario mensual: <b>${Helpers.fmt(u.salarioMensual || 0)}</b>` +
      (totalDesc > 0 ? ` · Descuentos por faltante: <b style="color:var(--danger)">− ${Helpers.fmt(totalDesc)}</b>` : '') +
      (totalBonos > 0 ? ` · Sobrantes de caja: <b style="color:var(--teal-dark)">+ ${Helpers.fmt(totalBonos)}</b>` : '') +
      ((totalDesc > 0 || totalBonos > 0) ? ` · Neto sugerido: <b>${Helpers.fmt(neto)}</b>` : '');
    if (montoInput) montoInput.value = neto;
  },

  confirmarPagoEmpleado() {
    if (this._sinPermiso()) return;
    const uname = document.getElementById('peUser').value;
    const monto = parseFloat(document.getElementById('peMonto').value) || 0;
    const concepto = document.getElementById('peConcepto').value.trim() || 'Pago de nómina';
    if (!uname) return Toast.show('Selecciona un empleado.', 'err');
    if (monto <= 0) return Toast.show('Ingresa un monto válido.', 'err');

    const users = AuthService.getUsers();
    const u = users[uname];
    const session = AuthService.session();
    if (!u || u.activo === false || u.role === ROLES.ADMIN || uname === session?.username) return Toast.show('Empleado no válido para este pago.', 'err');

    const pagosNomina = DB.get('pagosNomina');
    pagosNomina.push({
      id: DB.nextSeq('nomina'),
      fecha: new Date().toISOString(),
      usuario: uname,
      nombre: u ? u.name : uname,
      monto, concepto,
      registradoPor: session ? session.username : 'sistema'
    });
    DB.save('pagosNomina', pagosNomina);

    const descuentos = DB.get('descuentos_nomina');
    descuentos.forEach(d => { if (d.usuario === uname && !d.aplicado) d.aplicado = true; });
    DB.save('descuentos_nomina', descuentos);

    const bonos = DB.get('bonos_nomina');
    bonos.forEach(b => { if (b.usuario === uname && !b.aplicado) b.aplicado = true; });
    DB.save('bonos_nomina', bonos);

    const contabilidad = DB.get('contabilidad');
    contabilidad.push({
      id: DB.nextSeq('contab'),
      fecha: new Date().toISOString(),
      concepto: `${concepto} — ${u ? u.name : uname}`,
      monto,
      tipo: 'egreso'
    });
    DB.save('contabilidad', contabilidad);
    // DB.saveAll() eliminado — el debounce de 3s agrupa las escrituras

    Modal.close();
    Toast.show('Pago a empleado registrado.');
    App.refresh();
    // En confirmarPagoEmpleado()
    AuditoriasModule.registrar('Pago de nómina', {
      empleado: uname,
      monto: monto,
      concepto: concepto,
      registradoPor: session ? session.username : 'sistema'
    }, 'nomina');
  }
};
