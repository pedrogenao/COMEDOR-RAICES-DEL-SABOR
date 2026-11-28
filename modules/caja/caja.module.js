/* =====================================================================
   MÓDULO: CAJA - Controlador de caja
   VERSIÓN MEJORADA - Con validación correcta para cierre + Cuadre con pestañas
   MEJORA: Envío de resumen de cierre por Telegram
   FIX: Ventas del día en Telegram = totalVendidoHoy (sin fondo ni ajustes)
   ===================================================================== */

const CajaModule = {
  _cuadreModo: 'productos-fecha',

  // ⭐ MEJORADO: refrescarCuadre ahora acepta "modo" y propaga fechas + producto
  refrescarCuadre(modo) {
    const empleado = AuthService.isAdmin()
      ? (document.getElementById('cuadreFiltroEmpleado')?.value || 'todos')
      : AuthService.session()?.username;
    const fecha = document.getElementById('cuadreFecha')?.value || Helpers.todayLocalISO();
    const producto = document.getElementById('cuadreFiltroProducto')?.value || 'todos';

    const modoActual = modo || CajaModule._cuadreModo || 'productos-fecha';
    CajaModule._cuadreModo = modoActual;

    const cont = document.getElementById('cuadreResultados');
    if (cont) cont.innerHTML = CajaTemplates.cuadreResultadosAdmin(empleado, fecha, modoActual, producto);

    document.querySelectorAll('.cuadre-tab').forEach(t => {
      t.classList.toggle('active', t.dataset.modo === modoActual);
    });
  },

  // Filtro de fecha única del listado de cierres (pantalla Cierre de Caja)
  refrescarCierres() {
    const fecha = document.getElementById('cierresFecha')?.value || Helpers.todayLocalISO();
    const cont = document.getElementById('cierresListado');
    if (cont) cont.innerHTML = CajaTemplates.tablaCierresDelDia(fecha);
  },
  hoyCierres() {
    const f = document.getElementById('cierresFecha');
    if (f) f.value = Helpers.todayLocalISO();
    CajaModule.refrescarCierres();
  },

  abrirCaja() {
    if (!AuthService.puedeAbrirCaja()) {
      Toast.show('No tienes permiso para abrir la caja.', 'err');
      return;
    }
    Modal.open(`
      <div class="modal-head"><h3> Abrir Caja</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div class="field"><label>Fondo inicial en efectivo</label><input type="number" id="fondoInicial" min="0" step="0.01" placeholder="0.00"></div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="CajaModule.confirmarAbrirCaja()">Abrir Caja</button>
      </div>`);
  },

  confirmarAbrirCaja() {
    const fondo = parseFloat(document.getElementById('fondoInicial').value) || 0;
    const usuario = AuthService.session();
    CajaService.abrirCaja(fondo, usuario);
    Modal.close();
    Toast.show('Caja abierta correctamente.');

    AuditoriasModule.registrar('Apertura de caja', {
      fondoInicial: fondo,
      usuario: usuario?.name || 'sistema'
    }, 'caja');

    App.refresh();
    App.updateCajaStatus();
    if (typeof VentasModule !== 'undefined' && VentasModule._renderVentasView) {
      VentasModule._renderVentasView();
    }
  },

  cerrarCaja() {
    if (!AuthService.puedeCerrarCaja()) {
      Toast.show('No tienes permiso para cerrar la caja.', 'err');
      return;
    }

    const caja = CajaService.getEstado();
    if (!caja.abierta) return Toast.show('La caja ya está cerrada.', 'warn');

    const validacion = VentasModule.validarCierreCaja();
    if (!validacion.ok) {
      return Toast.show(validacion.message, 'err');
    }

    const creditos = DB.get('creditos') || [];
    const pendientes = creditos.filter(c => c.estado === 'pendiente' && c.saldo > 0);

    const session = AuthService.session();
    const misFacturasHoy = DB.get('facturas').filter(f => f.usuario === session?.username && Helpers.isToday(f.fecha) && !f.anulada);
    const totalVendidoHoy = misFacturasHoy.reduce((a, f) => a + f.total, 0);
    const ventasEfectivo = misFacturasHoy.filter(f => f.metodo === 'efectivo').reduce((a, f) => a + f.total, 0);
    const ventasTarjeta = misFacturasHoy.filter(f => f.metodo === 'tarjeta').reduce((a, f) => a + f.total, 0);
    const ventasTransferencia = misFacturasHoy.filter(f => f.metodo === 'transferencia').reduce((a, f) => a + f.total, 0);
    const ventasCredito = misFacturasHoy.filter(f => f.metodo === 'credito').reduce((a, f) => a + f.total, 0);

    const misAbonosHoy = (DB.get('abonos') || []).filter(a => a.usuario === session?.username && Helpers.isToday(a.fecha));
    const abonosEfectivo = misAbonosHoy.filter(a => a.metodo === 'efectivo').reduce((a2, a) => a2 + a.monto, 0);
    const abonosNoEfectivo = misAbonosHoy.filter(a => a.metodo !== 'efectivo').reduce((a2, a) => a2 + a.monto, 0);

    const gastosHoy = (DB.get('gastos') || []).filter(g => g.usuario === session?.username && g.metodo === 'efectivo' && Helpers.isToday(g.fecha));
    const totalGastosEfectivo = gastosHoy.reduce((a, g) => a + g.monto, 0);

    const pagosSuplidoresHoy = (DB.get('pagosSuplidores') || []).filter(p => p.usuario === session?.username && p.metodo === 'efectivo' && Helpers.isToday(p.fecha));
    const totalPagosSuplidoresEfectivo = pagosSuplidoresHoy.reduce((a, p) => a + p.monto, 0);

    Modal.open(`
      <div class="modal-head"><h3> Cerrar Caja</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div style="background:var(--bg);border-radius:10px;padding:14px 16px;margin-bottom:16px">
          <div style="font-weight:700;font-size:13px;margin-bottom:10px;color:var(--navy)"> Detalle de tu turno</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px">
            <div style="background:#fff;border-radius:8px;padding:10px 12px;border:1px solid var(--line)">
              <div style="font-size:11px;color:var(--muted);text-transform:uppercase">Abriste con</div>
              <div style="font-weight:700;font-size:15px">${Helpers.fmt(caja.fondoInicial || 0)}</div>
            </div>
            <div style="background:#fff;border-radius:8px;padding:10px 12px;border:1px solid var(--line)">
              <div style="font-size:11px;color:var(--muted);text-transform:uppercase">Vendiste hoy (todo)</div>
              <div style="font-weight:700;font-size:15px;color:var(--teal)">${Helpers.fmt(totalVendidoHoy)}</div>
            </div>
            <div style="background:#fff;border-radius:8px;padding:10px 12px;border:1px solid var(--line)">
              <div style="font-size:11px;color:var(--muted);text-transform:uppercase">Pagaste en servicios/suplidores</div>
              <div style="font-weight:700;font-size:15px;color:${(totalGastosEfectivo + totalPagosSuplidoresEfectivo) > 0 ? 'var(--danger)' : 'var(--muted)'}">${(totalGastosEfectivo + totalPagosSuplidoresEfectivo) > 0 ? '− ' : ''}${Helpers.fmt(totalGastosEfectivo + totalPagosSuplidoresEfectivo)}</div>
            </div>
            <div style="background:#fff;border-radius:8px;padding:10px 12px;border:1px solid var(--line)">
              <div style="font-size:11px;color:var(--muted);text-transform:uppercase">Efectivo esperado en caja</div>
              <div style="font-weight:700;font-size:15px;color:var(--ok)">${Helpers.fmt(caja.totalVentas || 0)}</div>
            </div>
          </div>
          <div style="margin-top:12px;border-top:1px dashed var(--line);padding-top:10px;font-size:12.5px;color:var(--muted)">
            <div style="display:flex;justify-content:space-between;padding:2px 0"><span> Ventas en efectivo</span><span style="font-weight:700;color:var(--navy)">${Helpers.fmt(ventasEfectivo)}</span></div>
            <div style="display:flex;justify-content:space-between;padding:2px 0"><span> Ventas con tarjeta</span><span>${Helpers.fmt(ventasTarjeta)}</span></div>
            <div style="display:flex;justify-content:space-between;padding:2px 0"><span> Ventas por transferencia</span><span>${Helpers.fmt(ventasTransferencia)}</span></div>
            <div style="display:flex;justify-content:space-between;padding:2px 0"><span> Ventas a crédito (no entra dinero aún)</span><span>${Helpers.fmt(ventasCredito)}</span></div>
            ${misAbonosHoy.length ? `
            <div style="display:flex;justify-content:space-between;padding:2px 0"><span> Abonos a crédito en efectivo</span><span style="font-weight:700;color:var(--navy)">${Helpers.fmt(abonosEfectivo)}</span></div>
            <div style="display:flex;justify-content:space-between;padding:2px 0"><span> Abonos a crédito (tarjeta/transferencia)</span><span>${Helpers.fmt(abonosNoEfectivo)}</span></div>` : ''}
            ${gastosHoy.length ? `
            <div style="display:flex;justify-content:space-between;padding:2px 0"><span> Pagos de servicio en efectivo</span><span style="font-weight:700;color:var(--danger)">− ${Helpers.fmt(totalGastosEfectivo)}</span></div>` : ''}
            ${pagosSuplidoresHoy.length ? `
            <div style="display:flex;justify-content:space-between;padding:2px 0"><span> Pagos a suplidores en efectivo</span><span style="font-weight:700;color:var(--danger)">− ${Helpers.fmt(totalPagosSuplidoresEfectivo)}</span></div>` : ''}
          </div>
          ${gastosHoy.length ? `
          <div style="margin-top:10px;font-size:12px;color:var(--muted)">
            Detalle pagos de servicio: ${gastosHoy.map(g => `${Helpers.esc(g.concepto)} (${Helpers.fmt(g.monto)})`).join(', ')}
          </div>` : ''}
          ${pagosSuplidoresHoy.length ? `
          <div style="margin-top:4px;font-size:12px;color:var(--muted)">
            Detalle pagos a suplidores: ${pagosSuplidoresHoy.map(p => `${Helpers.esc(p.proveedorNombre)} (${Helpers.fmt(p.monto)})`).join(', ')}
          </div>` : ''}
        </div>

        ${pendientes.length > 0 ? `
        <div style="background:#fff3cd;padding:12px;border-radius:8px;margin-bottom:14px;border-left:4px solid #ffc107;">
          <strong> Créditos pendientes:</strong> 
          ${pendientes.length} cliente(s) con ${Helpers.fmt(pendientes.reduce((sum, c) => sum + c.saldo, 0))}
          <br><small style="color:#856404;">Estos créditos se registrarán como cuentas por cobrar al cerrar.</small>
        </div>` : ''}

        <p style="font-weight:700;font-size:13px;margin-bottom:10px;color:var(--navy)"> ¿Cómo quieres cerrar la caja?</p>

        <div style="display:flex;gap:8px;margin-bottom:14px">
          <button type="button" id="tabModoDirecto" class="btn btn-sm btn-teal" style="flex:1" onclick="CajaModule.cambiarModoCierre('directo')"> Saldo total</button>
          <button type="button" id="tabModoBilletes" class="btn btn-sm btn-outline" style="flex:1" onclick="CajaModule.cambiarModoCierre('billetes')"> Contador de billetes</button>
        </div>

        <div id="panelSaldoDirecto" style="margin-bottom:16px;padding:12px;background:#e8f5e9;border-radius:8px;border-left:4px solid #2e7d32;">
          <label style="display:block;font-weight:600;font-size:14px;color:#1b5e20;margin-bottom:8px;"> Saldo en caja (total contado):</label>
          <input type="number" id="saldoContadoDirecto" min="0" step="0.01" value=""
                 style="width:100%;padding:10px 12px;border:1px solid #a5d6a7;border-radius:6px;font-size:16px;font-weight:700;background:#fff;"
                 placeholder="0.00"
                 oninput="CajaModule.actualizarEstadoCierre()">
        </div>

        <div id="panelContarBilletes" style="display:none;margin-bottom:16px">
          <p style="font-size:12.5px;color:var(--muted);margin-bottom:10px">Introduce la cantidad de cada denominación. El total se calcula automáticamente.</p>
          <div class="bill-count-grid">
            ${DENOMINACIONES.map(d => `
              <div class="bill-count-item"><label>${d.label}</label><input type="number" id="cierre_${d.id}" min="0" value="" oninput="CajaModule.actualizarEstadoCierre()"></div>
            `).join('')}
          </div>
        </div>

        <div style="margin-top:14px;padding:12px;background:#f8fafc;border-radius:8px;display:flex;justify-content:space-between;font-weight:600">
          <span>Total contado:</span>
          <span id="totalContadoPreview">RD$ 0.00</span>
        </div>
        <div style="margin-top:10px;padding:12px;background:#f8fafc;border-radius:8px;display:flex;justify-content:space-between;font-weight:600">
          <span>Efectivo esperado en caja (sistema):</span>
          <span>${Helpers.fmt(caja.totalVentas || 0)}</span>
        </div>
        <div style="font-size:11px;color:var(--muted);margin-top:-6px;margin-bottom:6px">Incluye el fondo con el que abriste, más ventas y abonos SOLO en efectivo, menos pagos de servicio/suplidores pagados en efectivo.</div>
        <div style="margin-top:10px;padding:12px;background:#f8fafc;border-radius:8px;display:flex;justify-content:space-between;font-weight:600;font-size:16px">
          <span>Diferencia:</span>
          <span id="diferenciaPreview">RD$ 0.00</span>
        </div>

        <div id="estadoCierreBadge" style="margin-top:12px;padding:12px 14px;border-radius:8px;font-weight:700;font-size:14px;text-align:center;background:#f1f5f9;color:var(--muted)">
          Ingresa el saldo contado para ver el estado de la caja
        </div>

        <div id="wrapMotivoFaltante" class="field" style="display:none;margin-top:14px">
          <label style="color:var(--danger)"> Motivo del faltante (obligatorio)</label>
          <input id="motivoFaltante" placeholder="Ej: Error al dar cambio, gasto no registrado, etc.">
        </div>

        ${!AuthService.isAdmin() ? `
        <div style="margin-top:14px;padding:12px;background:var(--warn-bg);border-radius:8px;font-size:13px;color:var(--warn)">
           Si hay faltante, se descontará de tu próximo pago de nómina. Si hay dinero de más, se te sumará a tu próximo pago.
        </div>` : ''}
        <div class="field" style="margin-top:14px"><label>Observaciones (opcional)</label><input id="obsCierre" placeholder="Observaciones del cierre"></div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="CajaModule.confirmarCierreCaja()">Confirmar Cierre</button>
      </div>`);

    CajaModule._modoCierre = 'directo';
    CajaModule.actualizarEstadoCierre();
  },

  _combinacionOptima(total) {
    const sorted = [...DENOMINACIONES].sort((a, b) => b.val - a.val);
    let restante = Math.round(total * 100) / 100;
    const conteo = {};
    sorted.forEach(d => {
      if (restante >= d.val) {
        const cantidad = Math.floor(restante / d.val);
        conteo[d.id] = cantidad;
        restante = Math.round((restante - cantidad * d.val) * 100) / 100;
      } else {
        conteo[d.id] = 0;
      }
    });
    return { conteo, restante };
  },

  cambiarModoCierre(modo) {
    CajaModule._modoCierre = modo;
    const panelDirecto = document.getElementById('panelSaldoDirecto');
    const panelBilletes = document.getElementById('panelContarBilletes');
    const tabDirecto = document.getElementById('tabModoDirecto');
    const tabBilletes = document.getElementById('tabModoBilletes');

    if (modo === 'billetes') {
      if (panelDirecto) panelDirecto.style.display = 'none';
      if (panelBilletes) panelBilletes.style.display = 'block';
      if (tabDirecto) { tabDirecto.className = 'btn btn-sm btn-outline'; }
      if (tabBilletes) { tabBilletes.className = 'btn btn-sm btn-teal'; }

      const saldoInput = document.getElementById('saldoContadoDirecto');
      const total = parseFloat(saldoInput?.value) || 0;
      if (total > 0) {
        const { conteo } = CajaModule._combinacionOptima(total);
        DENOMINACIONES.forEach(d => {
          const el = document.getElementById(`cierre_${d.id}`);
          if (el && !el.value) el.value = conteo[d.id] > 0 ? conteo[d.id] : '';
        });
      }
    } else {
      if (panelDirecto) panelDirecto.style.display = 'block';
      if (panelBilletes) panelBilletes.style.display = 'none';
      if (tabDirecto) { tabDirecto.className = 'btn btn-sm btn-teal'; }
      if (tabBilletes) { tabBilletes.className = 'btn btn-sm btn-outline'; }
    }
    CajaModule.actualizarEstadoCierre();
  },

  obtenerContadoActual() {
    if (CajaModule._modoCierre === 'billetes') {
      let total = 0;
      DENOMINACIONES.forEach(d => {
        const el = document.getElementById(`cierre_${d.id}`);
        if (el) total += (parseInt(el.value) || 0) * d.val;
      });
      return Math.round(total * 100) / 100;
    }
    const input = document.getElementById('saldoContadoDirecto');
    return Math.round(((parseFloat(input?.value) || 0)) * 100) / 100;
  },

  actualizarEstadoCierre() {
    const contado = CajaModule.obtenerContadoActual();

    const totalEl = document.getElementById('totalContadoPreview');
    if (totalEl) totalEl.textContent = Helpers.fmt(contado);

    const caja = CajaService.getEstado();
    const totalSistema = caja.totalVentas || 0;
    const diferencia = Math.round((contado - totalSistema) * 100) / 100;

    const diffEl = document.getElementById('diferenciaPreview');
    if (diffEl) diffEl.textContent = `${diferencia >= 0 ? '' : ''}${Helpers.fmt(diferencia)}`;

    const estado = CajaService.estadoCierre(diferencia);
    const badge = document.getElementById('estadoCierreBadge');
    const wrapMotivo = document.getElementById('wrapMotivoFaltante');

    if (contado <= 0) {
      if (badge) { badge.style.background = '#f1f5f9'; badge.style.color = 'var(--muted)'; badge.textContent = 'Ingresa el saldo contado para ver el estado de la caja'; }
      if (wrapMotivo) wrapMotivo.style.display = 'none';
      return estado;
    }

    if (estado === 'exacto') {
      if (badge) { badge.style.background = 'var(--ok-bg)'; badge.style.color = 'var(--ok)'; badge.textContent = ' Sin faltante — la caja cuadra perfectamente'; }
      if (wrapMotivo) wrapMotivo.style.display = 'none';
    } else if (estado === 'faltante') {
      if (badge) { badge.style.background = 'var(--danger-bg)'; badge.style.color = 'var(--danger)'; badge.textContent = ` Falta dinero: ${Helpers.fmt(Math.abs(diferencia))} — se descontará de tu sueldo`; }
      if (wrapMotivo) wrapMotivo.style.display = 'block';
    } else if (estado === 'sobrante') {
      if (badge) { badge.style.background = 'var(--teal-light)'; badge.style.color = 'var(--teal-dark)'; badge.textContent = ` Dinero de más: ${Helpers.fmt(diferencia)} — se sumará a tu sueldo`; }
      if (wrapMotivo) wrapMotivo.style.display = 'none';
    }
    return estado;
  },

  confirmarCierreCaja() {
    const modo = CajaModule._modoCierre || 'directo';
    const contado = CajaModule.obtenerContadoActual();

    if (contado <= 0) {
      return Toast.show('Ingresa el saldo contado en caja antes de cerrar.', 'err');
    }

    const detalle = {};
    if (modo === 'billetes') {
      DENOMINACIONES.forEach(d => {
        const el = document.getElementById(`cierre_${d.id}`);
        detalle[d.id] = parseInt(el?.value) || 0;
      });
    } else {
      const { conteo } = CajaModule._combinacionOptima(contado);
      Object.assign(detalle, conteo);
    }

    const obs = document.getElementById('obsCierre')?.value.trim() || '';
    const usuario = AuthService.session();

    const caja = CajaService.getEstado();
    const totalSistema = caja.totalVentas || 0;
    const fondoInicial = caja.fondoInicial || 0;
    const fechaApertura = caja.fechaApertura;

    const diferenciaPrevia = Math.round((contado - totalSistema) * 100) / 100;
    const estadoPrevio = CajaService.estadoCierre(diferenciaPrevia);
    const motivoFaltante = document.getElementById('motivoFaltante')?.value.trim() || '';

    if (estadoPrevio === 'faltante' && !motivoFaltante) {
      Toast.show('❌ Debes indicar el motivo del faltante antes de cerrar la caja.', 'err');
      document.getElementById('motivoFaltante')?.focus();
      return;
    }

    if (typeof VentasModule !== 'undefined' && VentasModule.limpiarEnEsperaProcesadas) {
      VentasModule.limpiarEnEsperaProcesadas();
    }

    const creditos = DB.get('creditos') || [];
    const pendientes = creditos.filter(c => c.estado === 'pendiente' && c.saldo > 0);

    if (pendientes.length > 0) {
      const contabilidad = DB.get('contabilidad') || [];
      pendientes.forEach(c => {
        contabilidad.push({
          id: DB.nextSeq('contab'),
          fecha: new Date().toISOString(),
          concepto: `Crédito pendiente - ${c.clienteNombre} (${c.facturaNumero})`,
          monto: c.saldo,
          tipo: 'cuenta_por_cobrar',
          clienteId: c.clienteId,
          facturaId: c.facturaId,
          estado: 'pendiente'
        });
      });
      DB.save('contabilidad', contabilidad);

      creditos.forEach(c => {
        if (c.estado === 'pendiente' && c.saldo > 0) {
          c.estado = 'registrado_contabilidad';
        }
      });
      DB.save('creditos', creditos);
    }

    const enEspera = DB.get('enEspera') || [];
    const validas = enEspera.filter(e => e.cart && e.cart.length > 0);
    if (validas.length > 0) {
      Toast.show(`❌ Hay ${validas.length} venta(s) en espera. No puedes cerrar caja.`, 'err');
      Modal.close();
      return;
    }

    const result = CajaService.cerrarCaja(contado, detalle, obs, usuario, motivoFaltante, modo);
    DB.saveAll();
    Modal.close();

    const mensajeEstado = result.estado === 'faltante'
      ? `Falta dinero: ${Helpers.fmt(Math.abs(result.diferencia))}`
      : result.estado === 'sobrante'
        ? `Dinero de más: ${Helpers.fmt(result.diferencia)}`
        : 'Sin faltante';
    Toast.show(` Caja cerrada. ${mensajeEstado}`, result.estado === 'faltante' ? 'warn' : 'ok');

    AuditoriasModule.registrar('Cierre de caja', {
      contado: contado,
      ventasSistema: totalSistema,
      diferencia: result.diferencia,
      estado: result.estado,
      motivoFaltante: motivoFaltante || undefined,
      fondoInicial: fondoInicial,
      observaciones: obs || 'Sin observaciones'
    }, 'caja');

    const session = AuthService.session();
    const misFacturasHoyT = DB.get('facturas').filter(f => f.usuario === session?.username && Helpers.isToday(f.fecha) && !f.anulada);
    const totalVendidoHoyT = misFacturasHoyT.reduce((a, f) => a + f.total, 0);

    const gastosHoy = (DB.get('gastos') || []).filter(g => g.usuario === session?.username && g.metodo === 'efectivo' && Helpers.isToday(g.fecha));
    const pagosSuplidoresHoy = (DB.get('pagosSuplidores') || []).filter(p => p.usuario === session?.username && p.metodo === 'efectivo' && Helpers.isToday(p.fecha));

    CajaModule.mostrarResumenCierre({
      totalVentas: totalSistema,
      saldoFinal: contado,
      diferencia: result.diferencia || 0,
      estado: result.estado,
      motivoFaltante,
      creditosPendientes: pendientes.length,
      totalCreditos: pendientes.reduce((sum, c) => sum + c.saldo, 0),
      fondoInicial,
      fechaApertura,
      ventasSistema: totalSistema,
      detalle,
      observaciones: obs,
      gastosHoy,
      totalGastosEfectivo: gastosHoy.reduce((a, g) => a + g.monto, 0),
      pagosSuplidoresHoy,
      totalPagosSuplidoresEfectivo: pagosSuplidoresHoy.reduce((a, p) => a + p.monto, 0)
    });

    // 📤 Enviar resumen a Telegram (async, no bloquea la UI)
    CajaModule.enviarTelegram({
      usuario: session?.name || usuario?.name || '—',
      fechaApertura,
      fondoInicial,
      totalVendidoHoy: totalVendidoHoyT,
      efectivoEsperado: totalSistema,
      totalGastosEfectivo: gastosHoy.reduce((a, g) => a + g.monto, 0),
      totalPagosSuplidoresEfectivo: pagosSuplidoresHoy.reduce((a, p) => a + p.monto, 0),
      saldoFinal: contado,
      diferencia: result.diferencia || 0,
      estado: result.estado,
      motivoFaltante,
      creditosPendientes: pendientes.length,
      totalCreditos: pendientes.reduce((sum, c) => sum + c.saldo, 0)
    }).catch(() => {});

    App.refresh();
    App.updateCajaStatus();
    if (typeof VentasModule !== 'undefined' && VentasModule._renderVentasView) {
      VentasModule._renderVentasView();
    }
  },

  mostrarResumenCierre(datos) {
    CajaModule._ultimoCierreDatos = datos;

    const estadoInfo = {
      exacto:   { texto: ' Sin faltante — la caja cuadró perfectamente', bg: 'var(--ok-bg)', color: 'var(--ok)' },
      faltante: { texto: ` Falta dinero: ${Helpers.fmt(Math.abs(datos.diferencia))} — se descontará de tu sueldo`, bg: 'var(--danger-bg)', color: 'var(--danger)' },
      sobrante: { texto: ` Dinero de más: ${Helpers.fmt(datos.diferencia)} — se sumará a tu sueldo`, bg: 'var(--teal-light)', color: 'var(--teal-dark)' }
    }[datos.estado] || { texto: Helpers.fmt(datos.diferencia), bg: '#f1f5f9', color: 'var(--muted)' };

    Modal.open(`
      <div class="modal-head"><h3> Resumen de Cierre</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div style="padding:14px 16px;border-radius:8px;font-weight:700;font-size:14.5px;text-align:center;margin-bottom:16px;background:${estadoInfo.bg};color:${estadoInfo.color}">
          ${estadoInfo.texto}
        </div>
        <div style="background:#f8fafc;padding:16px;border-radius:8px;">
          <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #eee;">
            <span>Abriste caja con:</span>
            <span style="font-weight:bold">${Helpers.fmt(datos.fondoInicial || 0)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #eee;">
            <span>Efectivo esperado en caja (incluye fondo inicial):</span>
            <span style="font-weight:bold">${Helpers.fmt(datos.totalVentas)}</span>
          </div>
          ${datos.totalGastosEfectivo > 0 ? `
          <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #eee;">
            <span> Pagos de servicio (efectivo):</span>
            <span style="font-weight:bold;color:var(--danger)">− ${Helpers.fmt(datos.totalGastosEfectivo)}</span>
          </div>` : ''}
          ${datos.totalPagosSuplidoresEfectivo > 0 ? `
          <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #eee;">
            <span> Pagos a suplidores (efectivo):</span>
            <span style="font-weight:bold;color:var(--danger)">− ${Helpers.fmt(datos.totalPagosSuplidoresEfectivo)}</span>
          </div>` : ''}
          <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #eee;">
            <span>Total Contado:</span>
            <span style="font-weight:bold">${Helpers.fmt(datos.saldoFinal)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:2px solid ${datos.diferencia >= 0 ? 'var(--teal)' : 'var(--danger)'};">
            <span style="font-weight:bold">Diferencia:</span>
            <span style="font-weight:bold;color:${datos.diferencia >= 0 ? 'var(--teal)' : 'var(--danger)'}">
              ${datos.diferencia > 0 ? '+' : ''}${Helpers.fmt(datos.diferencia)}
            </span>
          </div>
          ${datos.motivoFaltante ? `
          <div style="margin-top:10px;padding:10px;background:#fdecec;border-radius:6px;font-size:12.5px;color:#7a1f1f;">
            <b>Motivo del faltante:</b> ${Helpers.esc(datos.motivoFaltante)}
          </div>` : ''}
          ${datos.creditosPendientes > 0 ? `
          <div style="display:flex;justify-content:space-between;padding:6px 0;margin-top:8px;background:#fff3cd;padding:10px;border-radius:4px;">
            <span> Créditos pendientes:</span>
            <span style="font-weight:bold">${datos.creditosPendientes} (${Helpers.fmt(datos.totalCreditos)})</span>
          </div>
          <div style="font-size:12px;color:#856404;margin-top:4px;">
            Registrados como cuentas por cobrar en contabilidad
          </div>
          ` : ''}
        </div>
        <div style="margin-top:14px;font-size:12px;color:var(--muted);text-align:center">
          Cierre realizado por: ${AuthService.session()?.name || 'sistema'}
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-teal" onclick="Modal.close()">Aceptar</button>
        <button class="btn btn-outline" onclick="CajaModule.imprimirCierre()"> Imprimir</button>
      </div>`);
  },

  imprimirCierre() {
    Print.cierre(CajaModule._ultimoCierreDatos);
  },

  // =====================================================================
  // TELEGRAM — Enviar resumen de cierre por Telegram
  // Las credenciales ya NO están en el código: se configuran en
  // Configuración → Notificaciones por Telegram (se guardan en DB 'empresa').
  // =====================================================================
  // Envío genérico de un mensaje de texto (HTML) al chat configurado. No bloquea ni lanza errores.
  async enviarTelegramTexto(html, etiqueta = 'Pago registrado') {
    const empresa = DB.get('empresa') || {};
    const TOKEN   = (empresa.telegramToken || '').trim();
    const CHAT_ID = (empresa.telegramChatId || '').trim();
    if (!TOKEN || !CHAT_ID) {
      console.warn('[Telegram] No configurado (Configuración → Notificaciones por Telegram).');
      return false;
    }
    try {
      const res = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: CHAT_ID, text: html, parse_mode: 'HTML', disable_web_page_preview: true })
      });
      if (!res.ok) {
        console.warn('[Telegram] Error al enviar:', await res.json().catch(() => ({})));
        Toast.show(`${etiqueta}. No se pudo enviar a Telegram.`, 'warn');
        return false;
      }
      return true;
    } catch (e) {
      console.warn('[Telegram] Error de red:', e.message);
      Toast.show(`${etiqueta}. Sin conexión a Telegram.`, 'warn');
      return false;
    }
  },

  // Desglose completo del día para el cierre: TODO lo que entró y salió (efectivo, transferencia, tarjeta).
  _desgloseCierre(username) {
    const hoy = (x) => Helpers.isToday(x.fecha);
    const mios = (x) => x.usuario === username;
    const suma = (l) => l.reduce((a, x) => a + (Number(x.monto ?? x.total) || 0), 0);
    const porMetodo = (l, m) => l.filter(x => x.metodo === m);

    const facturas = (DB.get('facturas') || []).filter(f => mios(f) && hoy(f) && !f.anulada);
    const abonos   = (DB.get('abonos') || []).filter(a => mios(a) && hoy(a));
    const gastos   = (DB.get('gastos') || []).filter(g => mios(g) && hoy(g));
    const pagosSup = (DB.get('pagosSuplidores') || []).filter(p => mios(p) && hoy(p));

    const metodos = ['efectivo', 'transferencia', 'tarjeta'];
    const entradas = {}, salidas = {};
    metodos.forEach(m => {
      entradas[m] = suma(porMetodo(facturas, m)) + suma(porMetodo(abonos, m));
      salidas[m]  = suma(porMetodo(gastos, m)) + suma(porMetodo(pagosSup, m));
    });
    return {
      facturas, abonos, gastos, pagosSup, entradas, salidas,
      ventas: Object.fromEntries([...metodos, 'credito'].map(m => [m, suma(porMetodo(facturas, m))])),
      abonosPorMetodo: Object.fromEntries(metodos.map(m => [m, suma(porMetodo(abonos, m))])),
      totalEntradas: metodos.reduce((a, m) => a + entradas[m], 0),
      totalSalidas:  metodos.reduce((a, m) => a + salidas[m], 0)
    };
  },

  async enviarTelegram(datos) {
    const e   = Helpers.esc;
    const fmt = (n) => e(Helpers.fmt(Number(n) || 0));
    const d   = datos.desglose || this._desgloseCierre(AuthService.session()?.username);
    const lbl = { efectivo: '💵 Efectivo', transferencia: '🏦 Transferencia', tarjeta: '💳 Tarjeta' };
    const metodos = ['efectivo', 'transferencia', 'tarjeta'];

    const fechaApertura = datos.fechaApertura
      ? new Date(datos.fechaApertura).toLocaleString('es-DO', { dateStyle: 'short', timeStyle: 'short' })
      : '—';
    const estadoTexto = {
      exacto:   '✅ Sin faltante',
      faltante: `⚠️ Falta dinero: ${fmt(Math.abs(datos.diferencia))}`,
      sobrante: `⚠️ Dinero de más: ${fmt(datos.diferencia)}`
    }[datos.estado] || '—';

    let m = '';
    m += `🧾 <b>CIERRE DE CAJA</b>\n\n`;
    m += `👤 <b>Cajera:</b> ${e(datos.usuario || AuthService.session()?.name || '—')}\n`;
    m += `🕐 <b>Apertura:</b> ${e(fechaApertura)}\n`;
    m += `💰 <b>Fondo inicial:</b> ${fmt(datos.fondoInicial)}\n`;

    // ---------- ENTRADAS ----------
    m += `\n📥 <b>ENTRADAS DEL DÍA</b>\n`;
    m += `🛒 <b>Ventas del día:</b> ${fmt(datos.totalVendidoHoy)}\n`;
    metodos.forEach(k => { m += `   ${lbl[k]}: ${fmt(d.ventas[k])}\n`; });
    m += `   📒 Crédito (aún no entra dinero): ${fmt(d.ventas.credito)}\n`;
    if (d.abonos.length) {
      m += `🤝 <b>Abonos a crédito:</b> ${fmt(metodos.reduce((a, k) => a + d.abonosPorMetodo[k], 0))}\n`;
      metodos.filter(k => d.abonosPorMetodo[k] > 0).forEach(k => { m += `   ${lbl[k]}: ${fmt(d.abonosPorMetodo[k])}\n`; });
    }
    m += `➕ <b>Total que entró:</b> ${fmt(d.totalEntradas)}\n`;

    // ---------- SALIDAS ----------
    m += `\n📤 <b>SALIDAS DEL DÍA</b>\n`;
    if (d.pagosSup.length) {
      m += `🏭 <b>Pagos a suplidores:</b> ${fmt(d.pagosSup.reduce((a, p) => a + p.monto, 0))}\n`;
      d.pagosSup.forEach(p => { m += `   • ${e(p.proveedorNombre)} (Fact. ${e(p.facturaNumero || '—')}) — ${e(Helpers.cap(p.metodo))}: ${fmt(p.monto)}\n`; });
    } else {
      m += `🏭 <b>Pagos a suplidores:</b> ${fmt(0)}\n`;
    }
    if (d.gastos.length) {
      m += `🔌 <b>Pagos de servicio / gastos:</b> ${fmt(d.gastos.reduce((a, g) => a + g.monto, 0))}\n`;
      d.gastos.forEach(g => { m += `   • ${e(g.categoria || '')}: ${e(g.concepto)} — ${e(Helpers.cap(g.metodo))}: ${fmt(g.monto)}\n`; });
    } else {
      m += `🔌 <b>Pagos de servicio / gastos:</b> ${fmt(0)}\n`;
    }
    m += `➖ <b>Total que salió:</b> ${fmt(d.totalSalidas)}\n`;

    // ---------- BALANCE POR MÉTODO ----------
    m += `\n⚖️ <b>BALANCE POR MÉTODO</b> (entró − salió)\n`;
    metodos.forEach(k => { m += `${lbl[k]}: ${fmt(d.entradas[k])} − ${fmt(d.salidas[k])} = <b>${fmt(d.entradas[k] - d.salidas[k])}</b>\n`; });
    m += `📊 <b>Neto del día:</b> ${fmt(d.totalEntradas - d.totalSalidas)}\n`;

    // ---------- CUADRE DE CAJA ----------
    m += `\n🗃️ <b>CUADRE DE CAJA (efectivo)</b>\n`;
    m += `Efectivo esperado: ${fmt(datos.efectivoEsperado)}\n`;
    m += `Total contado: ${fmt(datos.saldoFinal)}\n`;
    m += `Diferencia: ${datos.diferencia > 0 ? '+' : ''}${fmt(datos.diferencia)}\n`;
    m += `${estadoTexto}\n`;
    if (datos.motivoFaltante) m += `\n📝 <b>Motivo del faltante:</b> ${e(datos.motivoFaltante)}\n`;
    if (datos.creditosPendientes > 0) {
      m += `\n📒 <b>Créditos pendientes:</b> ${datos.creditosPendientes} (${fmt(datos.totalCreditos)})\n`;
    }
    m += `\n🕒 ${e(new Date().toLocaleString('es-DO', { dateStyle: 'short', timeStyle: 'short' }))}`;

    // Telegram limita a 4096 caracteres: si se pasa, se parte en dos mensajes.
    const partes = [];
    let resto = m;
    while (resto.length > 3800) {
      let corte = resto.lastIndexOf('\n', 3800);
      if (corte < 1000) corte = 3800;
      partes.push(resto.slice(0, corte)); resto = resto.slice(corte);
    }
    partes.push(resto);
    for (const t of partes) await this.enviarTelegramTexto(t, 'Cierre registrado');
  }
};