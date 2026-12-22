/* =====================================================================
   MÓDULO: VENTAS - Controlador del punto de venta
   VERSIÓN MEJORADA - Con filtro por categorías dinámicas (desde DB)
   ===================================================================== */

const VentasModule = {
  cart: [],
  payMethod: 'efectivo',
  cartClienteId: null,
  delivery: false,          // ¿el pedido actual es con delivery?

  // ── DELIVERY: el precio por pedido lo fija el administrador en Configuración ──
  _precioDelivery() { return Math.max(0, Number((DB.get('empresa') || {}).deliveryPrecio) || 0); },
  _subtotalCart(cart) { return (cart || this.cart).reduce((a, c) => a + c.precio * c.cantidad, 0); },
  _montoDelivery() { return (this.delivery && this.cart.length) ? this._precioDelivery() : 0; },
  _totalVenta() { return this._subtotalCart() + this._montoDelivery(); },
  _totalEspera(e) { return this._subtotalCart(e.cart) + (Number(e.deliveryMonto) || 0); },

  setDelivery(v) {
    if (v && this._precioDelivery() <= 0) {
      const chk = document.getElementById('posDelivery');
      if (chk) chk.checked = false;
      this.delivery = false;
      return Toast.show('Aún no hay precio de delivery. El administrador lo configura en Configuración.', 'warn');
    }
    this.delivery = !!v;
    this.renderTotals();
    this.calcularVuelto();
  },

  pagoCon: 0,
  categoriaSeleccionada: null,

  init() {
    this.cart = [];
    this.payMethod = 'efectivo';
    this.cartClienteId = null;
    this.pagoCon = 0;
    this.categoriaSeleccionada = null;
    this.renderCategorias();
    this.renderProdList();
    this.renderCart();
    document.querySelectorAll('.pay-btn').forEach(b => b.classList.toggle('sel', b.dataset.m === 'efectivo'));
    // Dejar en blanco "Pago con" y "Vuelto" para la próxima venta
    const pagoInput = document.getElementById('pagoCon');
    if (pagoInput) pagoInput.value = '';
    const vueltoInput = document.getElementById('vueltoDisplay');
    if (vueltoInput) vueltoInput.value = '';
    const pagoBox = document.querySelector('.payment-input');
    if (pagoBox) pagoBox.style.display = 'grid';
  },
  
  renderCategorias() {
    const container = document.getElementById('categoriaContainer');
    if (!container) return;

    const categorias = DB.get('categorias');
    const productos = DB.get('productos');

    container.innerHTML = categorias.map(cat => {
      const count = productos.filter(p =>
        p.categoria === cat.nombre && p.activo !== false
      ).length;

      const isActive = this.categoriaSeleccionada === cat.id;

      return `
        <button class="cat-btn ${isActive ? 'active' : ''}"
                data-catid="${cat.id}"
                onclick="VentasModule.filtrarPorCategoria(${cat.id})"
                style="${isActive
                  ? `background:${cat.color};color:#fff;border-color:${cat.color}`
                  : `border-color:${cat.color};color:${cat.color}`}">
          ${Helpers.esc(cat.nombre)}
          ${count > 0 ? `<span class="cat-count">${count}</span>` : ''}
        </button>
      `;
    }).join('');
  },

  filtrarPorCategoria(id) {
    this.categoriaSeleccionada = (this.categoriaSeleccionada === id) ? null : id;
    this.renderCategorias();
    this.renderProdList();
    this._avisarPantalla();
  },

  // El monitor del cliente refleja lo que pasa aquí (categoría, pedido, total, devuelta)
  _avisarPantalla() {
    if (typeof PantallaModule !== 'undefined') PantallaModule.sync();
  },

  renderProdList() {
    const el = document.getElementById('posProdList');
    if (!el) return;

    // Por defecto NO se muestran productos: hay que elegir una categoría (o buscar)
    const q = (document.getElementById('posSearch')?.value || '').toLowerCase().trim();
    const info = document.getElementById('posDispInfo');
    if (!this.categoriaSeleccionada && !q) {
      if (info) info.textContent = '';
      el.innerHTML = `<div class="cart-empty" style="grid-column:1/-1;padding:40px 20px">
        <div style="font-size:14px;color:var(--muted)">Selecciona una categoría para ver los productos</div>
      </div>`;
      return;
    }

    // Solo productos ACTIVOS
    let list = DB.get('productos').filter(p => p.activo !== false);
    if (q) list = list.filter(p => p.nombre.toLowerCase().includes(q));

    let catActiva = null;
    if (this.categoriaSeleccionada) {
      catActiva = DB.get('categorias').find(c => c.id === this.categoriaSeleccionada);
      if (catActiva) list = list.filter(p => p.categoria === catActiva.nombre);
    }
    list.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
    if (info) info.textContent = ` · ${list.length} producto(s)`;

    if (!list.length) {
      const mensaje = catActiva ? `No hay productos activos en "${catActiva.nombre}"` : 'No hay productos que coincidan.';
      el.innerHTML = `<div class="cart-empty" style="grid-column:1/-1">${Helpers.esc(mensaje)}</div>`;
      return;
    }

    el.innerHTML = list.map(p => {
      const enCarrito = this.cart.find(c => c.productoId === p.id);
      return `
      <button class="prod-card" onclick="VentasModule.addToCart(${p.id})">
        <div class="pname">${Helpers.esc(p.nombre)}</div>
        <div class="pprice">${Helpers.fmt(p.precio)}</div>
        ${p.categoria ? `<div class="pcat">${Helpers.esc(p.categoria)}</div>` : ''}
        ${enCarrito ? `<span class="pin-qty">${enCarrito.cantidad}</span>` : ''}
      </button>`;
    }).join('');
  },

  // =====================================================================
  // REFRESCAR VISTA DESDE PRODUCTOS
  // =====================================================================
  refrescarVista() {
    this.renderCategorias();
    this.renderProdList();
    this.renderCart();
  },

  addToCart(id) {
    if (!App.requiereCajaAbierta()) return;
    const productos = DB.get('productos');
    const p = productos.find(x => x.id === id);
    if (!p || p.activo === false) return;
    const item = this.cart.find(c => c.productoId === id);
    if (item) {
      item.cantidad++;
    } else {
      this.cart.push({ productoId: id, nombre: p.nombre, precio: p.precio, cantidad: 1 });
    }
    this.renderCart();
  },

  renderCart() {
    const list = document.getElementById('cartList');
    if (!list) return;
    if (!this.cart.length) {
      list.innerHTML = `<div class="cart-empty"> El carrito está vacío</div>`;
    } else {
      const productos = DB.get('productos');
      list.innerHTML = this.cart.map((c, i) => {
        return `<div class="cart-item">
          <div class="ci-name">${Helpers.esc(c.nombre)}<small>${Helpers.fmt(c.precio)} c/u</small></div>
          <input type="number" min="1" value="${c.cantidad}" onchange="VentasModule.updateQty(${i}, this.value)">
          <div class="ci-sub">${Helpers.fmt(c.precio * c.cantidad)}</div>
          <button class="icon-btn" onclick="VentasModule.removeFromCart(${i})">✕</button>
        </div>`;
      }).join('');
    }
    this.renderTotals();
    if (document.getElementById('posProdList')) this.renderProdList();
    this._avisarPantalla();
  },

  updateQty(i, val) {
    const productos = DB.get('productos');
    let v = parseInt(val) || 1;
    if (v < 1) v = 1;
    this.cart[i].cantidad = v;
    this.renderCart();
  },

  removeFromCart(i) {
    this.cart.splice(i, 1);
    this.renderCart();
  },

  cancelarVenta() {
    this.cart = [];
    this.delivery = false;
    const chk = document.getElementById('posDelivery'); if (chk) chk.checked = false;
    this.renderCart();
  },

  renderTotals() {
    const subtotal = this._subtotalCart();
    const envio = this._montoDelivery();
    document.getElementById('totalsBox').innerHTML = `
      <div class="totals-row"><span>Artículos</span><span>${this.cart.reduce((a, c) => a + c.cantidad, 0)}</span></div>
      <div class="totals-row"><span>Monto platos</span><span>${Helpers.fmt(subtotal)}</span></div>
      ${envio > 0 ? `<div class="totals-row"><span>Monto delivery</span><span>${Helpers.fmt(envio)}</span></div>` : ''}
      <div class="totals-row grand"><span>Total a pagar</span><span>${Helpers.fmt(subtotal + envio)}</span></div>`;
  },

  setPay(m) {
    this.payMethod = m;
    document.querySelectorAll('.pay-btn').forEach(b => b.classList.toggle('sel', b.dataset.m === m));
    const pagoInput = document.querySelector('.payment-input');
    if (pagoInput) pagoInput.style.display = m === 'efectivo' ? 'grid' : 'none';
    if (m === 'efectivo') this.calcularVuelto();
    this._avisarPantalla();
  },

  calcularVuelto() {
    const total = this._totalVenta();
    const pago = parseFloat(document.getElementById('pagoCon')?.value) || 0;
    const vuelto = pago - total;
    const el = document.getElementById('vueltoDisplay');
    if (el) el.value = vuelto > 0 ? Helpers.fmt(vuelto) : (pago > 0 ? 'Faltan ' + Helpers.fmt(Math.abs(vuelto)) : '');
    this._avisarPantalla();
  },

  finalizarVenta() {
    if (!App.requiereCajaAbierta()) return;
    if (!this.cart.length) return Toast.show('Agrega al menos un producto.', 'err');

    const clientes = DB.get('clientes');
    const cliente = this.cartClienteId ? clientes.find(c => c.id == this.cartClienteId) : null;

    if (this.payMethod === 'credito') {
      if (!cliente) return Toast.show('Selecciona un cliente para venta a crédito.', 'err');
      const total = this._totalVenta();
      if (cliente.saldoCredito + total > cliente.limiteCredito) {
        return Toast.show(`El cliente excede su límite de crédito. Límite: ${Helpers.fmt(cliente.limiteCredito)}, Saldo actual: ${Helpers.fmt(cliente.saldoCredito)}`, 'err');
      }
    }

    if (this.payMethod === 'efectivo') {
      const total = this._totalVenta();
      const pago = parseFloat(document.getElementById('pagoCon')?.value) || 0;
      if (pago < total) return Toast.show('El pago es insuficiente.', 'err');
    }

    if (this.payMethod === 'transferencia') {
      return this._abrirModalTransferencia();
    }

    if (this.payMethod === 'tarjeta') {
      return this._abrirModalTarjeta();
    }

    this._procesarVentaFinal({
      cart: this.cart,
      clienteId: this.cartClienteId,
      payMethod: this.payMethod
    });
  },

  _abrirModalTransferencia() {
    if (!App.requiereCajaAbierta()) return;
    const cuentas = (DB.get('cuentas') || []).filter(c => c.activa !== false);
    const total = this._totalVenta();

    if (!cuentas.length) {
      return Toast.show('No hay cuentas activas. Configura al menos una en "Cuentas para Transferencias".', 'err');
    }

    const iconoBanco = (banco) => {
      const b = (banco || '').toLowerCase();
      if (b.includes('reservas')) return '🏦';
      if (b.includes('popular')) return '🏛️';
      if (b.includes('bhd') || b.includes('león') || b.includes('leon')) return '💼';
      if (b.includes('scotiabank') || b.includes('scotia')) return '🇨🇦';
      if (b.includes('promerica')) return '💳';
      if (b.includes('asociación') || b.includes('asociacion') || b.includes('popular apap')) return '🏠';
      return '🏧';
    };

    Modal.open(`
      <div class="modal-head">
        <h3>Pago por transferencia</h3>
        <button class="modal-close" onclick="Modal.close()">✕</button>
      </div>
      <div class="modal-body" style="padding-top:8px">
        <div style="text-align:center;margin-bottom:18px;padding:14px 12px;background:linear-gradient(135deg,#0f2744 0%,#1a3a5c 100%);border-radius:12px;color:#fff">
          <div style="font-size:11px;opacity:.85;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Monto a transferir</div>
          <div style="font-weight:800;font-size:28px;letter-spacing:-0.5px">${Helpers.fmt(total)}</div>
        </div>

        <div style="font-size:13px;font-weight:600;color:var(--navy);margin-bottom:10px">
          Selecciona la cuenta de destino
        </div>
        <div id="listaCuentasTransferencia" style="display:flex;flex-direction:column;gap:10px">
          ${cuentas.map((c, i) => `
            <label class="cta-card" style="
              display:flex;gap:12px;align-items:center;
              border:2px solid ${i === 0 ? 'var(--teal, #0d9488)' : 'var(--line)'};
              border-radius:12px;padding:14px 14px;cursor:pointer;
              background:${i === 0 ? 'rgba(13,148,136,0.06)' : '#fff'};
              transition:border-color .15s, background .15s, box-shadow .15s;
              box-shadow:${i === 0 ? '0 2px 8px rgba(13,148,136,0.15)' : 'none'};
            " data-cta-id="${c.id}" onclick="VentasModule._seleccionarCuentaCard(this, '${c.id}')">
              <input type="radio" name="cuentaTransferencia" value="${c.id}" ${i === 0 ? 'checked' : ''} style="position:absolute;opacity:0;pointer-events:none">
              <div style="
                width:44px;height:44px;border-radius:10px;flex-shrink:0;
                background:linear-gradient(145deg,#e8f0fe,#f0f4f8);
                display:flex;align-items:center;justify-content:center;font-size:22px;
              ">${iconoBanco(c.banco)}</div>
              <div style="flex:1;min-width:0">
                <div style="font-weight:700;font-size:14px;color:var(--navy);margin-bottom:2px">
                  ${Helpers.esc(c.banco)}
                  ${c.tipo ? `<span style="font-weight:500;font-size:12px;color:var(--muted);margin-left:6px">${Helpers.esc(c.tipo)}</span>` : ''}
                </div>
                <div style="font-size:13px;color:var(--navy2);font-family:ui-monospace,monospace;letter-spacing:0.3px">
                  ${Helpers.esc(c.numero)}
                  <button type="button" title="Copiar número" onclick="event.preventDefault();event.stopPropagation();VentasModule._copiarCuenta('${Helpers.esc(c.numero)}')"
                    style="border:none;background:transparent;cursor:pointer;padding:0 4px;font-size:12px;opacity:.7">📋</button>
                </div>
                ${c.titular ? `<div style="font-size:12px;color:var(--muted);margin-top:2px">Titular: ${Helpers.esc(c.titular)}</div>` : ''}
              </div>
              <div class="cta-check" style="
                width:22px;height:22px;border-radius:50%;flex-shrink:0;
                border:2px solid ${i === 0 ? 'var(--teal, #0d9488)' : 'var(--line)'};
                background:${i === 0 ? 'var(--teal, #0d9488)' : 'transparent'};
                display:flex;align-items:center;justify-content:center;
                color:#fff;font-size:12px;font-weight:700;
              ">${i === 0 ? '✓' : ''}</div>
            </label>`).join('')}
        </div>

        <div style="margin-top:14px;padding:10px 12px;background:#fff8e6;border-radius:8px;border-left:3px solid #f0b429;font-size:12px;color:#6b5a1e;line-height:1.45">
          Al confirmar, la venta quedará <b>en espera</b>. Cuando el administrador confirme con PIN que la transferencia llegó a esa cuenta, se generará la factura.
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="VentasModule._confirmarCuentaTransferencia()">Confirmar y poner en espera</button>
      </div>`);
  },

  _seleccionarCuentaCard(el, id) {
    const radio = el.querySelector('input[type="radio"]');
    if (radio) radio.checked = true;
    document.querySelectorAll('#listaCuentasTransferencia .cta-card').forEach(card => {
      const checked = card.querySelector('input[type="radio"]')?.checked;
      card.style.borderColor = checked ? 'var(--teal, #0d9488)' : 'var(--line)';
      card.style.background = checked ? 'rgba(13,148,136,0.06)' : '#fff';
      card.style.boxShadow = checked ? '0 2px 8px rgba(13,148,136,0.15)' : 'none';
      const check = card.querySelector('.cta-check');
      if (check) {
        check.style.borderColor = checked ? 'var(--teal, #0d9488)' : 'var(--line)';
        check.style.background = checked ? 'var(--teal, #0d9488)' : 'transparent';
        check.textContent = checked ? '✓' : '';
      }
    });
  },

  _copiarCuenta(numero) {
    const txt = String(numero || '');
    if (!txt) return;
    const done = () => Toast.show('Número de cuenta copiado', 'ok');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done).catch(() => {
        // fallback
        const ta = document.createElement('textarea');
        ta.value = txt; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); done(); } catch (e) {}
        document.body.removeChild(ta);
      });
    } else {
      const ta = document.createElement('textarea');
      ta.value = txt; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) {}
      document.body.removeChild(ta);
    }
  },

  _confirmarCuentaTransferencia() {
    if (!App.requiereCajaAbierta()) return;
    const selected = document.querySelector('input[name="cuentaTransferencia"]:checked');
    if (!selected) return Toast.show('Selecciona la cuenta a la que se realizará el pago.', 'err');

    const cuentaId = selected.value;
    const cuentas = DB.get('cuentas') || [];
    const cuenta = cuentas.find(c => String(c.id) === String(cuentaId));
    if (!cuenta) return Toast.show('Cuenta no encontrada.', 'err');

    const datosCuenta = {
      cuentaId: cuenta.id,
      banco: cuenta.banco,
      tipo: cuenta.tipo || '',
      numero: cuenta.numero,
      titular: cuenta.titular || ''
    };

    Modal.close();
    this._ponerEnEsperaTransferencia(datosCuenta);
  },

  _ponerEnEsperaTransferencia(datosCuenta) {
    if (!App.requiereCajaAbierta()) return;
    if (!datosCuenta || !datosCuenta.cuentaId) {
      return Toast.show('Debes seleccionar la cuenta de destino.', 'err');
    }

    const session = AuthService.session();
    const enEspera = DB.get('enEspera') || [];
    const notaCuenta = `Transferencia a ${datosCuenta.banco} · ${datosCuenta.numero}${datosCuenta.titular ? ' (' + datosCuenta.titular + ')' : ''}`;
    enEspera.push({
      id: DB.nextSeq('espera'),
      fecha: new Date().toISOString(),
      usuario: session ? session.username : 'sistema',
      nota: 'Esperando confirmación de transferencia — ' + notaCuenta,
      cart: this.cart.map(c => ({ ...c })),
      cartClienteId: this.cartClienteId,
      deliveryMonto: this._montoDelivery(),
      payMethod: 'transferencia',
      pagoCon: 0,
      esperaTransferencia: true,
      datosPago: datosCuenta
    });
    DB.save('enEspera', enEspera);
    Toast.show('Venta en espera. Confírmala cuando llegue la transferencia a ' + datosCuenta.banco + '.', 'warn');
    this.cart = [];
    this.delivery = false;
    this.cartClienteId = null;
    this.pagoCon = 0;
    this.payMethod = 'efectivo';
    this.init();
    App.updateCajaStatus();
  },

  confirmarTransferenciaPin(id) {
    if (!App.requiereCajaAbierta()) return;
    Modal.verifyPin(() => this._confirmarTransferenciaRecibida(id));
  },

  _confirmarTransferenciaRecibida(id) {
    if (!App.requiereCajaAbierta()) return;
    const enEsperaAll = DB.get('enEspera') || [];
    const e = enEsperaAll.find(x => x.id === id);
    if (!e) return Toast.show('Venta en espera no encontrada.', 'err');

    const enEspera = enEsperaAll.filter(x => x.id !== id);
    DB.save('enEspera', enEspera);

    const factura = this._procesarVentaFinal({
      cart: e.cart,
      clienteId: e.cartClienteId,
      payMethod: 'transferencia',
      datosPago: e.datosPago || null,
      delivery: Number(e.deliveryMonto) || 0,
      resetCarrito: false
    });

    if (!factura) return;

    const bancoInfo = e.datosPago ? `${e.datosPago.banco} (${e.datosPago.numero})` : 'cuenta no indicada';
    Toast.show(`Transferencia confirmada en ${bancoInfo}. Factura ${factura.numero} generada.`);
    AuditoriasModule.registrar('Transferencia confirmada con PIN', {
      factura: factura.numero,
      total: factura.total,
      cuenta: e.datosPago || null
    }, 'ventas');

    Modal.close();
    if (Router.currentRoute === 'ventas') this._renderVentasView();
    App.updateCajaStatus();
  },

  _abrirModalTarjeta() {
    if (!App.requiereCajaAbierta()) return;
    const total = this._totalVenta();
    Modal.open(`
      <div class="modal-head"><h3>Pago con tarjeta</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div style="font-weight:700;font-size:20px;margin-bottom:14px;text-align:center;color:var(--navy)">${Helpers.fmt(total)}</div>
        <div class="field"><label>Tipo de tarjeta</label>
          <select id="tarjetaTipo">
            <option value="Visa">Visa</option>
            <option value="Mastercard">Mastercard</option>
            <option value="American Express">American Express</option>
            <option value="Otra">Otra</option>
          </select>
        </div>
        <div class="field"><label>Últimos 4 dígitos</label>
          <input type="text" id="tarjetaUltimos4" maxlength="4" inputmode="numeric" placeholder="0000">
        </div>
        <div class="field"><label>N.º de aprobación / referencia del datáfono</label>
          <input type="text" id="tarjetaReferencia" placeholder="Ej: 048213">
        </div>
        <p style="font-size:12px;color:var(--muted);margin-top:8px">Procesa el cobro en el datáfono y, una vez aprobado, confirma aquí para generar la factura.</p>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="VentasModule._aprobarPagoTarjeta()">Pago aprobado</button>
      </div>`);
  },

  _aprobarPagoTarjeta() {
    if (!App.requiereCajaAbierta()) return;
    const tipo = document.getElementById('tarjetaTipo')?.value;
    const ultimos4 = document.getElementById('tarjetaUltimos4')?.value.trim();
    const referencia = document.getElementById('tarjetaReferencia')?.value.trim();

    if (!ultimos4 || ultimos4.length !== 4) return Toast.show('Ingresa los últimos 4 dígitos de la tarjeta.', 'err');
    if (!referencia) return Toast.show('Ingresa el número de aprobación/referencia del datáfono.', 'err');

    Modal.close();
    this._procesarVentaFinal({
      cart: this.cart,
      clienteId: this.cartClienteId,
      payMethod: 'tarjeta',
      datosPago: { tipo, ultimos4, referencia }
    });
  },

  _procesarVentaFinal(opts) {
    // Todos los métodos de pago requieren caja abierta
    if (!App.requiereCajaAbierta()) return null;

    const cart = opts.cart;
    if (!cart || !cart.length) {
      Toast.show('No hay productos en la venta.', 'err');
      return null;
    }
    const clientes = DB.get('clientes') || [];
    const cliente = opts.clienteId ? clientes.find(c => c.id == opts.clienteId) : null;
    const payMethod = opts.payMethod;
    const datosPago = opts.datosPago || null;

    const subtotal = cart.reduce((a, c) => a + c.precio * c.cantidad, 0);
    // Delivery: monto cobrado por este pedido (0 si no es con delivery)
    const delivery = opts.delivery !== undefined ? (Number(opts.delivery) || 0) : this._montoDelivery();
    const totalVenta = subtotal + delivery;
    // ⭐ FIX: usar el valor de retorno directo de nextSeq como ID
    const facturaSeq = DB.nextSeq('factura');
    const numero = 'F-' + String(facturaSeq).padStart(4, '0');
    const session = AuthService.session();

    let pagoCon = 0;
    let vuelto = 0;
    if (payMethod === 'efectivo') {
      pagoCon = parseFloat(document.getElementById('pagoCon')?.value) || 0;
      vuelto = Math.max(0, pagoCon - totalVenta);
    }

    const factura = {
      id: facturaSeq,
      numero,
      fecha: new Date().toISOString(),
      clienteId: cliente ? cliente.id : null,
      clienteNombre: cliente ? cliente.nombre : 'CLIENTE AL CONTADO',
      items: cart.map(c => ({
        productoId: c.productoId,
        nombre: c.nombre,
        cantidad: c.cantidad,
        precio: c.precio,
        subtotal: c.precio * c.cantidad
      })),
      subtotal,                       // monto de los platos
      delivery,                       // monto del delivery (0 = sin delivery)
      conDelivery: delivery > 0,
      total: totalVenta,
      metodo: payMethod,
      datosPago,
      estado: payMethod === 'credito' ? 'pendiente' : 'pagada',
      usuario: session ? session.username : 'sistema',
      anulada: false,
      pagoCon: pagoCon,
      vuelto: vuelto
    };

    const facturas = DB.get('facturas');
    facturas.push(factura);
    DB.save('facturas', facturas);

    if (payMethod === 'credito') {
      cliente.saldoCredito += factura.total;
      DB.save('clientes', clientes);

      const creditos = DB.get('creditos');
      creditos.push({
        id: DB.nextSeq('credito'),
        facturaId: factura.id,
        facturaNumero: factura.numero,
        clienteId: cliente.id,
        clienteNombre: cliente.nombre,
        monto: factura.total,
        saldo: factura.total,
        fecha: factura.fecha,
        estado: 'pendiente'
      });
      DB.save('creditos', creditos);
    } else {
      const contabilidad = DB.get('contabilidad');
      contabilidad.push({
        id: DB.nextSeq('contab'),
        fecha: factura.fecha,
        concepto: `Venta ${factura.numero} — ${factura.clienteNombre}`,
        monto: factura.total,
        tipo: 'ingreso'
      });
      DB.save('contabilidad', contabilidad);
    }

    //  Solo el efectivo entra físicamente a la caja. Tarjeta y transferencia
    //  van directo al banco, y el crédito no genera dinero en caja hasta que
    //  el cliente abone. Por eso NO deben sumarse al "efectivo esperado".
    if (payMethod === 'efectivo') {
      CajaService.agregarVenta(factura.total);
    }
    this.limpiarEnEsperaPorFactura(factura);

    Toast.show(`Factura ${numero} generada correctamente.`);
    // ⭐ Guardar snapshot ANTES de imprimir — garantiza que Print siempre
    // tenga los datos correctos aunque el flush a Supabase aún no ocurrió
    Print.guardarSnapshot(factura);
    // Monitor del cliente: resumen con su devuelta y, enseguida, vuelve al menú con el plato top del día
    if (typeof PantallaModule !== 'undefined') PantallaModule.publicarGracias(factura);
    VentasModule.printInvoice(factura.id);

    if (opts.resetCarrito !== false) {
      this.cart = [];
      this.delivery = false;
      this.cartClienteId = null;
      this.pagoCon = 0;
      this.init();
    }
    App.updateCajaStatus();

    AuditoriasModule.registrar('Venta creada', {
      factura: factura.numero,
      total: factura.total,
      delivery: factura.delivery || 0,
      metodo: factura.metodo,
      cliente: factura.clienteNombre,
      items: factura.items.length
    }, 'ventas');

    return factura;
  },

  limpiarEnEsperaPorFactura(factura) {
    const enEspera = DB.get('enEspera');
    if (!enEspera.length) return;
    
    const totalFactura = factura.total;
    const itemsFactura = factura.items.map(i => i.productoId).sort();
    
    const enEsperaFiltrado = enEspera.filter(e => {
      const totalEspera = this._totalEspera(e);
      const itemsEspera = e.cart.map(c => c.productoId).sort();
      
      const coincide = Math.abs(totalEspera - totalFactura) < 0.01 && 
                       itemsEspera.join(',') === itemsFactura.join(',');
      
      return !coincide;
    });
    
    if (enEsperaFiltrado.length !== enEspera.length) {
      DB.save('enEspera', enEsperaFiltrado);
      console.log('Venta en espera procesada eliminada automáticamente');
    }
  },

  printInvoice(facturaId) {
    // Print.factura es async: busca en memoria → Supabase → snapshot
    Print.factura(facturaId);
  },

  abrirCalculadora() {
    Modal.open(`
      <div class="modal-head"><h3>Calculadora</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div style="background:#f8fafc;padding:14px;border-radius:8px;margin-bottom:14px;text-align:right;font-size:24px;font-weight:700;min-height:48px;color:var(--navy);word-break:break-all" id="calcDisplay">0</div>
        <div class="calc-buttons">
          <button onclick="VentasModule.calcClear()" style="background:#fdecec;color:#d23f3f">AC</button>
          <button onclick="VentasModule.calcBackspace()">⌫</button>
          <button onclick="VentasModule.calcPercent()">%</button>
          <button onclick="VentasModule.calcOperator('/')">÷</button>
          <button onclick="VentasModule.calcDigit('7')">7</button><button onclick="VentasModule.calcDigit('8')">8</button><button onclick="VentasModule.calcDigit('9')">9</button><button onclick="VentasModule.calcOperator('*')">×</button>
          <button onclick="VentasModule.calcDigit('4')">4</button><button onclick="VentasModule.calcDigit('5')">5</button><button onclick="VentasModule.calcDigit('6')">6</button><button onclick="VentasModule.calcOperator('-')">−</button>
          <button onclick="VentasModule.calcDigit('1')">1</button><button onclick="VentasModule.calcDigit('2')">2</button><button onclick="VentasModule.calcDigit('3')">3</button><button onclick="VentasModule.calcOperator('+')">+</button>
          <button onclick="VentasModule.calcDigit('0')" style="grid-column:span 2">0</button><button onclick="VentasModule.calcDecimal()">.</button><button onclick="VentasModule.calcEquals()" style="background:var(--navy);color:#fff">=</button>
        </div>
      </div>`);
    this._calc = { display: '0', first: null, operator: null, waitingSecond: false };
  },

  _calcRefresh() {
    const el = document.getElementById('calcDisplay');
    if (el) el.textContent = this._calc.display;
  },

  calcDigit(d) {
    const c = this._calc;
    if (c.waitingSecond) { c.display = d; c.waitingSecond = false; }
    else { c.display = c.display === '0' ? d : c.display + d; }
    this._calcRefresh();
  },

  calcDecimal() {
    const c = this._calc;
    if (c.waitingSecond) { c.display = '0.'; c.waitingSecond = false; this._calcRefresh(); return; }
    if (!c.display.includes('.')) { c.display += '.'; this._calcRefresh(); }
  },

  calcClear() {
    this._calc = { display: '0', first: null, operator: null, waitingSecond: false };
    this._calcRefresh();
  },

  calcBackspace() {
    const c = this._calc;
    if (c.waitingSecond) return;
    c.display = c.display.length > 1 ? c.display.slice(0, -1) : '0';
    this._calcRefresh();
  },

  calcPercent() {
    const c = this._calc;
    c.display = String(parseFloat(c.display) / 100);
    this._calcRefresh();
  },

  calcOperator(op) {
    const c = this._calc;
    const inputValue = parseFloat(c.display);
    if (c.operator && c.waitingSecond) { c.operator = op; return; }
    if (c.first === null) {
      c.first = inputValue;
    } else if (c.operator) {
      c.first = this._calcCompute(c.first, inputValue, c.operator);
      c.display = String(c.first);
    }
    c.waitingSecond = true;
    c.operator = op;
    this._calcRefresh();
  },

  _calcCompute(a, b, op) {
    switch (op) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return b === 0 ? 0 : a / b;
      default: return b;
    }
  },

  calcEquals() {
    const c = this._calc;
    if (c.operator === null || c.first === null) return;
    const inputValue = parseFloat(c.display);
    const result = this._calcCompute(c.first, inputValue, c.operator);
    c.display = String(result);
    c.first = null;
    c.operator = null;
    c.waitingSecond = false;
    this._calcRefresh();
  },

  calcSendToPago() {
    const val = parseFloat(this._calc ? this._calc.display : '0') || 0;
    const pagoInput = document.getElementById('pagoCon');
    if (pagoInput) { pagoInput.value = val;
      VentasModule.calcularVuelto(); } else { this.pagoCon = val; }
    Modal.close();
  },

  quickClient() {
    Modal.open(`
      <div class="modal-head"><h3>Registrar cliente</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div class="field"><label>Nombre completo</label><input id="qcNombre" placeholder="Nombre del cliente"></div>
        <div class="field"><label>Teléfono</label><input id="qcTel" placeholder="809-000-0000"></div>
        <div class="field"><label>Dirección</label><input id="qcDir" placeholder="Dirección (opcional)"></div>
        <div class="field"><label>Límite de crédito</label><input type="number" id="qcLimite" value="0" step="0.01"></div>
      </div>
      <div class="modal-foot"><button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="VentasModule.saveQuickClient()">Guardar cliente</button></div>`);
  },

  saveQuickClient() {
    const nombre = document.getElementById('qcNombre').value.trim();
    if (!nombre) return Toast.show('El nombre es obligatorio.', 'err');
    const clientes = DB.get('clientes');
    const id = DB.nextSeq('cliente');
    clientes.push({
      id,
      nombre,
      telefono: document.getElementById('qcTel').value.trim(),
      direccion: document.getElementById('qcDir').value.trim(),
      limiteCredito: parseFloat(document.getElementById('qcLimite').value) || 0,
      saldoCredito: 0
    });
    DB.save('clientes', clientes);
    Modal.close();
    Toast.show('Cliente registrado.');
    this.cartClienteId = id;
    const sel = document.getElementById('posCliente');
    if (sel) {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = nombre;
      sel.appendChild(opt);
      sel.value = id;
    }
  },

  _renderVentasView() {
    const content = document.getElementById('content');
    if (!content) return;
    content.innerHTML = VentasTemplates.main();
    this.renderCategorias();
    this.renderProdList();
    this.renderCart();
    document.querySelectorAll('.pay-btn').forEach(b => b.classList.toggle('sel', b.dataset.m === this.payMethod));
    const sel = document.getElementById('posCliente');
    if (sel) sel.value = this.cartClienteId || '';
    if (this.payMethod === 'efectivo') this.calcularVuelto();
  },

  ponerEnEspera() {
    if (!this.cart.length) return Toast.show('El carrito está vacío.', 'warn');
    Modal.open(`
      <div class="modal-head"><h3>Poner venta en espera</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <p style="font-size:13px;color:var(--muted);margin-bottom:12px">El carrito actual se guardará para poder continuarlo luego sin perder el progreso. Podrás atender a otro cliente mientras tanto.</p>
        <div class="field"><label>Nota (opcional)</label><input id="esperaNota" placeholder="Ej: Cliente fue por más dinero"></div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="VentasModule.confirmarEnEspera()">Guardar en espera</button>
      </div>`);
  },

  confirmarEnEspera() {
    const nota = document.getElementById('esperaNota')?.value.trim() || '';
    const session = AuthService.session();
    const enEspera = DB.get('enEspera');
    
    enEspera.push({
      id: DB.nextSeq('espera'),
      fecha: new Date().toISOString(),
      usuario: session ? session.username : 'sistema',
      nota,
      cart: this.cart.map(c => ({...c})),
      cartClienteId: this.cartClienteId,
      deliveryMonto: this._montoDelivery(),
      payMethod: this.payMethod,
      pagoCon: this.pagoCon
    });
    DB.save('enEspera', enEspera);
    Modal.close();
    Toast.show('Venta guardada en espera. Puedes atender otro cliente.');
    this.cart = [];
    this.delivery = false;
    this.cartClienteId = null;
    this.pagoCon = 0;
    this.payMethod = 'efectivo';
    this._renderVentasView();
  },

  verEnEspera() {
    const list = [...DB.get('enEspera')].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    const clientes = DB.get('clientes');
    Modal.open(`
      <div class="modal-head"><h3>Ventas en espera</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        ${list.length ? list.map(e => {
          const total = this._totalEspera(e);
          const cliente = e.cartClienteId ? (clientes.find(c => c.id == e.cartClienteId)?.nombre || 'Cliente') : 'Cliente general';
          const cta = e.datosPago && e.esperaTransferencia
            ? `<div style="font-size:12px;background:#f0f9ff;border:1px solid #bae6fd;border-radius:6px;padding:6px 8px;margin:6px 0">
                <b>Cuenta destino:</b> ${Helpers.esc(e.datosPago.banco || '')}
                ${e.datosPago.tipo ? ' · ' + Helpers.esc(e.datosPago.tipo) : ''}
                · <b>${Helpers.esc(e.datosPago.numero || '')}</b>
                ${e.datosPago.titular ? '<br>Titular: ' + Helpers.esc(e.datosPago.titular) : ''}
              </div>`
            : '';
          return `<div style="border:1px solid var(--line);border-radius:8px;padding:10px;margin-bottom:8px">
            <div style="display:flex;justify-content:space-between;font-weight:600"><span>${Helpers.esc(cliente)}</span><span>${Helpers.fmt(total)}</span></div>
            <div style="font-size:12px;color:var(--muted);margin:4px 0">${e.cart.length} artículo(s) · ${Helpers.fmtDateTime(e.fecha)} · ${Helpers.esc(e.usuario)}</div>
            ${cta}
            ${e.nota && !e.datosPago ? `<div style="font-size:12px;color:var(--navy2);margin-bottom:6px">${Helpers.esc(e.nota)}</div>` : ''}
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${e.esperaTransferencia
                ? `<button class="btn btn-teal btn-sm" onclick="VentasModule.confirmarTransferenciaPin(${e.id})">Confirmar transferencia (PIN)</button>`
                : `<button class="btn btn-teal btn-sm" onclick="VentasModule.recuperarEnEspera(${e.id})">Recuperar</button>`}
              <button class="btn btn-danger btn-sm" onclick="VentasModule.eliminarEnEspera(${e.id})">Eliminar</button>
            </div>
          </div>`;
        }).join('') : `<div class="cart-empty">No hay ventas en espera.</div>`}
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cerrar</button>
        <button class="btn btn-danger btn-sm" onclick="VentasModule.eliminarTodasEnEspera()">Eliminar todas</button>
      </div>`);
  },

  recuperarEnEspera(id) {
    const e = DB.get('enEspera').find(x => x.id === id);
    if (!e) return Toast.show('Venta en espera no encontrada.', 'err');
    
    if (this.cart.length) {
      Modal.confirm('Reemplazar carrito actual', 'Ya tienes una venta en curso. ¿Deseas reemplazarla por la venta en espera seleccionada? La venta actual no se guardará.', () => this._cargarEnEspera(e));
    } else {
      this._cargarEnEspera(e);
    }
  },

  _cargarEnEspera(e) {
    const enEspera = DB.get('enEspera').filter(x => x.id !== e.id);
    DB.save('enEspera', enEspera);
    
    this.cart = e.cart.map(c => ({...c}));
    this.cartClienteId = e.cartClienteId;
    this.delivery = (Number(e.deliveryMonto) || 0) > 0;
    this.payMethod = e.payMethod || 'efectivo';
    this.pagoCon = e.pagoCon || 0;
    Modal.close();
    this._renderVentasView();
    Toast.show('Venta recuperada. La venta en espera ha sido eliminada automáticamente.');
  },

  eliminarEnEspera(id) {
    Modal.confirm('Eliminar venta en espera', '¿Deseas eliminar esta venta en espera? Esta acción no se puede deshacer.', () => {
      const enEspera = DB.get('enEspera').filter(x => x.id !== id);
      DB.save('enEspera', enEspera);
      Toast.show('Venta en espera eliminada.');
      VentasModule.verEnEspera();
    });
  },

  eliminarTodasEnEspera() {
    Modal.confirm('Eliminar todas las ventas en espera', '¿Deseas eliminar TODAS las ventas en espera? Esta acción no se puede deshacer.', () => {
      DB.save('enEspera', []);
      Toast.show('Todas las ventas en espera eliminadas.');
      VentasModule.verEnEspera();
    });
  },

  limpiarEnEsperaProcesadas() {
    const enEspera = DB.get('enEspera');
    const facturas = DB.get('facturas');
    
    if (!enEspera.length || !facturas.length) return false;
    
    const enEsperaFiltrado = enEspera.filter(e => {
      const totalEspera = this._totalEspera(e);
      
      const coincide = facturas.some(f => {
        if (Math.abs(f.total - totalEspera) > 0.01) return false;
        const itemsEspera = e.cart.map(c => c.productoId).sort();
        const itemsFactura = f.items.map(i => i.productoId).sort();
        return itemsEspera.join(',') === itemsFactura.join(',');
      });
      
      return !coincide;
    });
    
    if (enEsperaFiltrado.length !== enEspera.length) {
      DB.save('enEspera', enEsperaFiltrado);
      console.log('Ventas en espera procesadas limpiadas automáticamente');
      return true;
    }
    return false;
  },

  validarCierreCaja() {
    const enEspera = DB.get('enEspera');
    if (enEspera && enEspera.length > 0) {
      const validas = enEspera.filter(e => {
        return e.cart && e.cart.length > 0;
      });
      
      if (validas.length > 0) {
        return {
          ok: false,
          message: `No puedes cerrar caja. Hay ${validas.length} venta(s) en espera pendiente(s).`
        };
      }
    }
    
    const creditos = DB.get('creditos') || [];
    const pendientes = creditos.filter(c => c.estado === 'pendiente' && c.saldo > 0);
    
    if (pendientes.length > 0) {
      const totalPendiente = pendientes.reduce((sum, c) => sum + c.saldo, 0);
      return {
        ok: true,
        warning: `Hay ${pendientes.length} crédito(s) pendiente(s) por ${Helpers.fmt(totalPendiente)}. Se registrarán como cuentas por cobrar.`
      };
    }
    
    return { ok: true };
  },

  abrirContarBilletes() {
    Modal.open(`
      <div class="modal-head"><h3>Contar billetes y monedas</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div class="bill-count-grid">
          ${DENOMINACIONES.map(d => `
            <div class="bill-count-item"><label>${d.label}</label><input type="number" id="vc_${d.id}" min="0" value="0" oninput="VentasModule.calcularTotalContadoVenta()"></div>
          `).join('')}
        </div>
        <div style="margin-top:14px;padding:12px;background:#f8fafc;border-radius:8px;display:flex;justify-content:space-between;font-weight:700;font-size:16px">
          <span>Total contado:</span>
          <span id="totalContadoVenta">RD$ 0.00</span>
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cerrar</button>
      </div>`);
    window._contadoVentaTotal = 0;
  },

  calcularTotalContadoVenta() {
    let total = 0;
    DENOMINACIONES.forEach(d => {
      const el = document.getElementById('vc_' + d.id);
      if (el) total += (parseInt(el.value) || 0) * d.val;
    });
    window._contadoVentaTotal = total;
    const el = document.getElementById('totalContadoVenta');
    if (el) el.textContent = Helpers.fmt(total);
  },

  enviarContadoAPago() {
    const total = window._contadoVentaTotal || 0;
    const pagoInput = document.getElementById('pagoCon');
    if (pagoInput) {
      pagoInput.value = total;
      this.calcularVuelto();
    } else {
      this.pagoCon = total;
    }
    Modal.close();
    Toast.show('Monto enviado a "Pago con".');
  }
};