/* =====================================================================
   MÓDULO: PANTALLA DE CLIENTES
   Monitor para el cliente (usuario con rol «Pantalla de cliente», p. ej. «anuncion»).

   Qué muestra:
     · MENÚ      → cinta de precios en movimiento, «Plato top del día» y todos los
                   platos con su precio, ordenados por categoría.
     · VENTA     → cuando el cajero toca una categoría o agrega platos: los platos de
                   esa categoría, el pedido del cliente, el total, con cuánto paga
                   y la DEVUELTA.
     · GRACIAS   → al guardar la venta: resumen unos segundos y vuelve al MENÚ
                   (con el plato top del día actualizado).

   Cómo se enteran los dos equipos:
     El cajero publica su estado en la colección «pantallaCliente» (Supabase) y,
     si el monitor está abierto en el mismo navegador, también por BroadcastChannel
     (instantáneo). El monitor solo LEE; nunca cobra ni modifica ventas.
   ===================================================================== */

const PantallaModule = {
  // ── lado del monitor ────────────────────────────────────────────────
  _bc: null,
  _reloj: null,
  _graciasMs: 9000,          // cuánto se ve la pantalla de «Gracias»
  _visto: { ts: 0, desde: 0 },
  _firmaCuerpo: '',
  _firmaCinta: '',
  _topCache: { clave: '', valor: null },
  _wl: null,

  // ── lado del cajero ─────────────────────────────────────────────────
  _pubTimer: null,
  _ultimoEstado: '',
  _ultimoGracias: 0,

  // =====================================================================
  //  CAJERO → publicar lo que debe ver el cliente
  // =====================================================================
  _escribir(estado) {
    const dato = Object.assign({ ts: Date.now() }, estado);
    try { DB.save('pantallaCliente', dato); } catch (e) { console.warn('[Pantalla]', e.message); }
    this._ultimoEstado = dato.estado;
    try {
      if (!this._bc && 'BroadcastChannel' in window) this._bc = new BroadcastChannel('mcs_pantalla');
      if (this._bc) this._bc.postMessage(dato);
    } catch (e) { /* ignorar */ }
  },

  // Lee el carrito del punto de venta y lo publica (con una pausa corta para no escribir por cada tecla)
  sync() {
    if (typeof AuthService === 'undefined' || !AuthService.session() || App.esPantalla()) return;
    if (this._pubTimer) clearTimeout(this._pubTimer);
    this._pubTimer = setTimeout(() => this._publicarVenta(), 180);
  },

  _publicarVenta() {
    this._pubTimer = null;
    if (Router.currentRoute !== 'ventas') return;
    const cart = VentasModule.cart || [];
    const catId = VentasModule.categoriaSeleccionada || null;

    // Recién guardada una venta: no pisar el «Gracias» con el menú vacío
    const enGracias = this._ultimoEstado === 'gracias' && (Date.now() - this._ultimoGracias) < this._graciasMs;
    if (!cart.length && !catId && enGracias) return;

    if (!cart.length && !catId) return this._escribir({ estado: 'menu' });

    const total = cart.reduce((a, c) => a + c.precio * c.cantidad, 0);
    const metodo = VentasModule.payMethod || 'efectivo';
    const pago = metodo === 'efectivo' ? (parseFloat(document.getElementById('pagoCon')?.value) || 0) : 0;
    this._escribir({
      estado: 'venta',
      categoriaId: catId,
      items: cart.map(c => ({ id: c.productoId, nombre: c.nombre, precio: c.precio, cantidad: c.cantidad })),
      total,
      metodo,
      pagoCon: pago,
      vuelto: (total > 0 && pago >= total) ? pago - total : 0,
      falta: (total > 0 && pago > 0 && pago < total) ? total - pago : 0
    });
  },

  publicarMenu() {
    if (typeof AuthService === 'undefined' || !AuthService.session() || App.esPantalla()) return;
    if (this._pubTimer) { clearTimeout(this._pubTimer); this._pubTimer = null; }
    this._escribir({ estado: 'menu' });
  },

  // Venta guardada: el cliente ve su resumen y enseguida vuelve al menú
  publicarGracias(factura) {
    if (!factura || App.esPantalla()) return;
    if (this._pubTimer) { clearTimeout(this._pubTimer); this._pubTimer = null; }
    this._ultimoGracias = Date.now();
    this._escribir({
      estado: 'gracias',
      numero: factura.numero,
      items: (factura.items || []).map(i => ({ id: i.productoId, nombre: i.nombre, precio: i.precio, cantidad: i.cantidad })),
      total: factura.total,
      metodo: factura.metodo,
      pagoCon: factura.pagoCon || 0,
      vuelto: factura.vuelto || 0
    });
    // Pasado el «Gracias», el estado guardado vuelve a «menú» (así un monitor que se recargue no repite el aviso)
    const marca = this._ultimoGracias;
    setTimeout(() => {
      if (this._ultimoEstado === 'gracias' && this._ultimoGracias === marca) this._escribir({ estado: 'menu' });
    }, this._graciasMs + 600);
  },

  // =====================================================================
  //  MONITOR → pantalla
  // =====================================================================
  render() {
    const empresa = (DB.get('empresa') || {});
    const nombre = (empresa.nombre || 'Nuestro comedor').trim();
    const logo = empresa.logo || '';
    const marca = logo
      ? `<img src="${Helpers.esc(logo)}" alt="" class="pc-logo-img">`
      : `<span class="pc-logo-txt">${Helpers.esc(nombre.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'RS')}</span>`;
    return `
    <div class="pc-screen" id="pcScreen">
      <header class="pc-head">
        <div class="pc-brand">
          <div class="pc-logo">${marca}</div>
          <div class="pc-brand-txt"><b>${Helpers.esc(nombre)}</b><span>Menú y precios</span></div>
        </div>
        <div class="pc-head-right">
          <div class="pc-clock" id="pcClock"></div>
          <div class="pc-tools">
            <button type="button" class="pc-tool" onclick="PantallaModule.pantallaCompleta()" title="Pantalla completa" aria-label="Pantalla completa">⛶</button>
            ${App.esPantalla() ? `<button type="button" class="pc-tool" onclick="App.logout()" title="Cerrar sesión" aria-label="Cerrar sesión">⏻</button>` : ''}
          </div>
        </div>
      </header>
      <div class="pc-ribbon" id="pcRibbon" aria-label="Precios de los platos"></div>
      <main class="pc-body" id="pcBody"></main>
    </div>`;
  },

  init() {
    this._firmaCuerpo = '';
    this._firmaCinta = '';
    this._visto = { ts: 0, desde: 0 };
    this._conectarCanal();
    this._iniciarReloj();
    this._mantenerEncendida();
    this.actualizar();
  },

  _conectarCanal() {
    if (this._bcRx || !('BroadcastChannel' in window)) return;
    try {
      this._bcRx = new BroadcastChannel('mcs_pantalla');
      this._bcRx.onmessage = (ev) => {
        if (Router.currentRoute !== 'pantalla' || !ev.data || !ev.data.estado) return;
        DB.collections.pantallaCliente = ev.data;      // instantáneo; Supabase confirma después
        this.actualizar();
      };
    } catch (e) { /* ignorar */ }
  },

  _iniciarReloj() {
    if (this._reloj) clearInterval(this._reloj);
    const tick = () => {
      if (Router.currentRoute !== 'pantalla' || !document.getElementById('pcScreen')) {
        clearInterval(this._reloj); this._reloj = null; return;
      }
      const c = document.getElementById('pcClock');
      if (c) {
        const d = new Date();
        c.innerHTML = `<b>${d.toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })}</b>` +
          `<span>${(f => f.charAt(0).toUpperCase() + f.slice(1))(d.toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long' }))}</span>`;
      }
      // «Gracias» vencido → volver al menú (se revisa cada segundo); lo demás, cada 15 s
      const est = DB.get('pantallaCliente') || {};
      this._n = (this._n || 0) + 1;
      if (est.estado === 'gracias' || this._n % 15 === 0) this.actualizar();
    };
    tick();
    this._reloj = setInterval(tick, 1000);
  },

  async _mantenerEncendida() {
    try {
      if ('wakeLock' in navigator && !this._wl) {
        this._wl = await navigator.wakeLock.request('screen');
        this._wl.addEventListener('release', () => { this._wl = null; });
        if (!this._wlVis) {
          this._wlVis = true;
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && Router.currentRoute === 'pantalla') this._mantenerEncendida();
          });
        }
      }
    } catch (e) { /* no disponible: ignorar */ }
  },

  pantallaCompleta() {
    const el = document.documentElement;
    if (document.fullscreenElement) { document.exitFullscreen && document.exitFullscreen(); return; }
    if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
  },

  // ── datos ────────────────────────────────────────────────────────────
  _productosActivos() {
    return (DB.get('productos') || []).filter(p => p && p.activo !== false && p.nombre && Number(p.precio) >= 0);
  },

  _categorias() { return DB.get('categorias') || []; },

  // Precio limpio: sin ",00" cuando es entero
  _precio(n) {
    const v = Number(n) || 0;
    return 'RD$ ' + v.toLocaleString('es-DO', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  },

  // Los 3 platos más vendidos HOY (sin contar bebidas ni facturas anuladas).
  // No se muestran cantidades. Si aún hay menos de 3 con ventas, se completa con
  // los «Platos del día» de la casa; sin ventas, se muestran solo esos.
  topDelDia() {
    const hoy = Helpers.todayLocalISO();
    const facturas = DB.get('facturas') || [];
    const prods = this._productosActivos();
    const clave = hoy + '|' + facturas.length + '|' + (facturas.length ? facturas[facturas.length - 1].id : 0) + '|' + prods.length;
    if (this._topCache.clave === clave) return this._topCache.valor;

    const porId = new Map(prods.map(p => [p.id, p]));
    const cuenta = new Map();
    facturas.forEach(f => {
      if (!f || f.anulada || f.estado === 'anulada') return;
      if (Helpers.localDateOf(f.fecha) !== hoy) return;
      (f.items || []).forEach(it => {
        const p = porId.get(it.productoId);
        if (!p || /bebida/i.test(p.categoria || '')) return;
        const c = cuenta.get(p.id) || { p, n: 0, monto: 0 };
        c.n += Number(it.cantidad) || 0;
        c.monto += Number(it.subtotal) || (Number(it.precio) || 0) * (Number(it.cantidad) || 0);
        cuenta.set(p.id, c);
      });
    });

    const orden = [...cuenta.values()].filter(c => c.n > 0)
      .sort((a, b) => b.n - a.n || b.monto - a.monto || String(a.p.nombre).localeCompare(String(b.p.nombre), 'es'));
    const lista = orden.slice(0, 3).map(c => c.p);
    const hayVentas = lista.length > 0;
    if (lista.length < 3) {
      prods.filter(p => /plato del d[ií]a/i.test(p.categoria || '') && !lista.some(x => x.id === p.id))
        .slice(0, 3 - lista.length).forEach(p => lista.push(p));
    }
    const valor = lista.length ? { lista, etiqueta: hayVentas ? 'Top 3 del día' : 'Platos del día' } : null;
    this._topCache = { clave, valor };
    return valor;
  },

  // ── actualización por partes ────────────────────────────────────────
  actualizar() {
    const cuerpo = document.getElementById('pcBody');
    if (!cuerpo) return;

    this._pintarCinta();

    let est = DB.get('pantallaCliente') || { estado: 'menu' };
    // Marca cuándo se vio por primera vez este estado (para el tiempo del «Gracias»)
    if (est.ts !== this._visto.ts) this._visto = { ts: est.ts, desde: Date.now() };
    const edad = Date.now() - (Number(est.ts) || 0);
    if (est.estado === 'gracias' && (Date.now() - this._visto.desde > this._graciasMs || edad > 300000)) est = { estado: 'menu' };
    // Un pedido abandonado (el cajero cerró el navegador) no se queda en pantalla para siempre
    else if (est.estado === 'venta' && edad > 1800000) est = { estado: 'menu' };

    const top = this.topDelDia();
    const firma = JSON.stringify([est, top ? top.lista.map(p => p.id) : 0,
      this._productosActivos().map(p => [p.id, p.nombre, p.precio, p.categoria]),
      this._categorias().map(c => [c.id, c.nombre, c.color, c.icono])]);
    if (firma === this._firmaCuerpo) return;
    this._firmaCuerpo = firma;

    const vista = est.estado === 'venta' ? this._vistaVenta(est)
      : est.estado === 'gracias' ? this._vistaGracias(est)
      : this._vistaMenu(top);
    cuerpo.className = 'pc-body pc-' + (est.estado === 'venta' ? 'venta' : est.estado === 'gracias' ? 'gracias' : 'menu');
    cuerpo.innerHTML = vista;
    this._ajustarMovimiento();
  },

  // Velocidad constante (px/seg) sin importar cuántos platos haya; quieta si todo cabe.
  _ajustarMovimiento() {
    const caja = document.getElementById('pcVScroll');
    const pista = document.getElementById('pcVTrack');
    if (!caja || !pista) return;
    const set = pista.querySelector('.pc-vset');
    const alto = set ? set.offsetHeight : 0;
    if (!alto || alto <= caja.clientHeight + 4) {
      caja.classList.add('quieto');
      pista.style.animation = 'none';
      return;
    }
    caja.classList.remove('quieto');
    pista.style.setProperty('--pc-vdist', alto + 'px');
    pista.style.animation = '';
    pista.style.animationDuration = Math.max(25, Math.round(alto / 35)) + 's';
    if (!this._resizeVis) {
      this._resizeVis = true;
      window.addEventListener('resize', () => {
        if (Router.currentRoute === 'pantalla') this._ajustarMovimiento();
      });
    }
  },

  // ── cinta de precios (se mueve sola) ────────────────────────────────
  _pintarCinta() {
    const el = document.getElementById('pcRibbon');
    if (!el) return;
    const cats = this._categorias();
    const prods = this._productosActivos()
      .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
    const firma = JSON.stringify(prods.map(p => [p.id, p.nombre, p.precio]));
    if (firma === this._firmaCinta) return;
    this._firmaCinta = firma;

    if (!prods.length) {
      el.innerHTML = `<div class="pc-ribbon-empty">Pronto verá aquí nuestros platos y precios</div>`;
      return;
    }
    const item = (p) => {
      const cat = cats.find(c => c.nombre === p.categoria);
      return `<span class="pc-rib-item"><i class="pc-rib-dot" style="background:${Helpers.esc((cat && cat.color) || '#f59e0b')}"></i>` +
        `<span class="pc-rib-name">${Helpers.esc(p.nombre)}</span><b class="pc-rib-price">${this._precio(p.precio)}</b></span>`;
    };
    const tira = prods.map(item).join('');
    // La tira se repite dos veces para que el movimiento no tenga saltos
    const segundos = Math.max(28, prods.length * 4);
    el.innerHTML = `<div class="pc-rib-track" style="animation-duration:${segundos}s"><div class="pc-rib-set">${tira}</div><div class="pc-rib-set" aria-hidden="true">${tira}</div></div>`;
  },

  // ── MENÚ ─────────────────────────────────────────────────────────────
  _vistaMenu(top) {
    const prods = this._productosActivos();
    const cats = this._categorias();
    if (!prods.length) {
      return `<div class="pc-vacio"><h2>Estamos preparando el menú</h2><p>Muy pronto verá aquí nuestros platos y precios.</p></div>`;
    }

    const hero = top ? `
      <section class="pc-top" aria-label="${Helpers.esc(top.etiqueta)}">
        <div class="pc-top-badge">${Helpers.esc(top.etiqueta)}</div>
        <div class="pc-top-list">
          ${top.lista.map((p, i) => `
          <div class="pc-top-item r${i + 1}">
            <span class="pc-top-rank">${i + 1}</span>
            <span class="pc-top-name">${Helpers.esc(p.nombre)}</span>
            <span class="pc-top-price">${this._precio(p.precio)}</span>
          </div>`).join('')}
        </div>
      </section>` : '';

    // Categorías en el orden definido; al final las que no existan en la lista
    const nombres = new Set(cats.map(c => c.nombre));
    const grupos = cats.map(c => ({ cat: c, lista: prods.filter(p => p.categoria === c.nombre) }));
    const sueltos = prods.filter(p => !nombres.has(p.categoria));
    if (sueltos.length) grupos.push({ cat: { nombre: 'Otros', color: '#64758a' }, lista: sueltos });

    const tarjetas = grupos.filter(g => g.lista.length).map(g => {
      const lista = g.lista.slice().sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
      const esTop = (p) => top && top.lista.some(t => t.id === p.id);
      return `
      <section class="pc-cat" style="--cat:${Helpers.esc(g.cat.color || '#1f8a9e')}">
        <h3>${Helpers.esc(g.cat.nombre)}</h3>
        <ul>
          ${lista.map(p => `<li${esTop(p) ? ' class="es-top"' : ''}>
            <span class="n">${Helpers.esc(p.nombre)}</span><span class="dots"></span><b>${this._precio(p.precio)}</b>
          </li>`).join('')}
        </ul>
      </section>`;
    }).join('');

    // Las categorías suben solas (como la cinta de precios, pero en vertical).
    // La lista se repite dos veces para que el movimiento no tenga saltos;
    // _ajustarMovimiento() la deja quieta si cabe completa en pantalla.
    return `${hero}
      <div class="pc-vscroll" id="pcVScroll" aria-label="Menú por categorías">
        <div class="pc-vtrack" id="pcVTrack">
          <div class="pc-vset"><div class="pc-menu-grid">${tarjetas}</div></div>
          <div class="pc-vset pc-vclone" aria-hidden="true"><div class="pc-menu-grid">${tarjetas}</div></div>
        </div>
      </div>`;
  },

  // ── VENTA (categoría + pedido + total + devuelta) ───────────────────
  _vistaVenta(est) {
    const items = est.items || [];
    const cats = this._categorias();
    const cat = est.categoriaId ? cats.find(c => c.id === est.categoriaId) : null;
    const prods = this._productosActivos();
    const enPedido = new Map(items.map(i => [i.id, i.cantidad]));

    let lista = prods;
    if (cat) lista = prods.filter(p => p.categoria === cat.nombre);
    lista = lista.slice().sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));

    const izq = `
      <section class="pc-panel pc-platos" style="--cat:${Helpers.esc((cat && cat.color) || '#1f8a9e')}">
        <div class="pc-panel-head">
          <div><h2>${Helpers.esc(cat ? cat.nombre : 'Nuestro menú')}</h2><p>${lista.length} ${lista.length === 1 ? 'opción' : 'opciones'} disponibles</p></div>
        </div>
        <div class="pc-platos-grid">
          ${lista.length ? lista.map(p => {
            const q = enPedido.get(p.id);
            return `<div class="pc-plato${q ? ' sel' : ''}">
              ${q ? `<span class="pc-qty">${q}</span>` : ''}
              <div class="pc-plato-name">${Helpers.esc(p.nombre)}</div>
              <div class="pc-plato-price">${this._precio(p.precio)}</div>
            </div>`;
          }).join('') : `<div class="pc-sin-platos">No hay platos en esta categoría.</div>`}
        </div>
      </section>`;

    const metodo = est.metodo || 'efectivo';
    const etqMetodo = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia', credito: 'Crédito' }[metodo] || metodo;
    const total = Number(est.total) || 0;
    let pago = '';
    if (items.length) {
      if (metodo === 'efectivo') {
        pago = `
          <div class="pc-pay-row"><span>Paga con</span><b>${est.pagoCon > 0 ? Helpers.fmt(est.pagoCon) : '—'}</b></div>
          ${est.falta > 0
            ? `<div class="pc-vuelta falta"><span>Falta</span><b>${Helpers.fmt(est.falta)}</b></div>`
            : `<div class="pc-vuelta ${est.pagoCon > 0 ? 'ok' : 'espera'}"><span>Su devuelta</span><b>${est.pagoCon > 0 ? Helpers.fmt(est.vuelto) : '—'}</b></div>`}`;
      } else {
        pago = `<div class="pc-pay-row"><span>Forma de pago</span><b>${Helpers.esc(etqMetodo)}</b></div>`;
      }
    }

    const der = `
      <aside class="pc-panel pc-ticket" aria-label="Su pedido">
        <div class="pc-panel-head"><div><h2>Su pedido</h2><p>${items.reduce((a, i) => a + i.cantidad, 0)} ${items.reduce((a, i) => a + i.cantidad, 0) === 1 ? 'plato' : 'platos'}</p></div></div>
        <div class="pc-ticket-list">
          ${items.length ? items.map(i => `
            <div class="pc-line">
              <span class="q">${i.cantidad}</span>
              <span class="d"><b>${Helpers.esc(i.nombre)}</b><small>${this._precio(i.precio)} c/u</small></span>
              <span class="s">${this._precio(i.precio * i.cantidad)}</span>
            </div>`).join('') : `<div class="pc-ticket-vacio">Elija sus platos.<br><small>Aquí verá su pedido y su cuenta.</small></div>`}
        </div>
        <div class="pc-ticket-foot">
          <div class="pc-total"><span>Total a pagar</span><b>${Helpers.fmt(total)}</b></div>
          ${pago}
        </div>
      </aside>`;

    return `<div class="pc-venta-grid">${izq}${der}</div>`;
  },

  // ── GRACIAS ──────────────────────────────────────────────────────────
  _vistaGracias(est) {
    const items = est.items || [];
    const cambio = est.metodo === 'efectivo' && est.pagoCon > 0;
    return `
      <div class="pc-gracias">
        <div class="pc-check">✓</div>
        <h2>¡Gracias por su compra!</h2>
        <p>Su venta fue registrada${est.numero ? ' · <b>' + Helpers.esc(est.numero) + '</b>' : ''}</p>
        <div class="pc-gracias-card">
          <div class="pc-gracias-items">
            ${items.slice(0, 8).map(i => `<div><span>${i.cantidad} × ${Helpers.esc(i.nombre)}</span><b>${this._precio(i.precio * i.cantidad)}</b></div>`).join('')}
            ${items.length > 8 ? `<div class="mas"><span>y ${items.length - 8} más…</span></div>` : ''}
          </div>
          <div class="pc-pay-row big"><span>Total</span><b>${Helpers.fmt(est.total)}</b></div>
          ${cambio ? `
            <div class="pc-pay-row"><span>Pagó con</span><b>${Helpers.fmt(est.pagoCon)}</b></div>
            <div class="pc-vuelta ok"><span>Su devuelta</span><b>${Helpers.fmt(est.vuelto)}</b></div>` : ''}
        </div>
        <p class="pc-vuelva">Que lo disfrute · ¡Vuelva pronto!</p>
      </div>`;
  }
};

window.PantallaModule = PantallaModule;
