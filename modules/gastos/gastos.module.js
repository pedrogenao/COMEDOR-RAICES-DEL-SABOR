/* =====================================================================
   MÓDULO: GASTOS - Pago de servicio / gastos operativos
   MEJORA: Filtro por UNA sola fecha (por defecto: hoy), sin rango
   MEJORA: KPI "Total" se recalcula según la fecha filtrada
   ===================================================================== */

const GastosModule = {
  // Fecha local (YYYY-MM-DD) para no desfasar el día por zona horaria
  _localISO(d) {
    d = d || new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  },

  // Filtro de una sola fecha (por defecto hoy). '' = todas.
  _filtroFecha() {
    if (!DateFilter) return { fecha: this._localISO() };
    if (!DateFilter._state) DateFilter._state = {};
    let f = DateFilter._state.gas || { fecha: this._localISO() };
    if (f.desde !== undefined || f.hasta !== undefined) {
      f = { fecha: this._localISO() };
      DateFilter._state.gas = f;
    }
    if (f.fecha === undefined) {
      f = { fecha: this._localISO() };
      DateFilter._state.gas = f;
    }
    return f;
  },

  render() {
    if (!AuthService.can('gastos')) {
      return `<div class="panel"><div class="panel-body" style="text-align:center;padding:40px;color:var(--muted)"> No tienes permiso para acceder a este módulo.</div></div>`;
    }
    const esAdmin = AuthService.isAdmin();
    const gastosTodos = [...DB.get('gastos')].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    // Un cajero/vendedor solo ve sus propios pagos; el admin ve todos.
    const gastos = (esAdmin || AuthService.tiene('gastos.verTodos'))
      ? gastosTodos
      : gastosTodos.filter(g => g.usuario === AuthService.session()?.username);

    // Totales históricos (siempre visibles, no dependen del filtro)
    const totalHistorico = gastos.reduce((a, g) => a + g.monto, 0);

    const hoyISO = this._localISO();
    const filtro = this._filtroFecha();

    return `
    <div class="kpis">
      <div class="kpi danger">
        <div class="label" id="gasTotalDiaLabel">Total del día</div>
        <div class="value" id="gasTotalDiaValue">${Helpers.fmt(0)}</div>
        <div class="sub" id="gasTotalDiaSub"></div>
      </div>
      <div class="kpi navy">
        <div class="label">Histórico total</div>
        <div class="value">${Helpers.fmt(totalHistorico)}</div>
        <div class="sub">${gastos.length} gasto(s) registrado(s)</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3> Pago de servicio / gastos</h3>
          <div class="desc">Luz, agua, internet, alquiler, suministros, mantenimiento, etc.</div>
          <div class="desc" id="gasDesc" style="font-weight:600"></div>
        </div>
        <div class="toolbar">
          <label style="font-size:12px;color:var(--muted);font-weight:600">Fecha</label>
          <input type="date" id="gasFecha" class="select-sm" value="${filtro.fecha || hoyISO}" max="${hoyISO}" onchange="GastosModule.filterGastos()">
          <button class="btn btn-outline btn-sm" onclick="GastosModule.setRango('hoy')">Hoy</button>
          <button class="btn btn-outline btn-sm" onclick="GastosModule.setRango('todas')">Todas</button>
          <button class="btn btn-teal btn-sm" onclick="GastosModule.formGasto()">+ Registrar pago</button>
        </div>
      </div>
      <div class="panel-body flush table-wrap">
        <table id="gasTable">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Concepto</th>
              <th>Categoría</th>
              <th>Método</th>
              <th>Monto</th>
              <th>Registrado por</th>
            </tr>
          </thead>
          <tbody>
            ${gastos.length ? gastos.map(g => this._rowGasto(g)).join('') : ''}
            <tr id="gasVacio" style="display:none">
              <td colspan="6" style="text-align:center;padding:28px;color:var(--muted)">
                No hay pagos de servicio en la fecha seleccionada.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>`;
  },

  _rowGasto(g) {
    const f = this._localISO(new Date(g.fecha));
    const q = Helpers.esc((g.concepto + ' ' + g.categoria + ' ' + g.usuario).toLowerCase());
    return `<tr data-q="${q}" data-f="${f}" data-monto="${Number(g.monto) || 0}">
      <td>${Helpers.fmtDateTime(g.fecha)}</td>
      <td>${Helpers.esc(g.concepto)}</td>
      <td>${Helpers.esc(g.categoria)}</td>
      <td>${Helpers.cap(g.metodo)}</td>
      <td>${Helpers.fmt(g.monto)}</td>
      <td>${Helpers.esc(g.usuario)}</td>
    </tr>`;
  },

  setRango(tipo) {
    const input = document.getElementById('gasFecha');
    if (!input) return;
    if (tipo === 'hoy') {
      input.value = this._localISO();
    } else {
      input.value = ''; // '' = mostrar todas
    }
    this.filterGastos();
  },

  filterGastos() {
    const fecha = document.getElementById('gasFecha')?.value || '';
    if (DateFilter && DateFilter._state) DateFilter._state.gas = { fecha };

    let visibles = 0;
    let totalFiltro = 0;

    document.querySelectorAll('#gasTable tbody tr[data-q]').forEach(tr => {
      const f = tr.dataset.f || '';
      const monto = parseFloat(tr.dataset.monto) || 0;
      const okFecha = !fecha || f === fecha;
      tr.style.display = okFecha ? '' : 'none';
      if (okFecha) {
        visibles++;
        totalFiltro += monto;
      }
    });

    // Actualizar KPI del total filtrado
    const labelEl = document.getElementById('gasTotalDiaLabel');
    const valueEl = document.getElementById('gasTotalDiaValue');
    const subEl   = document.getElementById('gasTotalDiaSub');

    if (labelEl) labelEl.textContent = fecha ? 'Total del día' : 'Total filtrado';
    if (valueEl) valueEl.textContent = Helpers.fmt(totalFiltro);
    if (subEl) subEl.textContent = fecha ? Helpers.fmtDate(fecha) : 'Todas las fechas';

    const vacio = document.getElementById('gasVacio');
    if (vacio) vacio.style.display = visibles ? 'none' : '';

    const desc = document.getElementById('gasDesc');
    if (desc) desc.textContent = visibles ? `${visibles} gasto(s) en la fecha` : 'Sin gastos en la fecha';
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
        <div style="font-size:11px;color:var(--muted);margin-bottom:10px">Todos los campos son obligatorios (<span style="color:var(--danger,#c0392b)">*</span>).</div>
        <div class="field"><label>Concepto <span style="color:var(--danger,#c0392b)">*</span></label><input id="gsConcepto" placeholder="Ej: Pago de luz de noviembre"></div>
        <div class="field"><label>Categoría <span style="color:var(--danger,#c0392b)">*</span></label>
          <select id="gsCategoria">
            <option value="">— Seleccione una categoría —</option>
            <option value="Luz">Luz</option>
            <option value="Agua">Agua</option>
            <option value="Internet">Internet</option>
            <option value="Teléfono">Teléfono</option>
            <option value="Alquiler">Alquiler</option>
            <option value="Suministros">Suministros / insumos</option>
            <option value="Mantenimiento">Mantenimiento</option>
            <option value="Transporte">Transporte</option>
            <option value="Otro">Otro</option>
          </select>
        </div>
        <div class="field"><label>Monto <span style="color:var(--danger,#c0392b)">*</span></label><input type="number" id="gsMonto" min="0.01" step="0.01" placeholder="0.00"></div>
        <div class="field"><label>Método de pago <span style="color:var(--danger,#c0392b)">*</span></label>
          <select id="gsMetodo"><option value="">— Seleccione el método —</option><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option><option value="tarjeta">Tarjeta</option></select>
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
    if (!categoria) return Toast.show('Selecciona la categoría del pago.', 'err');
    if (!(monto > 0)) return Toast.show('Ingresa un monto válido.', 'err');
    if (!metodo) return Toast.show('Selecciona el método de pago.', 'err');

    const session = AuthService.session();
    const esAdmin = AuthService.isAdmin();

    // Cajeros / vendedores: el pago en efectivo SALE de su propia caja.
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

    Modal.close();
    Toast.show('Pago de servicio/gasto registrado.');
    App.refresh();

    // 📤 Notificar por Telegram (async, no bloquea)
    const e = Helpers.esc;
    CajaModule.enviarTelegramTexto(
      `🧾 <b>PAGO DE SERVICIO / GASTO</b>\n\n` +
      `📌 <b>Concepto:</b> ${e(concepto)}\n` +
      `🏷️ <b>Categoría:</b> ${e(categoria)}\n` +
      `💵 <b>Monto:</b> ${e(Helpers.fmt(monto))}\n` +
      `💳 <b>Método:</b> ${e(Helpers.cap(metodo))}\n` +
      `👤 <b>Registrado por:</b> ${e(session ? (session.name || session.username) : 'sistema')}\n\n` +
      `🕒 ${e(new Date().toLocaleString('es-DO', { dateStyle: 'short', timeStyle: 'short' }))}`
    );

    AuditoriasModule.registrar('Gasto registrado', {
      concepto: concepto,
      categoria: categoria,
      monto: monto,
      metodo: metodo
    }, 'gastos');
  }
};