/* =====================================================================
   MÓDULO: SUPLIDORES - Pago de facturas a proveedores/suplidores
   (Cuentas por pagar a suplidores, no confundir con créditos a
   clientes — eso ya se maneja en Créditos/Abonos).

   MEJORAS v2:
   - Detección de duplicados por ID + número + proveedor + fecha (no por monto).
   - Admin puede editar y eliminar facturas aunque estén pagadas.
   - Al eliminar una factura pagada se revierte el movimiento contable.
   - Al editar una factura pagada se registra el ajuste contable.
   - Nombre/Razón social en mayúsculas automático al escribir.
   - Formato de teléfono automático: 829-222-2842.
   ===================================================================== */

const SuplidoresModule = {
  render() {
    const facturas   = [...DB.get('facturasSuplidores')].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    const proveedores = DB.get('proveedores');
    const pendiente  = facturas.filter(f => f.estado !== 'pagada').reduce((a, f) => a + f.saldo, 0);
    const pagadoHoy  = facturas.filter(f => f.estado === 'pagada' && Helpers.isToday(f.fecha)).reduce((a, f) => a + f.monto, 0);

    return `
    <div class="kpis">
      <div class="kpi warn"><div class="label">Pendiente a suplidores</div><div class="value">${Helpers.fmt(pendiente)}</div></div>
      <div class="kpi navy"><div class="label">Proveedores registrados</div><div class="value">${proveedores.length}</div></div>
      <div class="kpi teal"><div class="label">Facturas registradas</div><div class="value">${facturas.length}</div></div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div><h3> Pago a suplidores</h3><div class="desc">Cuentas por pagar a proveedores de mercancía y servicios</div><div class="desc" id="supDesc" style="font-weight:600"></div></div>
        <div class="toolbar">${DateFilter.toolbar('sup', true)}
          ${AuthService.tiene('suplidores.guardar') ? `<button class="btn btn-outline btn-sm" onclick="SuplidoresModule.quickProveedor()"> Proveedor</button>
          <button class="btn btn-teal btn-sm" onclick="SuplidoresModule.formFactura()"> Factura de suplidor</button>` : ''}
        </div>
      </div>
      <div class="panel-body flush table-wrap">
        <table id="supTable">
          <thead><tr>
            <th>Factura / Ref</th><th>Proveedor</th><th>Fecha</th>
            <th>Concepto</th><th>Monto</th><th>Saldo</th><th>Estado</th><th>Acciones</th>
          </tr></thead>
          <tbody>${facturas.length
            ? facturas.map(f => SuplidoresModule._row(f)).join('')
            : ''
          }${DateFilter.vacioRow('sup', 8, 'No hay facturas de suplidores en el rango de fechas seleccionado.')}</tbody>
        </table>
      </div>
    </div>`;
  },

  // =====================================================================
  // FILA DE TABLA
  // =====================================================================
  _row(f) {
    const esAdmin   = AuthService.isAdmin();
    const esPagada  = f.estado === 'pagada';
    const puedePagadas = AuthService.tiene('suplidores.editarPagadas');

    // Botones de acción según rol y estado
    const btnPagar = (!esPagada && AuthService.tiene('suplidores.pagar'))
      ? `<button class="btn btn-ok btn-sm" onclick="SuplidoresModule.pagarFactura(${f.id})"> Pagar</button>`
      : '';

    // El admin puede editar/eliminar incluso facturas pagadas
    const btnEditar = (AuthService.tiene('suplidores.guardar') && (puedePagadas || !esPagada))
      ? `<button class="btn btn-outline btn-sm" onclick="SuplidoresModule.editarFactura(${f.id})" title="Editar factura">✏️</button>`
      : '';

    const btnEliminar = (AuthService.tiene('suplidores.eliminar') && (puedePagadas || !esPagada))
      ? `<button class="btn btn-danger btn-sm" onclick="SuplidoresModule.eliminarFactura(${f.id})" title="Eliminar factura">🗑️</button>`
      : '';

    const sinAcciones = !btnPagar && !btnEditar && !btnEliminar
      ? `<span style="font-size:11px;color:var(--muted)">—</span>`
      : '';

    return `<tr ${DateFilter.attrs(f.fecha, f.monto, !esPagada)}>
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
    // Eliminar cualquier caracter que no sea número
    let value = input.value.replace(/\D/g, '');
    
    // Limitar a 10 dígitos
    if (value.length > 10) {
      value = value.slice(0, 10);
    }
    
    // Formatear como 829-222-2842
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
    
    // Obtener teléfono y asegurar formato correcto
    let telefono = document.getElementById('prTel').value.trim();
    // Si el teléfono tiene menos de 12 caracteres, formatearlo automáticamente
    if (telefono.length > 0 && telefono.length < 12) {
      telefono = this.formatPhoneString(telefono);
    }
    
    const proveedores = DB.get('proveedores');
    proveedores.push({
      id: DB.nextSeq('proveedor'),
      nombre: nombre.toUpperCase(), // Asegurar mayúsculas
      telefono: telefono,
      nota:     document.getElementById('prNota').value.trim()
    });
    DB.save('proveedores', proveedores);
    Modal.close();
    Toast.show(' Proveedor registrado.');
    AuditoriasModule.registrar('Proveedor creado', { nombre: nombre.toUpperCase() }, 'suplidores');
    App.refresh();
  },

  // Función auxiliar para formatear string de teléfono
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
        <div class="field"><label>Proveedor</label>
          <select id="fsProveedor">
            ${proveedores.map(p => `
              <option value="${p.id}" ${esEdicion && p.id === factura.proveedorId ? 'selected' : ''}>
                ${Helpers.esc(p.nombre)}
              </option>`).join('')}
          </select>
        </div>
        <div class="field"><label>N° de factura / referencia</label>
          <input id="fsNumero" placeholder="Ej: FAC-001" value="${esEdicion ? Helpers.esc(factura.numero) : ''}">
        </div>
        <div class="field"><label>Concepto</label>
          <input id="fsConcepto" placeholder="Descripción del gasto" value="${esEdicion ? Helpers.esc(factura.concepto || '') : ''}">
        </div>
        <div class="field"><label>Monto</label>
          <input type="number" id="fsMonto" min="0.01" step="0.01" placeholder="0.00" value="${esEdicion ? factura.monto : ''}">
        </div>
        <div class="field"><label>Fecha</label>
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
  saveFactura(id) {
    if (!AuthService.tiene('suplidores.guardar')) return Toast.show('No tienes permiso para crear o editar facturas de suplidores.', 'err');
    const proveedorId  = parseInt(document.getElementById('fsProveedor').value);
    const proveedor    = DB.get('proveedores').find(p => p.id === proveedorId);
    const concepto     = document.getElementById('fsConcepto').value.trim();
    const monto        = parseFloat(document.getElementById('fsMonto').value) || 0;
    const fecha        = document.getElementById('fsFecha').value || Helpers.todayISO();
    const numero       = document.getElementById('fsNumero').value.trim();

    if (!proveedor)  return Toast.show('Selecciona un proveedor.', 'err');
    if (monto <= 0)  return Toast.show('Ingresa un monto válido.', 'err');

    const facturas = DB.get('facturasSuplidores');

    if (id) {
      // ===== EDITAR =====
      const f = facturas.find(x => x.id === id);
      if (!f) return Toast.show('Factura no encontrada.', 'err');

      // Solo admin puede editar facturas pagadas
      if (f.estado === 'pagada' && !AuthService.tiene('suplidores.editarPagadas')) {
        return Toast.show('No tienes permiso para editar una factura ya pagada.', 'err');
      }

      // Verificar duplicado por número+proveedor (excluyendo esta misma factura)
      if (numero) {
        const dup = facturas.find(x =>
          x.id !== id &&
          x.numero.toLowerCase() === numero.toLowerCase() &&
          x.proveedorId === proveedorId
        );
        if (dup) {
          return Toast.show(
            `Ya existe la factura "${dup.numero}" de ${dup.proveedorNombre} (${Helpers.fmtDate(dup.fecha)}) con ese número. Verifica el número de referencia.`,
            'warn'
          );
        }
      }

      const montoAnterior = f.monto;
      const esPagada      = f.estado === 'pagada';

      f.proveedorId     = proveedor.id;
      f.proveedorNombre = proveedor.nombre;
      f.numero          = numero || f.numero;
      f.concepto        = concepto;
      f.fecha           = Helpers.dateFromInput(fecha);

      if (esPagada) {
        // Factura ya pagada: ajustar contabilidad si el monto cambió
        f.monto = monto;
        f.saldo = 0; // sigue pagada
        if (monto !== montoAnterior) {
          const diff = monto - montoAnterior; // positivo = más gasto, negativo = menos gasto
          const contabilidad = DB.get('contabilidad');
          contabilidad.push({
            id:      DB.nextSeq('contab'),
            fecha:   new Date().toISOString(),
            concepto: `Ajuste factura suplidor ${f.proveedorNombre} — ${f.numero} (${diff > 0 ? '+' : ''}${Helpers.fmt(diff)})`,
            monto:   Math.abs(diff),
            tipo:    diff > 0 ? 'egreso' : 'ingreso'
          });
          DB.save('contabilidad', contabilidad);
        }
      } else {
        // Factura pendiente: recalcular saldo proporcional
        const pagado = f.monto - f.saldo;
        f.monto = monto;
        f.saldo = Math.max(0, monto - pagado);
        if (f.saldo <= 0.001) { f.saldo = 0; f.estado = 'pagada'; }
      }

      DB.save('facturasSuplidores', facturas);

      AuditoriasModule.registrar('Factura de suplidor editada', {
        factura:      f.numero,
        proveedor:    proveedor.nombre,
        montoAnterior,
        montoNuevo:   monto,
        concepto,
        esPagada
      }, 'suplidores');

      Modal.close();
      Toast.show(' Factura actualizada correctamente.');

    } else {
      // ===== CREAR =====
      const newId        = DB.nextSeq('compraSuplidor');
      const numeroFact   = numero || ('SUP-' + String(newId).padStart(4, '0'));

      // Detección de duplicado por número DE FACTURA + proveedor + fecha
      // (no por monto — dos facturas distintas pueden tener el mismo monto)
      if (numero) {
        const dup = facturas.find(x =>
          x.numero.toLowerCase() === numero.toLowerCase() &&
          x.proveedorId === proveedorId
        );
        if (dup) {
          return Toast.show(
            `Ya existe la factura "${dup.numero}" de ${dup.proveedorNombre} registrada el ${Helpers.fmtDate(dup.fecha)}. ` +
            `Si es una factura diferente, usa otro número de referencia.`,
            'warn'
          );
        }
      }

      facturas.push({
        id:             newId,
        numero:         numeroFact,
        proveedorId:    proveedor.id,
        proveedorNombre: proveedor.nombre,
        concepto,
        monto,
        saldo:  monto,
        fecha:  Helpers.dateFromInput(fecha),
        estado: 'pendiente'
      });

      DB.save('facturasSuplidores', facturas);

      AuditoriasModule.registrar('Factura de suplidor creada', {
        factura:   numeroFact,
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
  // EDITAR FACTURA — abre el form (admin puede editar pagadas)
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
  // ELIMINAR FACTURA — admin puede eliminar incluso pagadas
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
        // Si ya estaba pagada, revertir el egreso en contabilidad
        if (esPagada) {
          const montoPagado = f.monto - f.saldo; // lo que realmente se pagó
          if (montoPagado > 0) {
            const contabilidad = DB.get('contabilidad');
            contabilidad.push({
              id:       DB.nextSeq('contab'),
              fecha:    new Date().toISOString(),
              concepto: `Anulación — pago a suplidor ${f.proveedorNombre} — ${f.numero}`,
              monto:    montoPagado,
              tipo:     'ingreso'   // revierte el egreso anterior
            });
            DB.save('contabilidad', contabilidad);
          }
        }

        const restantes = DB.get('facturasSuplidores').filter(x => x.id !== id);
        DB.save('facturasSuplidores', restantes);

        AuditoriasModule.registrar('Factura de suplidor eliminada', {
          factura:   f.numero,
          proveedor: f.proveedorNombre,
          monto:     f.monto,
          esPagada
        }, 'suplidores');

        Toast.show(' Factura eliminada' + (esPagada ? ' y egreso revertido en contabilidad.' : '.'));
        App.refresh();
      },
      true
    );
  },

  // =====================================================================
  // PAGAR FACTURA — abre modal de pago
  // =====================================================================
  pagarFactura(id) {
    if (!AuthService.tiene('suplidores.pagar')) return Toast.show('No tienes permiso para pagar facturas de suplidores.', 'err');
    if (!AuthService.isAdmin()) {
      const caja = CajaService.getEstado();
      if (!caja.abierta) return Toast.show('Debes tener tu caja abierta para registrar pagos a suplidores.', 'err');
    }

    // Buscar por ID exacto (no por monto ni por proveedor)
    const f = DB.get('facturasSuplidores').find(x => x.id === id);
    if (!f) return Toast.show('Factura no encontrada.', 'err');

    // Verificación por ID + número + estado — nunca por monto solo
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
        <div class="field"><label>Monto a pagar</label>
          <input type="number" id="psMonto" min="0.01" max="${f.saldo}" step="0.01" value="${f.saldo}">
        </div>
        <div class="field"><label>Método de pago</label>
          <select id="psMetodo">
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

    // Búsqueda siempre por ID único — nunca puede confundirse con otra factura
    const f = facturas.find(x => x.id === id);
    if (!f) return Toast.show('Factura no encontrada.', 'err');

    // Doble verificación: si ya está pagada (p.ej. otro dispositivo la pagó antes)
    if (f.estado === 'pagada') {
      Modal.close();
      return Toast.show(
        `La factura ${f.numero} de ${f.proveedorNombre} ya está completamente pagada.`,
        'warn'
      );
    }

    let monto  = parseFloat(document.getElementById('psMonto').value) || 0;
    const metodo = document.getElementById('psMetodo').value;
    if (monto <= 0) return Toast.show('Ingresa un monto válido.', 'err');
    if (monto > f.saldo) monto = f.saldo; // no pagar más de lo que se debe

    const esAdmin = AuthService.isAdmin();

    // Cajeros/vendedores: verificar saldo en caja si pagan en efectivo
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

    // Registrar en historial de pagos con referencia completa
    const session = AuthService.session();
    const pagos   = DB.get('pagosSuplidores');
    pagos.push({
      id:              DB.nextSeq('pagoSuplidor'),
      facturaId:       f.id,           // ← ID único de la factura
      facturaNumero:   f.numero,       // ← número/referencia de la factura
      proveedorId:     f.proveedorId,
      proveedorNombre: f.proveedorNombre,
      concepto:        f.concepto || '',
      fechaFactura:    f.fecha,        // ← fecha de la factura original
      monto,
      metodo,
      fecha:    new Date().toISOString(),
      usuario:  session ? session.username : 'sistema'
    });
    DB.save('pagosSuplidores', pagos);

    // Registrar egreso en contabilidad con referencia completa
    const contabilidad = DB.get('contabilidad');
    contabilidad.push({
      id:       DB.nextSeq('contab'),
      fecha:    new Date().toISOString(),
      concepto: `Pago suplidor ${f.proveedorNombre} — Fact. ${f.numero} (${metodo})`,
      monto,
      tipo:     'egreso'
    });
    DB.save('contabilidad', contabilidad);

    // Descontar de la caja si fue en efectivo (cajero/vendedor)
    if (!esAdmin && metodo === 'efectivo') {
      CajaService.descontarEfectivo(monto);
    }

    Modal.close();

    AuditoriasModule.registrar('Pago a suplidor', {
      facturaId:    f.id,
      factura:      f.numero,
      proveedor:    f.proveedorNombre,
      monto,
      metodo,
      saldoAnterior,
      saldoActual:  f.saldo
    }, 'suplidores');

    Toast.show(` Pago registrado — ${f.estado === 'pagada' ? 'Factura completamente pagada.' : `Saldo restante: ${Helpers.fmt(f.saldo)}`}`);
    App.refresh();
  }
};

window.SuplidoresModule = SuplidoresModule;
console.log(' SuplidoresModule v2 cargado correctamente');