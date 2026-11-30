/* =====================================================================
   MÓDULO: COTIZACION - Venta al por mayor
   - Cliente / Empresa es OBLIGATORIO
   - Descuento configurable (Configuración): % y desde qué importe
   - No afecta inventario
   - Solo localStorage (no Supabase)
   - Impresión profesional
   ===================================================================== */

console.log(' Cargando CotizacionModule...');

const CotizacionModule = {
  cart: [],
  clienteNombre: '',
  descuentoActivo: false,
  categoriaSeleccionada: null,
  _ultimaCotizacion: null,

  // =====================================================================
  // INIT
  // =====================================================================
  init() {
    this.cart = [];
    this.clienteNombre = '';
    this.descuentoActivo = false;
    this.categoriaSeleccionada = null;
    this.renderCategorias();
    this.renderProdList();
    this.renderCart();
  },

  // =====================================================================
  // RENDER - Vista principal
  // =====================================================================
  render() {
    if (!AuthService.can('cotizacion')) {
      return `<div class="panel"><div class="panel-body" style="text-align:center;padding:40px;color:var(--muted)">Acceso denegado. No tienes permiso para usar este modulo.</div></div>`;
    }

    return `
    <div style="margin-bottom:14px;display:flex;gap:10px;flex-wrap:wrap;align-items:center">
      <span style="font-size:13px;color:var(--muted)">Cotizacion al por mayor</span>
    </div>

    <div class="pos-grid">
      <div>
        <div class="panel">
          <div class="panel-head">
            <div>
              <h3>Productos</h3>
              <div class="desc">Selecciona productos para la cotizacion</div>
            </div>
            <div class="search-box">
              <input id="cotSearch" placeholder="Buscar producto..." oninput="CotizacionModule.renderProdList()">
            </div>
          </div>

          <!-- CATEGORIAS -->
          <div class="panel-body" style="padding-bottom:8px;border-bottom:1px solid var(--line)">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
              <span style="font-size:11px;font-weight:600;color:var(--muted);text-transform:uppercase;letter-spacing:0.4px">Categorias</span>
            </div>
            <div class="categoria-container" id="cotCategoriaContainer"></div>
          </div>

          <div class="panel-body">
            <div class="prod-list" id="cotProdList"></div>
          </div>
        </div>
      </div>

      <div class="cart-panel">
        <div class="panel">
          <div class="panel-head"><h3>Cotizacion</h3></div>
          <div class="panel-body">
            <!--  CLIENTE OBLIGATORIO -->
            <div class="field" style="margin-bottom:12px">
              <label>Cliente / Empresa <span style="color:var(--danger)">*</span></label>
              <input type="text" id="cotCliente"
                     oninput="CotizacionModule.clienteNombre=this.value"
                     style="border:1.5px solid var(--line)">
              <div style="font-size:11px;color:var(--muted);margin-top:4px"></div>
            </div>

            <div class="cart-list" id="cotCartList"></div>
            <div class="totals-box" id="cotTotalsBox"></div>
            
            <div id="cotDescuentoMsg" style="margin-bottom:12px;font-size:13px">${CotizacionModule._msgDescuentoHTML()}</div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px">
              <button class="btn btn-teal btn-block" onclick="CotizacionModule.generarCotizacion()">Generar Cotizacion</button>
              <button class="btn btn-outline btn-block" onclick="CotizacionModule.cancelarCotizacion()">Vaciar</button>
            </div>
            <button class="btn btn-outline btn-sm btn-block" onclick="CotizacionModule.verHistorial()">
              Ver cotizaciones guardadas (${CotizacionModule._getHistorial().length})
            </button>
          </div>
        </div>
      </div>
    </div>`;
  },

  // =====================================================================
  // RENDER CATEGORIAS - SIN ICONOS
  // =====================================================================
  renderCategorias() {
    const container = document.getElementById('cotCategoriaContainer');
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
                onclick="CotizacionModule.filtrarPorCategoria(${cat.id})"
                style="${isActive
                  ? `background:${cat.color};color:#fff;border-color:${cat.color}`
                  : `border-color:${cat.color};color:${cat.color}`}">
          ${Helpers.esc(cat.nombre)}
          ${count > 0 ? `<span class="cat-count">${count}</span>` : ''}
        </button>
      `;
    }).join('');
  },

  // =====================================================================
  // FILTRAR POR CATEGORIA
  // =====================================================================
  filtrarPorCategoria(id) {
    this.categoriaSeleccionada = (this.categoriaSeleccionada === id) ? null : id;
    this.renderCategorias();
    this.renderProdList();
  },

  // =====================================================================
  // LISTA DE PRODUCTOS
  // =====================================================================
  renderProdList() {
    const el = document.getElementById('cotProdList');
    if (!el) return;

    if (!this.categoriaSeleccionada) {
      const q = (document.getElementById('cotSearch')?.value || '').trim();
      if (!q) {
        el.innerHTML = `<div class="cart-empty" style="padding:40px 20px">
          <div style="font-size:32px;margin-bottom:10px"></div>
          <div style="font-size:14px;color:var(--muted)">Selecciona una categoria para ver los productos</div>
        </div>`;
        return;
      }
    }

    const q = (document.getElementById('cotSearch')?.value || '').toLowerCase();
    const productos = DB.get('productos');

    let list = productos.filter(p =>
      p.nombre.toLowerCase().includes(q) &&
      p.activo !== false
    );

    if (this.categoriaSeleccionada) {
      const cats = DB.get('categorias');
      const catActiva = cats.find(c => c.id === this.categoriaSeleccionada);
      if (catActiva) list = list.filter(p => p.categoria === catActiva.nombre);
    }

    if (!list.length) {
      const catActiva = this.categoriaSeleccionada
        ? (DB.get('categorias').find(c => c.id === this.categoriaSeleccionada) || {}).nombre
        : null;
      const mensaje = catActiva
        ? `No hay productos disponibles en "${catActiva}"`
        : 'No hay productos que coincidan';
      el.innerHTML = `<div class="cart-empty">${mensaje}</div>`;
      return;
    }

    el.innerHTML = list.map(p => `
      <button class="prod-card" onclick="CotizacionModule.addToCart(${p.id})">
        <div class="pname">${Helpers.esc(p.nombre)}</div>
        <div class="pprice">${Helpers.fmt(p.precio)}</div>
        ${p.categoria ? `<div class="pcat">${Helpers.esc(p.categoria)}</div>` : ''}
      </button>
    `).join('');
  },

  // =====================================================================
  // AGREGAR AL CARRITO
  // =====================================================================
  addToCart(id) {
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
    this._actualizarDescuento();
  },

  // =====================================================================
  // RENDER CARRITO
  // =====================================================================
  renderCart() {
    const list = document.getElementById('cotCartList');
    if (!list) return;

    if (!this.cart.length) {
      list.innerHTML = `<div class="cart-empty">El carrito esta vacio</div>`;
    } else {
      const productos = DB.get('productos');
      list.innerHTML = this.cart.map((c, i) => {
        return `<div class="cart-item">
          <div class="ci-name">${Helpers.esc(c.nombre)}<small>${Helpers.fmt(c.precio)} c/u</small></div>
          <input type="number" min="1" value="${c.cantidad}" onchange="CotizacionModule.updateQty(${i}, this.value)">
          <div class="ci-sub">${Helpers.fmt(c.precio * c.cantidad)}</div>
          <button class="icon-btn" onclick="CotizacionModule.removeFromCart(${i})">✕</button>
        </div>`;
      }).join('');
    }
    this.renderTotals();
  },

  // =====================================================================
  // ACTUALIZAR CANTIDAD
  // =====================================================================
  updateQty(i, val) {
    let v = parseInt(val) || 1;
    if (v < 1) v = 1;
    this.cart[i].cantidad = v;
    this.renderCart();
    this._actualizarDescuento();
  },

  // =====================================================================
  // ELIMINAR DEL CARRITO
  // =====================================================================
  removeFromCart(i) {
    this.cart.splice(i, 1);
    this.renderCart();
    this._actualizarDescuento();
  },

  // =====================================================================
  // TOTALES Y DESCUENTO
  // =====================================================================
  renderTotals() {
    const subtotal = this.cart.reduce((a, c) => a + c.precio * c.cantidad, 0);
    const descuento = this._calcularDescuento(subtotal);
    const total = subtotal - descuento;
    const cfg = this._cfg();

    document.getElementById('cotTotalsBox').innerHTML = `
      <div class="totals-row"><span>Articulos</span><span>${this.cart.reduce((a, c) => a + c.cantidad, 0)}</span></div>
      <div class="totals-row"><span>Subtotal</span><span>${Helpers.fmt(subtotal)}</span></div>
      ${descuento > 0 ? `<div class="totals-row" style="color:var(--ok)"><span>Descuento ${this._pctTxt(cfg.pct)}%</span><span>- ${Helpers.fmt(descuento)}</span></div>` : ''}
      <div class="totals-row grand"><span>Total cotizacion</span><span>${Helpers.fmt(total)}</span></div>
    `;
  },

  // ── Configuración del descuento (se edita en Configuración) ─────────
  _cfg() {
    const e = DB.get('empresa') || {};
    return {
      activo: e.cotDescActivo !== false,
      pct: e.cotDescPct !== undefined && !isNaN(parseFloat(e.cotDescPct)) ? parseFloat(e.cotDescPct) : 3,
      desde: e.cotDescDesde !== undefined && !isNaN(parseFloat(e.cotDescDesde)) ? parseFloat(e.cotDescDesde) : 5000
    };
  },

  _pctTxt(n) { return String(Math.round(n * 100) / 100); },

  _calcularDescuento(subtotal) {
    const c = this._cfg();
    if (!c.activo || c.pct <= 0) return 0;
    return subtotal >= c.desde ? Math.round(subtotal * c.pct) / 100 : 0;
  },

  _msgDescuentoHTML() {
    const c = this._cfg();
    if (!c.activo || c.pct <= 0) {
      return `<div style="background:var(--bg);padding:10px 14px;border-radius:4px;color:var(--muted)">El descuento por volumen esta desactivado (se configura en Configuracion).</div>`;
    }
    const subtotal = this.cart.reduce((a, x) => a + x.precio * x.cantidad, 0);
    if (subtotal >= c.desde) {
      return `<div style="background:var(--ok-bg);border-left:4px solid var(--ok);padding:10px 14px;border-radius:4px;color:var(--ok)"><b>Descuento del ${this._pctTxt(c.pct)}% aplicado</b> (compra desde ${Helpers.fmt(c.desde)})</div>`;
    }
    return `<div style="background:var(--bg);padding:10px 14px;border-radius:4px;color:var(--muted)">Agrega productos desde <b>${Helpers.fmt(c.desde)}</b> para aplicar <b>${this._pctTxt(c.pct)}% de descuento</b></div>`;
  },

  _actualizarDescuento() {
    const subtotal = this.cart.reduce((a, c) => a + c.precio * c.cantidad, 0);
    this.descuentoActivo = this._calcularDescuento(subtotal) > 0;
    const msgDiv = document.getElementById('cotDescuentoMsg');
    if (msgDiv) msgDiv.innerHTML = this._msgDescuentoHTML();
  },

  // =====================================================================
  // GENERAR COTIZACION - CON CLIENTE OBLIGATORIO
  // =====================================================================
  generarCotizacion() {
    if (!this.cart.length) return Toast.show('Agrega al menos un producto.', 'err');

    // ⭐ VALIDAR QUE EL CLIENTE SEA OBLIGATORIO
    const cliente = document.getElementById('cotCliente')?.value.trim();
    if (!cliente) {
      Toast.show('El nombre del cliente o empresa es obligatorio.', 'err');
      const input = document.getElementById('cotCliente');
      if (input) {
        input.focus();
        input.style.borderColor = 'var(--danger)';
        input.style.boxShadow = '0 0 0 3px rgba(210, 63, 63, 0.2)';
        setTimeout(() => {
          input.style.borderColor = '';
          input.style.boxShadow = '';
        }, 2500);
      }
      return;
    }

    const subtotal = this.cart.reduce((a, c) => a + c.precio * c.cantidad, 0);
    const descuento = this._calcularDescuento(subtotal);
    const total = subtotal - descuento;

    const cfg = this._cfg();
    const cotizacion = {
      id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
      numero: this._siguienteNumero(),
      fecha: new Date().toISOString(),
      descuentoPct: descuento > 0 ? cfg.pct : 0,
      descuentoDesde: cfg.desde,
      cliente: cliente,
      items: this.cart.map(c => ({ ...c })),
      subtotal: subtotal,
      descuento: descuento,
      total: total,
      usuario: AuthService.session()?.username || 'sistema',
      nombreUsuario: AuthService.session()?.name || 'Sistema'
    };

    this._guardarHistorial(cotizacion);
    this._ultimaCotizacion = cotizacion;

    Toast.show(`Cotizacion generada por ${Helpers.fmt(total)}`);
    this.printCotizacion(cotizacion);

    this.cart = [];
    this.clienteNombre = '';
    this.descuentoActivo = false;
    this.categoriaSeleccionada = null;
    document.getElementById('cotCliente').value = '';
    this.renderCart();
    this._actualizarDescuento();
    this.renderCategorias();
    this.renderProdList();
  },

  // Número correlativo: COT-0001, COT-0002…
  _siguienteNumero() {
    let n = 0;
    try { n = parseInt(localStorage.getItem('mcs_cot_seq') || '0', 10) || 0; } catch (e) {}
    const historial = this._getHistorial();
    historial.forEach(c => { const m = /^COT-(\d+)$/.exec(c.numero || ''); if (m) n = Math.max(n, parseInt(m[1], 10)); });
    n++;
    try { localStorage.setItem('mcs_cot_seq', String(n)); } catch (e) {}
    return 'COT-' + String(n).padStart(4, '0');
  },

  // =====================================================================
  // DOCUMENTO DE LA COTIZACION (vista en pantalla + impresión)
  // =====================================================================
  _numeroDe(c) { return c.numero || ('#' + String(c.id).slice(-6).toUpperCase()); },

  _documentoHTML(cotizacion) {
    const empresa = DB.get('empresa') || {};
    const numero = this._numeroDe(cotizacion);
    const fechaEmision = new Date(cotizacion.fecha);
    const valida = new Date(fechaEmision.getTime() + 3 * 86400000);
    const pct = cotizacion.descuentoPct !== undefined ? cotizacion.descuentoPct : (cotizacion.descuento > 0 ? 3 : 0);
    const desde = cotizacion.descuentoDesde !== undefined ? cotizacion.descuentoDesde : 5000;
    const unidades = cotizacion.items.reduce((a, it) => a + it.cantidad, 0);
    const contacto = [
      empresa.direccion ? Helpers.esc(empresa.direccion) : '',
      [empresa.telefono ? 'Tel: ' + Helpers.esc(empresa.telefono) : '', empresa.rnc ? 'RNC: ' + Helpers.esc(empresa.rnc) : ''].filter(Boolean).join(' &nbsp;|&nbsp; '),
      [empresa.whatsapp ? 'WhatsApp: ' + Helpers.esc(empresa.whatsapp) : '', empresa.instagram ? 'IG: ' + Helpers.esc(empresa.instagram) : ''].filter(Boolean).join(' &nbsp;|&nbsp; ')
    ].filter(Boolean).join('<br>');

    const itemsHTML = cotizacion.items.map((it, i) => `
      <tr>
        <td class="c">${i + 1}</td>
        <td>${Helpers.esc(it.nombre)}</td>
        <td class="c">${it.cantidad}</td>
        <td class="r">${Helpers.fmt(it.precio)}</td>
        <td class="r b">${Helpers.fmt(it.precio * it.cantidad)}</td>
      </tr>`).join('');

    return `<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"><title>Cotizacion ${Helpers.esc(numero)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 13px; color: #1a1a1a; background: #fff; padding: 28px 36px; line-height: 1.5; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 20px; border-bottom: 3px solid #0b1c2c; padding-bottom: 14px; margin-bottom: 18px; }
  .header h1 { font-size: 22px; color: #0b1c2c; margin-bottom: 4px; }
  .empresa { font-size: 12px; color: #555; line-height: 1.7; }
  .doc { text-align: right; }
  .doc .tipo { display: inline-block; background: #0b1c2c; color: #fff; font-weight: 700; letter-spacing: 1.5px; font-size: 13px; padding: 4px 14px; border-radius: 4px; margin-bottom: 8px; }
  .doc .num { font-size: 20px; font-weight: 800; color: #1f8a9e; }
  .doc div { font-size: 12px; color: #333; }
  .info { display: grid; grid-template-columns: 1.4fr 1fr; gap: 14px; margin-bottom: 18px; }
  .box { background: #f5f7fa; padding: 12px 16px; border-radius: 8px; border-left: 4px solid #1f8a9e; }
  .box .label { font-size: 10px; text-transform: uppercase; color: #888; letter-spacing: .4px; }
  .box .nombre { font-size: 17px; font-weight: 700; color: #0b1c2c; }
  .box .linea { font-size: 12px; color: #444; }
  .titulo { font-size: 11px; text-transform: uppercase; letter-spacing: .6px; color: #888; margin-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; }
  thead th { background: #0b1c2c; color: #fff; padding: 8px 10px; text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .3px; }
  tbody td { padding: 8px 10px; border-bottom: 1px solid #e3e3e3; }
  tbody tr:nth-child(even) td { background: #fafbfc; }
  .c { text-align: center; } .r { text-align: right; } .b { font-weight: 700; }
  .resumen { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; margin-top: 16px; }
  .nota { flex: 1; font-size: 11.5px; color: #666; padding: 10px 14px; background: #fafafa; border-radius: 6px; border: 1px dashed #ccc; }
  .nota b { color: #333; }
  .totales { width: 300px; }
  .totales .row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 13px; }
  .totales .row.desc { color: #1c7a3f; font-weight: 600; }
  .totales .row.total { font-size: 19px; font-weight: 800; color: #0b1c2c; padding: 8px 10px; margin-top: 6px; background: #eef6f8; border-top: 2px solid #0b1c2c; border-radius: 0 0 6px 6px; }
  .ahorro { margin-top: 8px; text-align: center; font-size: 12px; color: #1c7a3f; background: #eaf7ef; border-radius: 6px; padding: 6px; }
  .firma { margin-top: 60px; display: flex; gap: 50px; }
  .firma div { flex: 1; text-align: center; border-top: 1px solid #999; padding-top: 6px; font-size: 11.5px; color: #666; }
  .footer { margin-top: 26px; padding-top: 10px; border-top: 1px solid #ddd; display: flex; justify-content: space-between; font-size: 11px; color: #888; }
  @media print { body { padding: 10px 14px; } @page { margin: 12mm; } thead th, .doc .tipo, .box, .totales .row.total { -webkit-print-color-adjust: exact; print-color-adjust: exact; } tr { page-break-inside: avoid; } }
</style></head><body>
  <div class="header">
    <div>
      <h1>${Helpers.esc(empresa.nombre || 'Empresa')}</h1>
      <div class="empresa">${contacto}</div>
    </div>
    <div class="doc">
      <div class="tipo">COTIZACION</div>
      <div class="num">${Helpers.esc(numero)}</div>
      <div>Fecha: <b>${Helpers.fmtDateTime(cotizacion.fecha)}</b></div>
      <div>Valida hasta: <b>${Helpers.fmtDate(valida.toISOString())}</b></div>
    </div>
  </div>

  <div class="info">
    <div class="box">
      <div class="label">Cliente / Empresa</div>
      <div class="nombre">${Helpers.esc(cotizacion.cliente)}</div>
    </div>
    <div class="box">
      <div class="label">Atendido por</div>
      <div class="nombre" style="font-size:14px">${Helpers.esc(cotizacion.nombreUsuario || '')}</div>
      <div class="linea">${cotizacion.items.length} producto(s) · ${unidades} unidad(es)</div>
    </div>
  </div>

  <div class="titulo">Detalle de productos</div>
  <table>
    <thead><tr><th class="c" style="width:36px">#</th><th>Producto</th><th class="c" style="width:80px">Cantidad</th><th class="r" style="width:110px">Precio unit.</th><th class="r" style="width:120px">Importe</th></tr></thead>
    <tbody>${itemsHTML}</tbody>
  </table>

  <div class="resumen">
    <div class="nota">
      <b>Condiciones:</b><br>
      • Cotizacion valida por 3 dias (hasta el ${Helpers.fmtDate(valida.toISOString())}).<br>
      • Precios sujetos a disponibilidad de inventario.<br>
      ${pct > 0 ? `• Descuento del ${this._pctTxt(pct)}% por compras desde ${Helpers.fmt(desde)}.` : ''}
    </div>
    <div class="totales">
      <div class="row"><span>Subtotal</span><span>${Helpers.fmt(cotizacion.subtotal)}</span></div>
      ${cotizacion.descuento > 0 ? `<div class="row desc"><span>Descuento ${this._pctTxt(pct)}%</span><span>- ${Helpers.fmt(cotizacion.descuento)}</span></div>` : ''}
      <div class="row total"><span>TOTAL</span><span>${Helpers.fmt(cotizacion.total)}</span></div>
      ${cotizacion.descuento > 0 ? `<div class="ahorro">Con esta cotizacion ahorra <b>${Helpers.fmt(cotizacion.descuento)}</b></div>` : ''}
    </div>
  </div>

  <div class="firma"><div>Firma del cliente</div><div>Firma del vendedor</div></div>
  <div class="footer"><span>Generado el ${Helpers.fmtDateTime(new Date().toISOString())}</span><span>${Helpers.esc(empresa.nombre || '')}</span></div>
</body></html>`;
  },

  // Muestra la cotización terminada en pantalla (con botón Imprimir)
  printCotizacion(cotizacion) {
    this._docActual = cotizacion;
    Modal.open(`
      <div class="modal-head"><h3>Cotizacion ${Helpers.esc(this._numeroDe(cotizacion))}</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body" style="padding:0;background:#e9edf1">
        <iframe id="cotPreview" style="width:100%;height:68vh;border:0;background:#fff;display:block"></iframe>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cerrar</button>
        <button class="btn btn-teal" onclick="CotizacionModule.imprimirActual()">Imprimir</button>
      </div>`, true);
    const f = document.getElementById('cotPreview');
    if (f) f.srcdoc = this._documentoHTML(cotizacion);
  },

  imprimirActual() {
    const f = document.getElementById('cotPreview');
    if (!f || !f.contentWindow) return;
    f.contentWindow.focus();
    f.contentWindow.print();
  },

  // Ventana independiente (por si se necesita imprimir fuera del modal)
  _printVentana(cotizacion) {
    const html = this._documentoHTML(cotizacion);
    const win = window.open('', '_blank', 'width=800,height=700,scrollbars=yes');
    if (!win) { Toast.show('Activa las ventanas emergentes para imprimir.', 'warn'); return; }
    win.document.open(); win.document.write(html); win.document.close();
    win.onload = () => setTimeout(() => { win.focus(); win.print(); }, 280);
  },

  // =====================================================================
  // CANCELAR / VACIAR CARRITO
  // =====================================================================
  cancelarCotizacion() {
    if (!this.cart.length) return Toast.show('El carrito ya esta vacio.', 'warn');
    Modal.confirm('Vaciar carrito', 'Deseas vaciar el carrito de cotizacion?', () => {
      this.cart = [];
      this.clienteNombre = '';
      this.descuentoActivo = false;
      this.categoriaSeleccionada = null;
      document.getElementById('cotCliente').value = '';
      this.renderCart();
      this._actualizarDescuento();
      this.renderCategorias();
      this.renderProdList();
      Toast.show('Carrito vaciado.');
    });
  },

  // =====================================================================
  // HISTORIAL (LOCALSTORAGE)
  // =====================================================================
  _getHistorial() {
    try {
      const data = localStorage.getItem('mcs_cotizaciones');
      return data ? JSON.parse(data) : [];
    } catch { return []; }
  },

  _guardarHistorial(cotizacion) {
    const historial = this._getHistorial();
    historial.unshift(cotizacion);
    if (historial.length > 100) historial.length = 100;
    localStorage.setItem('mcs_cotizaciones', JSON.stringify(historial));
  },

  // =====================================================================
  // VER HISTORIAL
  // =====================================================================
  verHistorial() {
    const historial = this._getHistorial();
    if (!historial.length) {
      Toast.show('No hay cotizaciones guardadas.', 'warn');
      return;
    }

    Modal.open(`
      <div class="modal-head">
        <h3>Historial de cotizaciones</h3>
        <button class="modal-close" onclick="Modal.close()">✕</button>
      </div>
      <div class="modal-body" style="max-height:60vh;overflow-y:auto">
        ${historial.map(c => `
          <div style="border:1px solid var(--line);border-radius:8px;padding:12px 14px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <div>
              <div style="font-weight:600;font-size:13px">${Helpers.esc(c.cliente)} <span style="font-weight:500;color:var(--muted);font-size:11px">${Helpers.esc(CotizacionModule._numeroDe(c))}</span></div>
              <div style="font-size:11px;color:var(--muted)">${Helpers.fmtDateTime(c.fecha)} · ${c.items.length} producto(s)</div>
              ${c.descuento > 0 ? `<span style="font-size:11px;color:var(--ok)">Descuento ${CotizacionModule._pctTxt(c.descuentoPct !== undefined ? c.descuentoPct : 3)}% aplicado</span>` : ''}
            </div>
            <div style="display:flex;align-items:center;gap:10px">
              <div style="font-weight:700;font-size:16px;color:var(--navy)">${Helpers.fmt(c.total)}</div>
              <button class="btn btn-outline btn-sm" onclick="CotizacionModule.reimprimirCotizacion('${c.id}')">Imprimir</button>
              ${AuthService.tiene('cotizacion.eliminar') ? `<button class="btn btn-danger btn-sm" onclick="CotizacionModule.eliminarCotizacion('${c.id}')">Eliminar</button>` : ''}
            </div>
          </div>
        `).join('')}
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="CotizacionModule._exportarHistorial()">Exportar</button>
        ${AuthService.tiene('cotizacion.limpiar') ? `<button class="btn btn-danger" onclick="CotizacionModule._limpiarHistorial()">Limpiar todo</button>` : ''}
        <button class="btn btn-teal" onclick="Modal.close()">Cerrar</button>
      </div>
    `, true);
  },

  // =====================================================================
  // REIMPRIMIR COTIZACION
  // =====================================================================
  reimprimirCotizacion(id) {
    const historial = this._getHistorial();
    const c = historial.find(x => x.id === id);
    if (!c) return Toast.show('Cotizacion no encontrada.', 'err');
    this.printCotizacion(c);
  },

  // =====================================================================
  // ELIMINAR COTIZACION
  // =====================================================================
  eliminarCotizacion(id) {
    if (!AuthService.tiene('cotizacion.eliminar')) return Toast.show('No tienes permiso para eliminar cotizaciones.', 'err');
    Modal.confirm('Eliminar cotizacion', 'Deseas eliminar esta cotizacion?', () => {
      let historial = this._getHistorial();
      historial = historial.filter(x => x.id !== id);
      localStorage.setItem('mcs_cotizaciones', JSON.stringify(historial));
      Toast.show('Cotizacion eliminada.');
      this.verHistorial();
    });
  },

  // =====================================================================
  // EXPORTAR HISTORIAL
  // =====================================================================
  _exportarHistorial() {
    const historial = this._getHistorial();
    if (!historial.length) return Toast.show('No hay cotizaciones para exportar.', 'warn');

    let csv = 'Numero,Fecha,Cliente,Subtotal,Descuento,Total,Items\n';
    historial.forEach(c => {
      csv += `${CotizacionModule._numeroDe(c)},"${Helpers.fmtDateTime(c.fecha)}","${String(c.cliente).replace(/"/g, '""')}",${c.subtotal},${c.descuento},${c.total},${c.items.length}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cotizaciones_${Helpers.todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    Toast.show('Historial exportado.');
  },

  // =====================================================================
  // LIMPIAR HISTORIAL
  // =====================================================================
  _limpiarHistorial() {
    if (!AuthService.tiene('cotizacion.limpiar')) return Toast.show('No tienes permiso para limpiar el historial.', 'err');
    Modal.confirm('Limpiar historial', 'Eliminar TODAS las cotizaciones guardadas?', () => {
      localStorage.setItem('mcs_cotizaciones', JSON.stringify([]));
      Toast.show('Historial limpiado.');
      Modal.close();
    });
  },

  // =====================================================================
  // REFRESCAR VISTA (para sincronizar con productos)
  // =====================================================================
  refrescarVista() {
    this.renderCategorias();
    this.renderProdList();
    this.renderCart();
  }
};

window.CotizacionModule = CotizacionModule;
console.log('CotizacionModule cargado correctamente');