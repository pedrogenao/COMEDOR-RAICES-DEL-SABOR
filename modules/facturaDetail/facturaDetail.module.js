/* =====================================================================
   MÓDULO: FACTURA DETAIL - Gestión detallada de facturas
   ===================================================================== */

console.log(' Cargando FacturaDetailModule...');

const FacturaDetailModule = {
  _modoEdicion: false,
  _facturaOriginal: null,

  // Repinta el contenido en pantalla (this.render() solo devuelve el HTML, no lo pinta)
  _refrescar(facturaId) {
    const html = this.render(facturaId);
    const content = document.getElementById('content');
    if (content) content.innerHTML = html;
    return html;
  },

  render(facturaId) {
    console.log(' Renderizando factura ID:', facturaId);
    
    if (!facturaId) {
      return `<div class="panel"><div class="panel-body" style="text-align:center;padding:40px;color:var(--muted)">No se especificó ninguna factura.</div></div>`;
    }

    const facturas = DB.get('facturas');
    const f = facturas.find(x => x.id === parseInt(facturaId));
    if (!f) {
      return `<div class="panel"><div class="panel-body" style="text-align:center;padding:40px;color:var(--muted)">Factura no encontrada. ID: ${facturaId}</div></div>`;
    }

    // ⭐ FIX: Si navegamos a una factura DIFERENTE a la que estaba en edición,
    // resetear el modo edición para que siempre muestre la factura correcta.
    if (this._modoEdicion && this._facturaOriginal?.id !== parseInt(facturaId)) {
      this._modoEdicion     = false;
      this._facturaOriginal = null;
    }

    if (!this._modoEdicion) {
      this._facturaOriginal = f;
    }

    const puede = this._puedeGestionar(f);
    const esAdmin = AuthService.isAdmin();
    // Cajeros y vendedores necesitan su caja abierta para poder editar.
    const cajaAbiertaParaEditar = esAdmin || CajaService.getEstado().abierta;
    // Si está en modo edición, mostrar el formulario
    if (this._modoEdicion) {
      return this._renderEdicion(f);
    }

    // Si no, mostrar el detalle normal
    return this._renderDetalle(f, puede, esAdmin, cajaAbiertaParaEditar);
  },

  _renderDetalle(f, puede, esAdmin, cajaAbiertaParaEditar = true) {
    return `
    <div style="margin-bottom:14px;display:flex;gap:10px;flex-wrap:wrap;align-items:center">
      <button class="btn btn-outline btn-sm" onclick="Router.go('historial')">← Volver al historial</button>
      <span style="font-size:13px;color:var(--muted)">Factura: <b>${f.numero}</b></span>
      <span class="badge ${f.anulada ? 'danger' : (f.estado === 'pagada' ? 'ok' : 'warn')}">${f.anulada ? 'ANULADA' : f.estado}</span>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3> Detalle de factura</h3>
          <div class="desc">${Helpers.fmtDateTime(f.fecha)}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${!f.anulada ? `
            ${AuthService.tiene('facturas.borrar') ? `<button class="btn btn-danger btn-sm" onclick="FacturaDetailModule._borrarFactura(${f.id})"> Borrar</button>` : ''}
            ${puede && AuthService.tiene('facturas.anular') ? `<button class="btn btn-warn btn-sm" onclick="FacturaDetailModule._anularFactura(${f.id})"> Anular</button>` : ''}
            ${puede && AuthService.tiene('facturas.editar') ? (cajaAbiertaParaEditar
                ? `<button class="btn btn-teal btn-sm" onclick="FacturaDetailModule._activarEdicion(${f.id})"> Editar</button>`
                : `<button class="btn btn-teal btn-sm" disabled title="Abre tu caja para poder editar facturas" style="opacity:.5;cursor:not-allowed"> Editar (caja cerrada)</button>`
              ) : ''}
          ` : ''}
          <button class="btn btn-outline btn-sm" onclick="VentasModule.printInvoice(${f.id})"> Reimprimir</button>
        </div>
      </div>
      <div class="panel-body">
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;margin-bottom:16px;background:var(--bg);padding:14px;border-radius:8px">
          <div><span style="font-size:12px;color:var(--muted)">Cliente</span><div style="font-weight:600">${Helpers.esc(f.clienteNombre)}</div></div>
          <div><span style="font-size:12px;color:var(--muted)">Método</span><div style="font-weight:600">${Helpers.cap(f.metodo)}</div></div>
          <div><span style="font-size:12px;color:var(--muted)">Total</span><div style="font-weight:700;font-size:20px;color:${f.anulada ? 'var(--danger)' : 'var(--navy)'}">${Helpers.fmt(f.total)}</div></div>
        </div>

        <table style="width:100%">
          <thead><tr><th>Producto</th><th style="text-align:center">Cant.</th><th style="text-align:right">Precio</th><th style="text-align:right">Subtotal</th></tr></thead>
          <tbody>
            ${f.items.map(it => `
              <tr>
                <td>${Helpers.esc(it.nombre)}</td>
                <td style="text-align:center">${it.cantidad}</td>
                <td style="text-align:right">${Helpers.fmt(it.precio)}</td>
                <td style="text-align:right">${Helpers.fmt(it.subtotal || it.precio * it.cantidad)}</td>
              </tr>
            `).join('')}
          </tbody>
          <tfoot>
            ${Number(f.delivery) > 0 ? `
            <tr><td colspan="3" style="text-align:right;border-top:2px solid var(--line)">Monto platos</td><td style="text-align:right;border-top:2px solid var(--line)">${Helpers.fmt(f.subtotal != null ? f.subtotal : f.total - f.delivery)}</td></tr>
            <tr><td colspan="3" style="text-align:right">Monto delivery</td><td style="text-align:right">${Helpers.fmt(f.delivery)}</td></tr>` : ''}
            <tr><td colspan="3" style="text-align:right;font-weight:600;border-top:2px solid var(--line)">TOTAL</td>
            <td style="text-align:right;font-weight:700;border-top:2px solid var(--line)">${Helpers.fmt(f.total)}</td></tr>
          </tfoot>
        </table>

        ${f.anulada ? `
        <div style="margin-top:14px;padding:12px;background:#fdecec;border-radius:8px;border-left:4px solid var(--danger)">
          <span style="color:var(--danger);font-weight:600"> Esta factura fue anulada</span>
        </div>` : ''}
      </div>
    </div>

    <div class="panel">
      <div class="panel-head"><h3> Historial de acciones</h3></div>
      <div class="panel-body">
        ${this._getHistorialFactura(f.id)}
      </div>
    </div>`;
  },

  _renderEdicion(f) {
    const productos = DB.get('productos');
    const clientes = DB.get('clientes');
    
    let itemsHtml = '';
    if (f.items && f.items.length > 0) {
      f.items.forEach((it, index) => {
        itemsHtml += `
          <div class="edit-item" style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--line)">
            <div style="flex:2">
              <select class="edit-producto" data-index="${index}" style="width:100%;padding:6px;border:1px solid var(--line);border-radius:4px;font-size:12px" onchange="FacturaDetailModule._calcularNuevoTotal()">
                ${productos.filter(p => p.activo !== false).map(p => `
                  <option value="${p.id}" ${p.id === it.productoId ? 'selected' : ''}>${Helpers.esc(p.nombre)} - ${Helpers.fmt(p.precio)}</option>
                `).join('')}
              </select>
            </div>
            <div style="flex:1">
              <input type="number" class="edit-cantidad" data-index="${index}" value="${it.cantidad}" min="1" style="width:60px;padding:4px;border:1px solid var(--line);border-radius:4px;text-align:center" onchange="FacturaDetailModule._calcularNuevoTotal()" oninput="FacturaDetailModule._calcularNuevoTotal()">
            </div>
            <div style="flex:1;text-align:right;font-weight:600" class="edit-subtotal" data-index="${index}">${Helpers.fmt(it.precio * it.cantidad)}</div>
            <button class="icon-btn" onclick="FacturaDetailModule._eliminarItemEdicion(${index})" style="color:var(--danger)">✕</button>
          </div>
        `;
      });
    }

    return `
    <div style="margin-bottom:14px;display:flex;gap:10px;flex-wrap:wrap;align-items:center">
      <button class="btn btn-outline btn-sm" onclick="FacturaDetailModule._cancelarEdicion()">← Cancelar edición</button>
      <span style="font-size:13px;color:var(--muted)">Editando: <b>${f.numero}</b></span>
      <span class="badge warn"> EDICIÓN ACTIVA</span>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3> Editando factura</h3>
          <div class="desc">${Helpers.fmtDateTime(f.fecha)}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-success btn-sm" onclick="FacturaDetailModule._guardarEdicion()"> Guardar cambios</button>
          <button class="btn btn-outline btn-sm" onclick="FacturaDetailModule._cancelarEdicion()"> Cancelar</button>
        </div>
      </div>
      <div class="panel-body">
        <div style="background:var(--warn-bg);padding:12px;border-radius:8px;border-left:4px solid var(--warn);margin-bottom:14px">
          <span style="color:var(--warn);font-weight:600"> Modo edición:</span>
          <ul style="margin:6px 0 0 16px;font-size:12px;color:var(--muted)">
            <li>Modifica cantidades, productos o cliente</li>
            <li>Al guardar, se creará una NUEVA factura</li>
            <li>La factura actual será anulada automáticamente</li>
            <li>La caja se ajustará automáticamente</li>
          </ul>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px">
          <div>
            <label style="font-size:12px;font-weight:600;color:var(--muted)">Cliente</label>
            <select id="editCliente" style="width:100%;padding:8px;border:1px solid var(--line);border-radius:6px" onchange="FacturaDetailModule._calcularNuevoTotal()">
              <option value="">CLIENTE AL CONTADO</option>
              ${clientes.map(c => `
                <option value="${c.id}" ${c.id === f.clienteId ? 'selected' : ''}>${Helpers.esc(c.nombre)}</option>
              `).join('')}
            </select>
          </div>
          <div>
            <label style="font-size:12px;font-weight:600;color:var(--muted)">Método de pago</label>
            <select id="editMetodo" style="width:100%;padding:8px;border:1px solid var(--line);border-radius:6px" onchange="FacturaDetailModule._calcularNuevoTotal()">
              ${['efectivo', 'tarjeta', 'transferencia', 'credito'].map(m => `
                <option value="${m}" ${m === f.metodo ? 'selected' : ''}>${Helpers.cap(m)}</option>
              `).join('')}
            </select>
          </div>
        </div>

        <div style="margin-bottom:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <span style="font-weight:600;font-size:14px">Productos</span>
            <button class="btn btn-teal btn-sm" onclick="FacturaDetailModule._agregarItemEdicion()">+ Agregar producto</button>
          </div>
          <div id="editItemsContainer">
            ${itemsHtml || '<div style="text-align:center;padding:20px;color:var(--muted)">No hay productos. Agrega uno.</div>'}
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;background:var(--bg);padding:14px;border-radius:8px;margin-top:12px">
          <div><span style="font-size:12px;color:var(--muted)">Total actual</span><div style="font-weight:600">${Helpers.fmt(f.total)}</div></div>
          <div><span style="font-size:12px;color:var(--muted)">Nuevo total</span><div style="font-weight:700;font-size:18px;color:var(--teal)" id="editNuevoTotal">${Helpers.fmt(f.total)}</div></div>
          <div><span style="font-size:12px;color:var(--muted)">Diferencia</span><div style="font-weight:700;font-size:18px;color:var(--warn)" id="editDiferencia">RD$ 0.00</div></div>
        </div>
      </div>
    </div>`;
  },

  // =====================================================================
  // ACTIVAR EDICIÓN CON VERIFICACIÓN DE PIN
  // =====================================================================
  _activarEdicion(id) {
    if (!AuthService.tiene('facturas.editar')) return Toast.show('No tienes permiso para editar facturas.', 'err');
    console.log(' Activando edición para factura ID:', id);
    
    const facturas = DB.get('facturas');
    const f = facturas.find(x => x.id === parseInt(id));
    if (!f) {
      Toast.show('Factura no encontrada.', 'err');
      return;
    }
    
    if (f.anulada) {
      Toast.show('No se puede editar una factura anulada.', 'warn');
      return;
    }
    
    if (!this._puedeGestionar(f)) {
      Toast.show('No tienes permiso para editar esta venta.', 'err');
      return;
    }

    // Cajeros y vendedores solo pueden editar facturas con su caja abierta.
    // El admin no tiene esta restricción.
    if (!AuthService.isAdmin()) {
      const caja = CajaService.getEstado();
      if (!caja.abierta) {
        Toast.show('No puedes editar facturas con la caja cerrada. Abre tu caja primero.', 'err');
        return;
      }
    }

    const ejecutarEdicion = () => {
      console.log(' Autorización concedida, activando edición...');
      this._modoEdicion = true;
      this._facturaOriginal = f;
      this._refrescar(f.id);
      setTimeout(() => this._calcularNuevoTotal(), 150);
    };

    if (AuthService.tiene('facturas.sinPin')) {
      ejecutarEdicion();
      return;
    }

    // Pedir PIN
    Modal.open(`
      <div class="modal-head">
        <h3> Verificación de PIN</h3>
        <button class="modal-close" onclick="Modal.close()">✕</button>
      </div>
      <div class="modal-body">
        <p style="font-size:13px;color:var(--muted);margin-bottom:14px">
          Para editar esta factura necesitas el <b>PIN de un solo uso</b> del administrador.
          Al verificarlo, ese PIN queda invalidado y no servirá para otra factura u operación.
        </p>
        <div class="field">
          <label>PIN de seguridad</label>
          <input type="password" id="pinInputEditar" placeholder="" maxlength="4" inputmode="numeric" style="font-size:24px;letter-spacing:8px;text-align:center">
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="FacturaDetailModule._verificarPinEdicion('${f.id}')">Verificar</button>
      </div>
    `, false);

    setTimeout(() => {
      const input = document.getElementById('pinInputEditar');
      if (input) input.focus();
    }, 200);
  },

  _verificarPinEdicion(id) {
    const pinInput = document.getElementById('pinInputEditar');
    if (!pinInput) return Toast.show('Error al verificar PIN.', 'err');

    const r = PinService.consume(pinInput.value, 'Editar factura #' + id);
    if (!r.ok) {
      Toast.show(r.msg || 'PIN incorrecto.', 'err');
      pinInput.value = '';
      pinInput.focus();
      return;
    }

    Modal.close();
    Toast.show('PIN correcto (un solo uso). Activando edición…', 'ok');

    const facturas = DB.get('facturas');
    const f = facturas.find(x => x.id === parseInt(id));
    if (f) {
      this._modoEdicion = true;
      this._facturaOriginal = f;
      this._refrescar(f.id);
      setTimeout(() => this._calcularNuevoTotal(), 150);
    } else {
      Toast.show('Factura no encontrada.', 'err');
    }
  },

  // =====================================================================
  // CANCELAR EDICIÓN
  // =====================================================================
  _cancelarEdicion() {
    console.log('❌ Cancelando edición');
    this._modoEdicion = false;
    const id = this._facturaOriginal?.id;
    this._facturaOriginal = null;
    if (id) {
      this._refrescar(id);
    } else {
      Router.go('historial');
    }
  },

  // =====================================================================
  // AGREGAR/ELIMINAR ITEM EN EDICIÓN
  // =====================================================================
  _agregarItemEdicion() {
    const container = document.getElementById('editItemsContainer');
    if (!container) return;
    
    const index = container.children.length;
    const productos = DB.get('productos');
    const productosActivos = productos.filter(p => p.activo !== false);
    const primerProducto = productosActivos[0];
    if (!primerProducto) return Toast.show('No hay productos disponibles.', 'warn');
    
    const div = document.createElement('div');
    div.className = 'edit-item';
    div.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--line)';
    div.innerHTML = `
      <div style="flex:2">
        <select class="edit-producto" data-index="${index}" style="width:100%;padding:6px;border:1px solid var(--line);border-radius:4px;font-size:12px" onchange="FacturaDetailModule._calcularNuevoTotal()">
          ${productosActivos.map(p => `
            <option value="${p.id}" ${p.id === primerProducto.id ? 'selected' : ''}>${Helpers.esc(p.nombre)} - ${Helpers.fmt(p.precio)}</option>
          `).join('')}
        </select>
      </div>
      <div style="flex:1">
        <input type="number" class="edit-cantidad" data-index="${index}" value="1" min="1" max="${primerProducto.cantidad || 99}" style="width:60px;padding:4px;border:1px solid var(--line);border-radius:4px;text-align:center" onchange="FacturaDetailModule._calcularNuevoTotal()" oninput="FacturaDetailModule._calcularNuevoTotal()">
      </div>
      <div style="flex:1;text-align:right;font-weight:600" class="edit-subtotal" data-index="${index}">${Helpers.fmt(primerProducto.precio)}</div>
      <button class="icon-btn" onclick="FacturaDetailModule._eliminarItemEdicion(${index})" style="color:var(--danger)">✕</button>
    `;
    container.appendChild(div);
    this._calcularNuevoTotal();
  },

  _eliminarItemEdicion(index) {
    const container = document.getElementById('editItemsContainer');
    if (!container) return;
    const items = container.querySelectorAll('.edit-item');
    if (items.length <= 1) {
      Toast.show('Debe haber al menos un producto.', 'warn');
      return;
    }
    const item = items[index];
    if (item) item.remove();
    container.querySelectorAll('.edit-item').forEach((el, i) => {
      el.querySelectorAll('.edit-producto, .edit-cantidad').forEach(input => {
        input.dataset.index = i;
      });
    });
    this._calcularNuevoTotal();
  },

  // =====================================================================
  // CALCULAR NUEVO TOTAL
  // =====================================================================
  _calcularNuevoTotal() {
    const container = document.getElementById('editItemsContainer');
    if (!container) return;
    
    const productos = DB.get('productos');
    let nuevoTotal = 0;
    const items = container.querySelectorAll('.edit-item');
    
    if (!items.length) {
      const totalEl = document.getElementById('editNuevoTotal');
      if (totalEl) totalEl.textContent = Helpers.fmt(0);
      return;
    }
    
    items.forEach(el => {
      const select = el.querySelector('.edit-producto');
      const cantidad = parseInt(el.querySelector('.edit-cantidad')?.value) || 0;
      const productoId = parseInt(select?.value);
      const producto = productos.find(p => p.id === productoId);
      const precio = producto?.precio || 0;
      const subtotal = precio * cantidad;
      nuevoTotal += subtotal;
      
      const subtotalEl = el.querySelector('.edit-subtotal');
      if (subtotalEl) subtotalEl.textContent = Helpers.fmt(subtotal);
    });
    
    nuevoTotal += Number(this._facturaOriginal?.delivery) || 0;   // el delivery de la factura se conserva
    const totalActual = this._facturaOriginal?.total || 0;
    const diferencia = nuevoTotal - totalActual;
    
    const totalEl = document.getElementById('editNuevoTotal');
    if (totalEl) totalEl.textContent = Helpers.fmt(nuevoTotal);
    
    const diffEl = document.getElementById('editDiferencia');
    if (diffEl) {
      diffEl.textContent = Helpers.fmt(diferencia);
      diffEl.style.color = diferencia >= 0 ? 'var(--ok)' : 'var(--danger)';
    }
  },

  // =====================================================================
  // GUARDAR EDICIÓN
  // =====================================================================
  _guardarEdicion() {
    const facturaOriginal = this._facturaOriginal;
    if (!facturaOriginal) return Toast.show('No hay factura para editar.', 'err');

    const clienteId = document.getElementById('editCliente')?.value || null;
    const metodo = document.getElementById('editMetodo')?.value || 'efectivo';
    const clientes = DB.get('clientes');
    const cliente = clienteId ? clientes.find(c => c.id == clienteId) : null;
    
    const container = document.getElementById('editItemsContainer');
    if (!container) return Toast.show('Error al obtener los productos.', 'err');
    
    const items = container.querySelectorAll('.edit-item');
    if (!items.length) return Toast.show('Agrega al menos un producto.', 'err');
    
    const productos = DB.get('productos');
    const nuevosItems = [];
    let total = 0;
    let error = false;
    
    items.forEach(el => {
      const select = el.querySelector('.edit-producto');
      const cantidad = parseInt(el.querySelector('.edit-cantidad')?.value) || 0;
      const productoId = parseInt(select?.value);
      const producto = productos.find(p => p.id === productoId);
      
      if (!producto) {
        Toast.show('Producto no encontrado.', 'err');
        error = true;
        return;
      }
      if (cantidad <= 0) {
        Toast.show('La cantidad debe ser mayor a 0.', 'err');
        error = true;
        return;
      }
      
      nuevosItems.push({
        productoId: producto.id,
        nombre: producto.nombre,
        cantidad: cantidad,
        precio: producto.precio,
        subtotal: producto.precio * cantidad
      });
      total += producto.precio * cantidad;
    });

    if (error) return;

    total += Number(facturaOriginal.delivery) || 0;               // el delivery de la factura se conserva
    const totalActual = facturaOriginal.total;
    const diferencia = total - totalActual;
    let mensajeConfirmacion = `¿Guardar los cambios?\n\nTotal actual: ${Helpers.fmt(totalActual)}\nNuevo total: ${Helpers.fmt(total)}\nDiferencia: ${Helpers.fmt(diferencia)}`;
    
    if (diferencia < 0) {
      mensajeConfirmacion += `\n\n Se debe devolver ${Helpers.fmt(Math.abs(diferencia))} al cliente.`;
    } else if (diferencia > 0) {
      mensajeConfirmacion += `\n\n El cliente debe pagar ${Helpers.fmt(diferencia)} adicional.`;
    }

    Modal.confirm(' Guardar cambios', mensajeConfirmacion, () => {
      this._procesarGuardadoEdicion(facturaOriginal, nuevosItems, cliente, metodo, total);
    });
  },

  _procesarGuardadoEdicion(facturaOriginal, nuevosItems, cliente, metodo, total) {
    const facturas = DB.get('facturas');
    const productos = DB.get('productos');
    const clientes = DB.get('clientes');
    const usuario = AuthService.session()?.username || 'sistema';

    // 1. ANULAR la factura original
    facturaOriginal.anulada = true;
    facturaOriginal.estado = 'anulada';

    // 3. AJUSTAR caja (la del vendedor original de la factura)
    //    Solo se resta si la factura original fue pagada en efectivo,
    //    ya que solo el efectivo se había sumado al abrir/crear la venta.
    if (facturaOriginal.metodo === 'efectivo') {
      const caja = CajaService.getEstado(facturaOriginal.usuario);
      caja.totalVentas = Math.max(0, (caja.totalVentas || 0) - facturaOriginal.total);
      CajaService.saveEstado(caja, facturaOriginal.usuario);
    }

    // 4. CREAR NUEVA FACTURA
    // ⭐ FIX: usar el valor de retorno directo de nextSeq como ID
    const facturaSeq = DB.nextSeq('factura');
    const numero = 'F-' + String(facturaSeq).padStart(4, '0');
    const nuevaFactura = {
      id: facturaSeq,
      numero: numero,
      fecha: new Date().toISOString(),
      clienteId: cliente?.id || null,
      clienteNombre: cliente?.nombre || 'Cliente general',
      items: nuevosItems,
      subtotal: total - (Number(facturaOriginal.delivery) || 0),
      delivery: Number(facturaOriginal.delivery) || 0,
      conDelivery: (Number(facturaOriginal.delivery) || 0) > 0,
      total: total,
      metodo: metodo,
      estado: metodo === 'credito' ? 'pendiente' : 'pagada',
      usuario: usuario,
      anulada: false,
      editadaDe: facturaOriginal.numero
    };


    // 6. GUARDAR nueva factura
    facturas.push(nuevaFactura);
    DB.save('facturas', facturas);

    // 7. REGISTRAR en contabilidad
    const contabilidad = DB.get('contabilidad');
    contabilidad.push({
      id: DB.nextSeq('contab'),
      fecha: new Date().toISOString(),
      concepto: `Nueva factura ${nuevaFactura.numero} (edición de ${facturaOriginal.numero})`,
      monto: total,
      tipo: 'ingreso'
    });
    contabilidad.push({
      id: DB.nextSeq('contab'),
      fecha: new Date().toISOString(),
      concepto: `Devolución por edición de factura ${facturaOriginal.numero}`,
      monto: facturaOriginal.total,
      tipo: 'egreso'
    });
    DB.save('contabilidad', contabilidad);

    // 8. AGREGAR a caja (solo si la nueva forma de pago es efectivo)
    if (metodo === 'efectivo') {
      CajaService.agregarVenta(total);
    }

    // 9. Si es crédito
    if (metodo === 'credito' && cliente) {
      const creditos = DB.get('creditos');
      creditos.push({
        id: DB.nextSeq('credito'),
        facturaId: nuevaFactura.id,
        facturaNumero: nuevaFactura.numero,
        clienteId: cliente.id,
        clienteNombre: cliente.nombre,
        monto: total,
        saldo: total,
        fecha: nuevaFactura.fecha,
        estado: 'pendiente'
      });
      DB.save('creditos', creditos);
      cliente.saldoCredito += total;
      DB.save('clientes', clientes);
    }

    // 10. AUDITORÍA
    AuditoriasModule.registrar('Factura editada y reemplazada', {
      facturaOriginal: facturaOriginal.numero,
      facturaNueva: nuevaFactura.numero,
      totalOriginal: facturaOriginal.total,
      totalNuevo: total,
      diferencia: total - facturaOriginal.total,
      usuario: usuario
    }, 'historial');

    // DB.saveAll() eliminado — el debounce de 3s agrupa las escrituras

    Toast.show(` Factura ${facturaOriginal.numero} reemplazada por ${nuevaFactura.numero}`, 'ok');
    
    this._modoEdicion = false;
    this._facturaOriginal = null;
    this._refrescar(nuevaFactura.id);
    App.refresh();
  },

  // =====================================================================
  // ANULAR FACTURA
  // =====================================================================
  _anularFactura(id) {
    if (!AuthService.tiene('facturas.anular')) return Toast.show('No tienes permiso para anular facturas.', 'err');
    const facturas = DB.get('facturas');
    const f = facturas.find(x => x.id === parseInt(id));
    if (!f) return Toast.show('Factura no encontrada.', 'err');
    if (!this._puedeGestionar(f)) {
      return Toast.show('No tienes permiso para anular esta venta.', 'err');
    }
    if (f.anulada) return Toast.show('Esta factura ya fue anulada.', 'warn');

    if (!AuthService.tiene('facturas.sinPin')) {
      Modal.verifyPin(() => this._confirmarAnular(f));
    } else {
      this._confirmarAnular(f);
    }
  },

  _confirmarAnular(f) {
    Modal.confirm(
      ' Anular factura',
      `¿Estás seguro de que deseas anular la factura <b>${f.numero}</b> por <b>${Helpers.fmt(f.total)}</b>?\n\nSe registrará la devolución.`,
      () => {
        const numeroFactura = f.numero;
        const totalFactura = f.total;
        const metodo = f.metodo;
        const usuario = AuthService.session()?.username || 'sistema';

        if (f.estado === 'pendiente' && f.metodo === 'credito') {
          f.anulada = true;
          f.estado = 'anulada';
          const creditos = DB.get('creditos');
          const c = creditos.find(x => x.facturaId === f.id);
          if (c && c.estado !== 'pagado') {
            c.estado = 'anulado';
            const clientes = DB.get('clientes');
            const cliente = clientes.find(x => x.id === c.clienteId);
            if (cliente) cliente.saldoCredito = Math.max(0, cliente.saldoCredito - c.saldo);
            DB.save('clientes', clientes);
          }
          DB.save('creditos', creditos);
        } else {
          f.anulada = true;
          f.estado = 'anulada';
          // Solo se resta de la caja si la venta anulada fue en efectivo,
          // ya que tarjeta/transferencia nunca sumaron a la caja física.
          if (f.metodo === 'efectivo') {
            const caja = CajaService.getEstado(f.usuario);
            caja.totalVentas = Math.max(0, (caja.totalVentas || 0) - f.total);
            CajaService.saveEstado(caja, f.usuario);
          }
        }

        const contabilidad = DB.get('contabilidad');
        contabilidad.push({
          id: DB.nextSeq('contab'),
          fecha: new Date().toISOString(),
          concepto: `Anulación de factura ${f.numero} — ${f.clienteNombre} (Devolución)`,
          monto: f.total,
          tipo: 'egreso'
        });
        DB.save('contabilidad', contabilidad);

        DB.save('facturas', facturas);
        // DB.saveAll() eliminado — el debounce de 3s agrupa las escrituras

        AuditoriasModule.registrar('Factura anulada', {
          factura: numeroFactura,
          total: totalFactura,
          metodo: metodo,
          usuario: usuario,
          devolucion: totalFactura
        }, 'historial');

        Toast.show(` Factura ${numeroFactura} anulada. Devolución: ${Helpers.fmt(totalFactura)}`, 'ok');
        this._refrescar(f.id);
        App.refresh();
      },
      true
    );
  },

  // =====================================================================
  // BORRAR FACTURA (SOLO ADMIN)
  // =====================================================================
  _borrarFactura(id) {
    if (!AuthService.tiene('facturas.borrar')) {
      return Toast.show('No tienes permiso para borrar ventas definitivamente.', 'err');
    }

    const facturas = DB.get('facturas');
    const f = facturas.find(x => x.id === parseInt(id));
    if (!f) return Toast.show('Factura no encontrada.', 'err');

    const numeroFactura = f.numero;
    const totalFactura = f.total;

    Modal.confirm(
      ' Borrar factura permanentemente',
      `¿Estás seguro de que deseas borrar la factura <b>${f.numero}</b> por <b>${Helpers.fmt(f.total)}</b>?\n\n Esta acción NO se puede deshacer.`,
      () => {
        if (!f.anulada) {
          if (f.metodo === 'credito') {
            const creditos = DB.get('creditos');
            const c = creditos.find(x => x.facturaId === f.id);
            if (c && c.estado !== 'pagado') {
              const clientes = DB.get('clientes');
              const cliente = clientes.find(x => x.id === c.clienteId);
              if (cliente) cliente.saldoCredito = Math.max(0, cliente.saldoCredito - c.saldo);
              DB.save('clientes', clientes);
            }
            DB.save('creditos', creditos.filter(x => x.facturaId !== f.id));
          } else if (f.metodo === 'efectivo') {
            const caja = CajaService.getEstado(f.usuario);
            caja.totalVentas = Math.max(0, (caja.totalVentas || 0) - f.total);
            CajaService.saveEstado(caja, f.usuario);
          }
        }

        DB.save('facturas', facturas.filter(x => x.id !== parseInt(id)));
        // DB.saveAll() eliminado — el debounce de 3s agrupa las escrituras

        AuditoriasModule.registrar('Factura eliminada permanentemente', {
          factura: numeroFactura,
          total: totalFactura,
          usuario: AuthService.session()?.username || 'sistema'
        }, 'historial');

        Toast.show(` Factura ${numeroFactura} eliminada permanentemente.`, 'warn');
        Router.go('historial');
        App.refresh();
      },
      true
    );
  },

  // =====================================================================
  // HISTORIAL DE LA FACTURA
  // =====================================================================
  // Mapea cada tipo de acción a un ícono/color para el timeline
  _estiloAccion(accion) {
    const a = (accion || '').toLowerCase();
    if (a.includes('eliminada')) return { icon: '', color: 'var(--danger)', bg: '#fdecec' };
    if (a.includes('anulada')) return { icon: '', color: 'var(--danger)', bg: '#fdecec' };
    if (a.includes('editada')) return { icon: '', color: 'var(--warn)', bg: 'var(--warn-bg, #fff6e6)' };
    if (a.includes('transferencia')) return { icon: '', color: 'var(--navy)', bg: '#eef1f8' };
    if (a.includes('creada') || a.includes('registrada')) return { icon: '🧾', color: 'var(--teal)', bg: '#e6f7f5' };
    return { icon: '', color: 'var(--navy)', bg: '#eef1f8' };
  }

  // Etiquetas amigables para cada campo técnico del detalle de auditoría
  ,_etiquetaCampo(key) {
    const labels = {
      factura: 'Factura', facturaNumero: 'Factura', facturaOriginal: 'Factura original', facturaNueva: 'Factura nueva',
      total: 'Total', totalOriginal: 'Total original', totalNuevo: 'Total nuevo', diferencia: 'Diferencia',
      metodo: 'Método de pago', cliente: 'Cliente', items: 'Productos', usuario: 'Usuario', devolucion: 'Devolución'
    };
    return labels[key] || Helpers.cap(key.replace(/([A-Z])/g, ' $1'));
  }

  // Da formato según el tipo de dato (montos en RD$, lo demás como texto)
  ,_formatoValor(key, value) {
    const montosKeys = ['total', 'totalOriginal', 'totalNuevo', 'diferencia', 'devolucion'];
    if (montosKeys.includes(key) && typeof value === 'number') {
      const signo = key === 'diferencia' && value > 0 ? '+' : '';
      return `${signo}${Helpers.fmt(value)}`;
    }
    if (key === 'metodo' && typeof value === 'string') return Helpers.cap(value);
    if (key === 'items' && typeof value === 'number') return `${value} producto${value === 1 ? '' : 's'}`;
    return Helpers.esc(String(value));
  }

  ,_getHistorialFactura(facturaId) {
    const auditorias = DB.get('auditorias') || [];
    const factura = DB.get('facturas').find(x => x.id === parseInt(facturaId));
    if (!factura) return `<div style="text-align:center;padding:30px;color:var(--muted)">No hay historial disponible.</div>`;

    const items = auditorias.filter(a => {
      const detalle = a.detalle || {};
      return detalle.factura === factura.numero ||
             detalle.facturaNumero === factura.numero ||
             detalle.facturaOriginal === factura.numero ||
             detalle.facturaNueva === factura.numero;
    }).sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

    if (!items.length) {
      return `<div style="text-align:center;padding:30px;color:var(--muted)">No hay acciones registradas para esta factura.</div>`;
    }

    const camposOcultos = ['factura', 'facturaNumero', 'facturaOriginal', 'facturaNueva', 'usuario'];

    return `
    <div style="display:flex;flex-direction:column;gap:0">
      ${items.map((item, idx) => {
        const estilo = this._estiloAccion(item.accion);
        const detalle = item.detalle || {};
        const campos = Object.keys(detalle).filter(k => !camposOcultos.includes(k) && detalle[k] !== undefined && detalle[k] !== null && detalle[k] !== '');
        const esUltimo = idx === items.length - 1;

        return `
        <div style="display:flex;gap:14px;position:relative">
          <div style="display:flex;flex-direction:column;align-items:center;flex-shrink:0">
            <div style="width:38px;height:38px;border-radius:50%;background:${estilo.bg};display:flex;align-items:center;justify-content:center;font-size:17px;border:2px solid ${estilo.color}33">${estilo.icon}</div>
            ${!esUltimo ? `<div style="width:2px;flex:1;background:var(--line);margin:4px 0"></div>` : ''}
          </div>
          <div style="flex:1;padding-bottom:${esUltimo ? '0' : '20px'}">
            <div style="background:var(--bg);border-radius:10px;padding:14px 16px;border-left:3px solid ${estilo.color}">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;margin-bottom:${campos.length ? '10px' : '0'}">
                <div>
                  <div style="font-weight:700;font-size:14px;color:${estilo.color}">${Helpers.esc(item.accion)}</div>
                  <div style="font-size:12px;color:var(--muted);margin-top:2px">
                    <b>${Helpers.esc(item.nombre || item.usuario || 'Sistema')}</b>
                    ${item.rol ? ` · ${Helpers.esc(ROLE_LABELS[item.rol] || item.rol)}` : ''}
                  </div>
                </div>
                <div style="font-size:12px;color:var(--muted);white-space:nowrap">${Helpers.fmtDateTime(item.fecha)}</div>
              </div>
              ${campos.length ? `
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px 16px;font-size:12px;border-top:1px solid var(--line);padding-top:10px">
                ${campos.map(k => `
                  <div>
                    <div style="color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.3px">${Helpers.esc(this._etiquetaCampo(k))}</div>
                    <div style="font-weight:600;color:var(--navy);margin-top:2px">${this._formatoValor(k, detalle[k])}</div>
                  </div>
                `).join('')}
              </div>` : ''}
            </div>
          </div>
        </div>`;
      }).join('')}
    </div>`;
  },

  _puedeGestionar(f) {
    if (AuthService.tiene('facturas.anteriores')) return true;
    return Helpers.isToday(f.fecha);
  }
};

window.FacturaDetailModule = FacturaDetailModule;
console.log(' FacturaDetailModule cargado correctamente');