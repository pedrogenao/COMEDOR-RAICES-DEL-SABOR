/* =====================================================================
   MÓDULO: VENTAS - Templates HTML
   VERSIÓN MEJORADA - Con filtro por categorías
   ===================================================================== */

const VentasTemplates = {
  main() {
    const caja = CajaService.getEstado();
    const cajaAbierta = caja.abierta;
    const puedeAbrir = AuthService.puedeAbrirCaja();
    const puedeCerrar = AuthService.puedeCerrarCaja();
    const clientes = DB.get('clientes');

    return `
    <div class="caja-bar">
      <span style="font-size:13px;color:var(--muted)">${cajaAbierta ? ' Caja abierta' : ' Caja cerrada — '}<b style="color:${cajaAbierta ? 'var(--ok)' : 'var(--danger)'}">${cajaAbierta ? 'Puedes vender' : 'No puedes vender'}</b></span>
      ${!cajaAbierta && puedeAbrir ? '<button class="btn btn-teal btn-sm" onclick="CajaModule.abrirCaja()"> Abrir caja</button>' : ''}
      ${cajaAbierta && puedeCerrar ? '<button class="btn btn-danger btn-sm" onclick="CajaModule.cerrarCaja()"> Cerrar caja</button>' : ''}
      ${cajaAbierta && !puedeCerrar ? '<span style="font-size:11px;color:var(--muted)">No tienes permiso para cerrar caja</span>' : ''}
    </div>

    <div class="pos-grid">
      <div>
        <div class="panel">
          <div class="panel-head">
            <div><h3> Productos</h3><div class="desc">Toca un producto para añadirlo<span id="posDispInfo"></span></div></div>
            <div class="toolbar">
              ${AuthService.tiene('ventas.platosDelDia') ? '<button class="btn btn-outline btn-sm" onclick="PantallaModule.abrirPlatosDelDia()" title="Platos que se destacan en la pantalla del cliente">Platos del día</button>' : ''}
              <div class="search-box"><input id="posSearch" placeholder="Buscar producto…" oninput="VentasModule.renderProdList()"></div>
            </div>
          </div>

          <!-- CONTENEDOR DE CATEGORÍAS MEJORADO -->
          <div class="panel-body cat-bar">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
              <span style="font-size:11px;font-weight:600;color:var(--muted);text-transform:uppercase;letter-spacing:0.4px"> Categorías</span>
            </div>
            <div class="categoria-container" id="categoriaContainer"></div>
          </div>
          <div class="panel-body"><div class="prod-list" id="posProdList"></div></div>
        </div>
      </div>

      <div class="cart-panel">
        <div class="panel">
          <div class="panel-head"><h3> Carrito</h3></div>
          <div class="panel-body">
            <div class="field" style="margin-bottom:12px">
              <label>Cliente</label>
              <select id="posCliente" onchange="VentasModule.cartClienteId=this.value||null">
                <option value="">CLIENTE Al CONTADO</option>
                ${clientes.map(c => `<option value="${c.id}">${Helpers.esc(c.nombre)}</option>`).join('')}
              </select>
            </div>
            <div class="cart-list" id="cartList"></div>
            <div class="totals-box" id="totalsBox"></div>
            <label class="delivery-opt ${VentasModule.delivery ? 'on' : ''}" for="posDelivery">
              <input type="checkbox" id="posDelivery" ${VentasModule.delivery ? 'checked' : ''} onchange="this.parentNode.classList.toggle('on', this.checked); VentasModule.setDelivery(this.checked)">
              <span class="delivery-t"><b>Pedido con delivery</b><small>${VentasModule._precioDelivery() > 0 ? 'Se suma ' + Helpers.fmt(VentasModule._precioDelivery()) + ' a la factura' : 'Sin precio configurado (Configuración)'}</small></span>
            </label>
            <label style="font-size:12px;font-weight:600;color:var(--navy2);display:block;margin-bottom:7px">Método de pago</label>
            <div class="pay-methods" id="payMethods">
              ${['efectivo', 'tarjeta', 'transferencia', 'credito'].map(m => `<div class="pay-btn ${VentasModule.payMethod === m ? 'sel' : ''}" data-m="${m}" onclick="VentasModule.setPay('${m}')">${Helpers.payIcon(m)} ${Helpers.cap(m)}</div>`).join('')}
            </div>
            ${VentasModule.payMethod === 'efectivo' ? `
            <div class="payment-input">
              <input type="number" id="pagoCon" placeholder="Pago con…" oninput="VentasModule.calcularVuelto()" value="${VentasModule.pagoCon || ''}">
              <input type="text" id="vueltoDisplay" placeholder="Vuelto" readonly style="background:#f8fafc">
            </div>` : ''}
            <button class="btn btn-teal btn-block" style="margin-bottom:8px" onclick="VentasModule.finalizarVenta()" ${!cajaAbierta ? 'disabled' : ''}> Cobrar y facturar</button>
            <div class="grid-2 tight">
              <button class="btn btn-outline btn-sm" onclick="VentasModule.abrirCalculadora()"> Calculadora</button>
              <button class="btn btn-outline btn-sm" onclick="VentasModule.abrirContarBilletes()"> Contar billetes</button>
            </div>
            <div class="grid-2 tight">
              <button class="btn btn-outline btn-sm" onclick="VentasModule.ponerEnEspera()"> En espera</button>
              <button class="btn btn-outline btn-sm" onclick="VentasModule.verEnEspera()"> En espera (${(DB.get('enEspera')||[]).length})</button>
            </div>
            <button class="btn btn-outline btn-sm btn-block" onclick="VentasModule.cancelarVenta()"> Vaciar carrito</button>
          </div>
        </div>
      </div>
    </div>`;
  }
};