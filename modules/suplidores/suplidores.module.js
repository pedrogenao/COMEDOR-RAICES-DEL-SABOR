/* =====================================================================
   MÓDULO: SUPLIDORES - Pago de facturas a proveedores/suplidores
   MEJORAS v2 (mantenidas):
   - Detección de duplicados: mismo proveedor + mismo número + mismo importe + mismo día
   - Admin puede editar y eliminar facturas aunque estén pagadas
   - Al eliminar una factura pagada se revierte el movimiento contable
   - Al editar una factura pagada se registra el ajuste contable
   - Nombre/Razón social en mayúsculas automático al escribir
   - Formato de teléfono automático: 829-222-2842
   MEJORA v3: Filtro por UNA sola fecha (por defecto: hoy), sin rango
   MEJORA v4: KPI "Total pagado del día" recalculado con el filtro
   ===================================================================== */

const SuplidoresModule = {
  // ─── Filtro por una sola fecha ────────────────────────────────────
  _localISO(d) {
    d = d || new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  },

  _filtroFecha() {
    if (!DateFilter) return { fecha: this._localISO() };
    if (!DateFilter._state) DateFilter._state = {};
    let f = DateFilter._state.sup || { fecha: this._localISO() };
    if (f.desde !== undefined || f.hasta !== undefined) {
      f = { fecha: this._localISO() };
      DateFilter._state.sup = f;
    }
    if (f.fecha === undefined) {
      f = { fecha: this._localISO() };
      DateFilter._state.sup = f;
    }
    return f;
  },

  render() {
    const facturas    = [...DB.get('facturasSuplidores')].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    const proveedores = DB.get('proveedores');
    const pendiente   = facturas.filter(f => f.estado !== 'pagada').reduce((a, f) => a + f.saldo, 0);

    const hoy = this._localISO();
    const filtro = this._filtroFecha();

    return `
    <div class="kpis">
      <div class="kpi warn"><div class="label">Pendiente a suplidores</div><div class="value">${Helpers.fmt(pendiente)}</div></div>
      <div class="kpi ok" id="supKpiPagadoWrap">
        <div class="label" id="supKpiPagadoLabel">Pagado del día</div>
        <div class="value" id="supKpiPagadoValue">${Helpers.fmt(0)}</div>
        <div class="sub" id="supKpiPagadoSub"></div>
      </div>
      <div class="kpi navy"><div class="label">Proveedores registrados</div><div class="value">${proveedores.length}</div></div>
      <div class="kpi teal"><div class="label">Facturas registradas</div><div class="value">${facturas.length}</div></div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3> Pago a suplidores</h3>
          <div class="desc">Cuentas por pagar a proveedores de mercancía y servicios</div>
          <div class="desc" id="supDesc" style="font-weight:600"></div>
        </div>
        <div class="toolbar">
          <label style="font-size:12px;color:var(--muted);font-weight:600">Fecha</label>
          <input type="date" id="supFecha" class="select-sm" value="${filtro.fecha || hoy}" max="${hoy}" onchange="SuplidoresModule.filterSup()">
          <button class="btn btn-outline btn-sm" onclick="SuplidoresModule.setRango('hoy')">Hoy</button>
          <button class="btn btn-outline btn-sm" onclick="SuplidoresModule.setRango('todas')">Todas</button>
          ${AuthService.tiene('suplidores.guardar') ? `
            <button class="btn btn-outline btn-sm" onclick="SuplidoresModule.quickProveedor()"> Proveedor</button>
            <button class="btn btn-teal btn-sm" onclick="SuplidoresModule.formFactura()"> Factura de suplidor</button>` : ''}
        </div>
      </div>
      <div class="panel-body flush table-wrap">
        <table id="supTable">
          <thead><tr>
            <th>Factura / Ref</th><th>Proveedor</th><th>Fecha</th>
            <th>Concepto</th><th>Monto</th><th>Saldo</th><th>Estado</th><th>Acciones</th>
          </tr></thead>
          <tbody>
            ${facturas.length ? facturas.map(f => SuplidoresModule._row(f)).join('') : ''}
            <tr id="supVacio" style="display:none">
              <td colspan="8" style="text-align:center;padding:28px;color:var(--muted)">
                No hay facturas de suplidores en la fecha seleccionada.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>`;
  },

  // ─── Filtrado por fecha ───────────────────────────────────────────
  setRango(tipo) {
    const input = document.getElementById('supFecha');
    if (!input) return;
    if (tipo === 'hoy') input.value = this._localISO();
    else input.value = ''; // todas
    this.filterSup();
  },

  filterSup() {
    const fecha = document.getElementById('supFecha')?.value || '';
    if (DateFilter && DateFilter._state) DateFilter._state.sup = { fecha };

    let visibles = 0;
    let totalPagadoFiltro = 0;

    document.querySelectorAll('#supTable tbody tr[data-q]').forEach(tr => {
      const f = tr.dataset.f || '';
      const pagado = parseFloat(tr.dataset.pagado) || 0;
      const ok = !fecha || f === fecha;
      tr.style.display = ok ? '' : 'none';
      if (ok) {
        visibles++;
        totalPagadoFiltro += pagado;
      }
    });

    // Actualizar KPI "Pagado del día"
    const labelEl = document.getElementById('supKpiPagadoLabel');
    const valueEl = document.getElementById('supKpiPagadoValue');
    const subEl   = document.getElementById('supKpiPagadoSub');

    if (labelEl) labelEl.textContent = fecha ? 'Pagado del día' : 'Pagado (todas)';
    if (valueEl) valueEl.textContent = Helpers.fmt(totalPagadoFiltro);
    if (subEl) subEl.textContent = fecha ? Helpers.fmtDate(fecha) : 'Histórico completo';

    const vacio = document.getElementById('supVacio');
    if (vacio) vacio.style.display = visibles ? 'none' : '';

    const desc = document.getElementById('supDesc');
    if (desc) desc.textContent = visibles ? `${visibles} factura(s) en la fecha` : 'Sin facturas en la fecha';
  },

  // =====================================================================
  // FILA DE TABLA — calcula cuánto se ha pagado de cada factura
  // =====================================================================
  _row(f) {
    const esAdmin       = AuthService.isAdmin();
    const esPagada      = f.estado === 'pagada';
    const puedePagadas  = AuthService.tiene('suplidores.editarPagadas');

    // Lo pagado de esta factura = monto original - saldo pendiente
    const pagado = Math.max(0, (Number(f.monto) || 0) - (Number(f.saldo) || 0));

    const btnPagar = (!esPagada && AuthService.tiene('suplidores.pagar'))
      ? `<button class="btn btn-ok btn-sm" onclick="SuplidoresModule.pagarFactura(${f.id})"> Pagar</button>`
      : '';

    const btnEditar = (AuthService.tiene('suplidores.guardar') && (puedePagadas || !esPagada))
      ? `<button class="btn btn-outline btn-sm" onclick="SuplidoresModule.editarFactura(${f.id})" title="Editar factura">✏️</button>`
      : '';

    const btnEliminar = (AuthService.tiene('suplidores.eliminar') && (puedePagadas || !esPagada))
      ? `<button class="btn btn-danger btn-sm" onclick="SuplidoresModule.eliminarFactura(${f.id})" title="Eliminar factura">🗑️</button>`
      : '';

    const sinAcciones = !btnPagar && !btnEditar && !btnEliminar
      ? `<span style="font-size:11px;color:var(--muted)">—</span>`
      : '';

    const fechaISO = this._localISO(new Date(f.fecha));
    const q = Helpers.esc((f.numero + ' ' + f.proveedorNombre).toLowerCase());

    return `<tr data-q="${q}" data-f="${fechaISO}" data-pagado="${pagado}">
      <td><b>${Helpers.esc(f.numero)}</b></td>
      <td>${Helpers.esc(f.proveedorNombre)}</td>
      <td>${Helpers.fmtDate(f.fecha)}</td>
      <td>${Helpers.esc(f.concepto || '—')}</td>
      <td>${Helpers.fmt(f.monto)}</td>
      <td>${Helpers.fmt(f.saldo)}</td>
      <td>${Helpers.estadoBadge(f.estado)}${esPagada && puedePagadas ? ' <span style="font-size:10px;color:var(--muted)">(permiso especial)</span>' : ''}</td>
      <td>
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          ${btnPagar}${btnEditar}${btnEliminar}${sinAcciones}
        </div>
      </td>
    </tr>`;
  },

  // =====================================================================
  // QUICK PROVEEDOR
  // =====================================================================
  quickProveedor() {
    Modal.open(`
      <div class="modal-head"><h3> Nuevo proveedor</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div class="field"><label>Nombre / Razón social</label><input id="prNombre" placeholder="Nombre del proveedor" oninput="this.value = this.value.toUpperCase()"></div>
        <div class="field"><label>Teléfono</label><input id="prTel" placeholder="829-222-2842" maxlength="12" oninput="SuplidoresModule.formatPhone(this)"></div>
        <div class="field"><label>Contacto / Nota</label><input id="prNota" placeholder="Opcional"></div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="SuplidoresModule.saveProveedor()">Guardar</button>
      </div>`);
  },

  formatPhone(input) {
    let value = input.value.replace(/\D/g, '');
    if (value.length > 10) value = value.slice(0, 10);
    if (value.length >= 4 && value.length <= 6) {
      value = value.slice(0, 3) + '-' + value.slice(3);
    } else if (value.length >= 7) {
      value = value.slice(0, 3) + '-' + value.slice(3, 6) + '-' + value.slice(6);
    }
    input.value = value;
  },

  saveProveedor() {
    if (!AuthService.tiene('suplidores.guardar')) return Toast.show('No tienes permiso para crear o editar suplidores.', 'err');
    const nombre = document.getElementById('prNombre').value.trim();
    if (!nombre) return Toast.show('El nombre es obligatorio.', 'err');

    let telefono = document.getElementById('prTel').value.trim();
    if (telefono.length > 0 && telefono.length < 12) {
      telefono = this.formatPhoneString(telefono);
    }

    const proveedores = DB.get('proveedores');
    proveedores.push({
      id: DB.nextSeq('proveedor'),
      nombre: nombre.toUpperCase(),
      telefono: telefono,
      nota: document.getElementById('prNota').value.trim()
    });
    DB.save('proveedores', proveedores);
    Modal.close();
    Toast.show(' Proveedor registrado.');
    AuditoriasModule.registrar('Proveedor creado', { nombre: nombre.toUpperCase() }, 'suplidores');
    App.refresh();
  },

  formatPhoneString(phone) {
    const digits = phone.replace(/\D/g, '');
    if (digits.length === 10) {
      return digits.slice(0, 3) + '-' + digits.slice(3, 6) + '-' + digits.slice(6);
    }
    return phone;
  },

  // =====================================================================
  // FORM FACTURA (CREAR O EDITAR)
  // =====================================================================
  formFactura(id) {
    if (!AuthService.tiene('suplidores.guardar')) return Toast.show('No tienes permiso para crear o editar facturas de suplidores.', 'err');
    const proveedores = DB.get('proveedores');
    if (!proveedores.length) {
      Toast.show('Registra primero un proveedor.', 'warn');
      return this.quickProveedor();
    }

    const factura  = id ? DB.get('facturasSuplidores').find(x => x.id === id) : null;
    const esEdicion = !!factura;
    const esPagada  = esEdicion && factura.estado === 'pagada';

    Modal.open(`
      <div class="modal-head">
        <h3>${esEdicion ? ' Editar' : ' Registrar'} factura de suplidor${esPagada ? ' <span style="color:var(--warn);font-size:12px">(PAGADA)</span>' : ''}</h3>
        <button class="modal-close" onclick="Modal.close()">✕</button>
      </div>
      <div class="modal-body">
        ${esPagada ? `
        <div style="background:#fff3cd;padding:10px 14px;border-radius:8px;margin-bottom:12px;border-left:4px solid #ffc107;font-size:12px">
           Esta factura ya está pagada. Los cambios que hagas ajustarán el registro contable automáticamente.
        </div>` : ''}
        <div style="font-size:11px;color:var(--muted);margin-bottom:10px">Todos los campos son obligatorios (<span style="color:var(--danger,#c0392b)">*</span>).</div>
        <div class="field"><label>Proveedor <span style="color:var(--danger,#c0392b)">*</span></label>
          <select id="fsProveedor">
            <option value="">— Seleccione un proveedor —</option>
            ${proveedores.map(p => `
              <option value="${p.id}" ${esEdicion && p.id === factura.proveedorId ? 'selected' : ''}>
                ${Helpers.esc(p.nombre)}
              </option>`).join('')}
          </select>
        </div>
        <div class="field"><label>N° de factura / referencia <span style="color:var(--danger,#c0392b)">*</span></label>
          <input id="fsNumero" placeholder="Ej: FAC-001" value="${esEdicion ? Helpers.esc(factura.numero) : ''}">
        </div>
        <div class="field"><label>Concepto <span style="color:var(--danger,#c0392b)">*</span></label>
          <input id="fsConcepto" placeholder="Descripción del gasto" value="${esEdicion ? Helpers.esc(factura.concepto || '') : ''}">
        </div>
        <div class="field"><label>Monto <span style="color:var(--danger,#c0392b)">*</span></label>
          <input type="number" id="fsMonto" min="0.01" step="0.01" placeholder="0.00" value="${esEdicion ? factura.monto : ''}">
        </div>
        <div class="field"><label>Fecha <span style="color:var(--danger,#c0392b)">*</span></label>
          <input type="date" id="fsFecha" value="${esEdicion ? factura.fecha.slice(0, 10) : Helpers.todayISO()}">
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="SuplidoresModule.saveFactura(${id || 'null'})">
          ${esEdicion ? ' Actualizar' : ' Guardar'}
        </button>
      </div>`);
  },

  // =====================================================================
  // SAVE FACTURA (CREAR O EDITAR)
  // =====================================================================
  // Duplicado SOLO si coinciden: mismo proveedor + mismo número + mismo importe + misma fecha
  _buscarDuplicado(facturas, { idExcluir, proveedorId, numero, monto, fecha }) {
    const dia = String(fecha || '').slice(0, 10);
    return facturas.find(x =>
      x.id !== idExcluir &&
      x.proveedorId === proveedorId &&
      String(x.numero || '').trim().toLowerCase() === numero.trim().toLowerCase() &&
      Math.abs((x.monto || 0) - monto) < 0.005 &&
      String(x.fecha || '').slice(0, 10) === dia
    );
  },

  saveFactura(id) {
    if (!AuthService.tiene('suplidores.guardar')) return Toast.show('No tienes permiso para crear o editar facturas de suplidores.', 'err');
    const proveedorId = parseInt(document.getElementById('fsProveedor').value);
    const proveedor   = DB.get('proveedores').find(p => p.id === proveedorId);
    const concepto    = document.getElementById('fsConcepto').value.trim();
    const monto       = parseFloat(document.getElementById('fsMonto').value) || 0;
    const fecha       = document.getElementById('fsFecha').value;
    const numero      = document.getElementById('fsNumero').value.trim();

    // Todos los campos son obligatorios
    if (!proveedor) return Toast.show('Selecciona un proveedor.', 'err');
    if (!numero)    return Toast.show('Ingresa el número de factura / referencia.', 'err');
    if (!concepto)  return Toast.show('Ingresa el concepto de la factura.', 'err');
    if (!(monto > 0)) return Toast.show('Ingresa un monto válido.', 'err');
    if (!fecha)     return Toast.show('Selecciona la fecha de la factura.', 'err');

    const facturas = DB.get('facturasSuplidores');

    if (id) {
      const f = facturas.find(x => x.id === id);
      if (!f) return Toast.show('Factura no encontrada.', 'err');

      if (f.estado === 'pagada' && !AuthService.tiene('suplidores.editarPagadas')) {
        return Toast.show('No tienes permiso para editar una factura ya pagada.', 'err');
      }

      const dup = SuplidoresModule._buscarDuplicado(facturas, { idExcluir: id, proveedorId, numero, monto, fecha });
      if (dup) {
        return Toast.show(
          `Ya existe la factura "${dup.numero}" de ${dup.proveedorNombre} del mismo día (${Helpers.fmtDate(dup.fecha)}) con el mismo importe.`,
          'warn'
        );
      }

      const montoAnterior = f.monto;
      const esPagada      = f.estado === 'pagada';

      f.proveedorId     = proveedor.id;
      f.proveedorNombre = proveedor.nombre;
      f.numero          = numero || f.numero;
      f.concepto        = concepto;
      f.fecha           = Helpers.dateFromInput(fecha);

      if (esPagada) {
        f.monto = monto;
        f.saldo = 0;
        if (monto !== montoAnterior) {
          const diff = monto - montoAnterior;
          const contabilidad = DB.get('contabilidad');
          contabilidad.push({
            id: DB.nextSeq('contab'),
            fecha: new Date().toISOString(),
            concepto: `Ajuste factura suplidor ${f.proveedorNombre} — ${f.numero} (${diff > 0 ? '+' : ''}${Helpers.fmt(diff)})`,
            monto: Math.abs(diff),
            tipo: diff > 0 ? 'egreso' : 'ingreso'
          });
          DB.save('contabilidad', contabilidad);
        }
      } else {
        const pagado = f.monto - f.saldo;
        f.monto = monto;
        f.saldo = Math.max(0, monto - pagado);
        if (f.saldo <= 0.001) { f.saldo = 0; f.estado = 'pagada'; }
      }

      DB.save('facturasSuplidores', facturas);

      AuditoriasModule.registrar('Factura de suplidor editada', {
        factura: f.numero,
        proveedor: proveedor.nombre,
        montoAnterior,
        montoNuevo: monto,
        concepto,
        esPagada
      }, 'suplidores');

      Modal.close();
      Toast.show(' Factura actualizada correctamente.');

    } else {
      const newId      = DB.nextSeq('compraSuplidor');
      const numeroFact = numero || ('SUP-' + String(newId).padStart(4, '0'));

      const dup = SuplidoresModule._buscarDuplicado(facturas, { idExcluir: null, proveedorId, numero, monto, fecha });
      if (dup) {
        return Toast.show(
          `Ya existe la factura "${dup.numero}" de ${dup.proveedorNombre} del mismo día (${Helpers.fmtDate(dup.fecha)}) con el mismo importe.`,
          'warn'
        );
      }

      facturas.push({
        id: newId,
        numero: numeroFact,
        proveedorId: proveedor.id,
        proveedorNombre: proveedor.nombre,
        concepto,
        monto,
        saldo: monto,
        fecha: Helpers.dateFromInput(fecha),
        estado: 'pendiente'
      });

      DB.save('facturasSuplidores', facturas);

      AuditoriasModule.registrar('Factura de suplidor creada', {
        factura: numeroFact,
        proveedor: proveedor.nombre,
        monto,
        concepto
      }, 'suplidores');

      Modal.close();
      Toast.show(' Factura de suplidor registrada.');
    }

    App.refresh();
  },

  // =====================================================================
  // EDITAR FACTURA
  // =====================================================================
  editarFactura(id) {
    const f = DB.get('facturasSuplidores').find(x => x.id === id);
    if (!f) return Toast.show('Factura no encontrada.', 'err');
    if (f.estado === 'pagada' && !AuthService.tiene('suplidores.editarPagadas')) {
      return Toast.show('No tienes permiso para editar una factura ya pagada.', 'err');
    }
    this.formFactura(id);
  },

  // =====================================================================
  // ELIMINAR FACTURA
  // =====================================================================
  eliminarFactura(id) {
    if (!AuthService.tiene('suplidores.eliminar')) return Toast.show('No tienes permiso para eliminar facturas de suplidores.', 'err');
    const f = DB.get('facturasSuplidores').find(x => x.id === id);
    if (!f) return Toast.show('Factura no encontrada.', 'err');

    if (f.estado === 'pagada' && !AuthService.tiene('suplidores.editarPagadas')) {
      return Toast.show('No tienes permiso para eliminar una factura ya pagada.', 'err');
    }

    const esPagada = f.estado === 'pagada';
    const aviso    = esPagada
      ? `<br><br><b style="color:var(--danger)"> Esta factura ya fue pagada. Al eliminarla se revertirá el egreso en contabilidad.</b>`
      : '';

    Modal.confirm(
      ' Eliminar factura de suplidor',
      `¿Estás seguro de que deseas eliminar la factura <b>${Helpers.esc(f.numero)}</b> de <b>${Helpers.esc(f.proveedorNombre)}</b> por <b>${Helpers.fmt(f.monto)}</b>?${aviso}<br><br>Esta acción no se puede deshacer.`,
      () => {
        if (esPagada) {
          const montoPagado = f.monto - f.saldo;
          if (montoPagado > 0) {
            const contabilidad = DB.get('contabilidad');
            contabilidad.push({
              id: DB.nextSeq('contab'),
              fecha: new Date().toISOString(),
              concepto: `Anulación — pago a suplidor ${f.proveedorNombre} — ${f.numero}`,
              monto: montoPagado,
              tipo: 'ingreso'
            });
            DB.save('contabilidad', contabilidad);
          }
        }

        const restantes = DB.get('facturasSuplidores').filter(x => x.id !== id);
        DB.save('facturasSuplidores', restantes);

        AuditoriasModule.registrar('Factura de suplidor eliminada', {
          factura: f.numero,
          proveedor: f.proveedorNombre,
          monto: f.monto,
          esPagada
        }, 'suplidores');

        Toast.show(' Factura eliminada' + (esPagada ? ' y egreso revertido en contabilidad.' : '.'));
        App.refresh();
      },
      true
    );
  },

  // =====================================================================
  // PAGAR FACTURA
  // =====================================================================
  pagarFactura(id) {
    if (!AuthService.tiene('suplidores.pagar')) return Toast.show('No tienes permiso para pagar facturas de suplidores.', 'err');
    if (!AuthService.isAdmin()) {
      const caja = CajaService.getEstado();
      if (!caja.abierta) return Toast.show('Debes tener tu caja abierta para registrar pagos a suplidores.', 'err');
    }

    const f = DB.get('facturasSuplidores').find(x => x.id === id);
    if (!f) return Toast.show('Factura no encontrada.', 'err');

    if (f.estado === 'pagada') {
      return Toast.show(
        `La factura ${f.numero} de ${f.proveedorNombre} (${Helpers.fmtDate(f.fecha)}) ya está completamente pagada.`,
        'warn'
      );
    }

    const esAdmin = AuthService.isAdmin();
    const caja    = CajaService.getEstado();

    Modal.open(`
      <div class="modal-head">
        <h3> Pagar a ${Helpers.esc(f.proveedorNombre)}</h3>
        <button class="modal-close" onclick="Modal.close()">✕</button>
      </div>
      <div class="modal-body">
        <div style="background:var(--bg);padding:10px 14px;border-radius:8px;margin-bottom:14px;font-size:13px">
          <div style="display:flex;justify-content:space-between;margin-bottom:4px">
            <span style="color:var(--muted)">Factura / Ref:</span>
            <b>${Helpers.esc(f.numero)}</b>
          </div>
          <div style="display:flex;justify-content:space-between;margin-bottom:4px">
            <span style="color:var(--muted)">Proveedor:</span>
            <b>${Helpers.esc(f.proveedorNombre)}</b>
          </div>
          <div style="display:flex;justify-content:space-between;margin-bottom:4px">
            <span style="color:var(--muted)">Fecha factura:</span>
            <span>${Helpers.fmtDate(f.fecha)}</span>
          </div>
          <div style="display:flex;justify-content:space-between">
            <span style="color:var(--muted)">Saldo pendiente:</span>
            <b style="color:var(--navy)">${Helpers.fmt(f.saldo)}</b>
          </div>
        </div>
        ${!esAdmin && caja.abierta ? `
        <div style="background:var(--bg);padding:8px 12px;border-radius:8px;margin-bottom:12px;font-size:12px;display:flex;justify-content:space-between">
          <span>Disponible en tu caja:</span>
          <b>${Helpers.fmt(caja.totalVentas || 0)}</b>
        </div>` : ''}
        <div class="field"><label>Monto a pagar <span style="color:var(--danger,#c0392b)">*</span></label>
          <input type="number" id="psMonto" min="0.01" max="${f.saldo}" step="0.01" value="${f.saldo}">
        </div>
        <div class="field"><label>Método de pago <span style="color:var(--danger,#c0392b)">*</span></label>
          <select id="psMetodo">
            <option value="">— Seleccione el método —</option>
            <option value="efectivo"> Efectivo</option>
            <option value="transferencia"> Transferencia</option>
            <option value="tarjeta"> Tarjeta</option>
          </select>
        </div>
        ${!esAdmin ? `<div style="font-size:11px;color:var(--muted);margin-top:-6px">Si pagas en efectivo, el monto se descontará de tu caja.</div>` : ''}
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="SuplidoresModule.confirmarPago(${f.id})"> Registrar pago</button>
      </div>`);
  },

  // =====================================================================
  // CONFIRMAR PAGO
  // =====================================================================
  confirmarPago(id) {
    const facturas = DB.get('facturasSuplidores');
    const f = facturas.find(x => x.id === id);
    if (!f) return Toast.show('Factura no encontrada.', 'err');

    if (f.estado === 'pagada') {
      Modal.close();
      return Toast.show(
        `La factura ${f.numero} de ${f.proveedorNombre} ya está completamente pagada.`,
        'warn'
      );
    }

    let monto   = parseFloat(document.getElementById('psMonto').value) || 0;
    const metodo = document.getElementById('psMetodo').value;
    if (monto <= 0) return Toast.show('Ingresa un monto válido.', 'err');
    if (!metodo) return Toast.show('Selecciona el método de pago.', 'err');
    if (monto > f.saldo) monto = f.saldo;

    const esAdmin = AuthService.isAdmin();

    if (!esAdmin && metodo === 'efectivo') {
      const caja = CajaService.getEstado();
      if (!caja.abierta) return Toast.show('Debes tener tu caja abierta para pagar en efectivo.', 'err');
      if ((caja.totalVentas || 0) < monto) {
        return Toast.show(`Saldo insuficiente en caja. Disponible: ${Helpers.fmt(caja.totalVentas || 0)}`, 'err');
      }
    }

    const saldoAnterior = f.saldo;
    f.saldo -= monto;
    if (f.saldo <= 0.001) { f.saldo = 0; f.estado = 'pagada'; }
    DB.save('facturasSuplidores', facturas);

    const session = AuthService.session();
    const pagos   = DB.get('pagosSuplidores');
    pagos.push({
      id: DB.nextSeq('pagoSuplidor'),
      facturaId: f.id,
      facturaNumero: f.numero,
      proveedorId: f.proveedorId,
      proveedorNombre: f.proveedorNombre,
      concepto: f.concepto || '',
      fechaFactura: f.fecha,
      monto,
      metodo,
      fecha: new Date().toISOString(),
      usuario: session ? session.username : 'sistema'
    });
    DB.save('pagosSuplidores', pagos);

    const contabilidad = DB.get('contabilidad');
    contabilidad.push({
      id: DB.nextSeq('contab'),
      fecha: new Date().toISOString(),
      concepto: `Pago suplidor ${f.proveedorNombre} — Fact. ${f.numero} (${metodo})`,
      monto,
      tipo: 'egreso'
    });
    DB.save('contabilidad', contabilidad);

    if (!esAdmin && metodo === 'efectivo') {
      CajaService.descontarEfectivo(monto);
    }

    Modal.close();

    AuditoriasModule.registrar('Pago a suplidor', {
      facturaId: f.id,
      factura: f.numero,
      proveedor: f.proveedorNombre,
      monto,
      metodo,
      saldoAnterior,
      saldoActual: f.saldo
    }, 'suplidores');

    Toast.show(` Pago registrado — ${f.estado === 'pagada' ? 'Factura completamente pagada.' : `Saldo restante: ${Helpers.fmt(f.saldo)}`}`);
    App.refresh();

    // 📤 Notificar por Telegram (async, no bloquea)
    const e = Helpers.esc;
    CajaModule.enviarTelegramTexto(
      `🏭 <b>PAGO A SUPLIDOR</b>\n\n` +
      `🏢 <b>Proveedor:</b> ${e(f.proveedorNombre)}\n` +
      `🧾 <b>Factura / Ref:</b> ${e(f.numero)}\n` +
      (f.concepto ? `📌 <b>Concepto:</b> ${e(f.concepto)}\n` : '') +
      `💵 <b>Monto pagado:</b> ${e(Helpers.fmt(monto))}\n` +
      `💳 <b>Método:</b> ${e(Helpers.cap(metodo))}\n` +
      (f.estado === 'pagada' ? `✅ <b>Factura completamente pagada</b>\n` : `⏳ <b>Saldo pendiente:</b> ${e(Helpers.fmt(f.saldo))}\n`) +
      `👤 <b>Registrado por:</b> ${e(session ? (session.name || session.username) : 'sistema')}\n\n` +
      `🕒 ${e(new Date().toLocaleString('es-DO', { dateStyle: 'short', timeStyle: 'short' }))}`
    );
  }
};

window.SuplidoresModule = SuplidoresModule;
console.log(' SuplidoresModule v4 cargado correctamente (KPI pagado del día + filtro)');