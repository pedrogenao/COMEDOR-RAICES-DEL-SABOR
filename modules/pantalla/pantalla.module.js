/* =====================================================================
   MÓDULO: PANTALLA DE CLIENTES
   Monitor para el cliente (usuario con rol «Pantalla de cliente», p. ej. «anuncion»).

   Qué muestra:
     · MENÚ      → cinta de precios en movimiento, «Top 3 del día» y todas las
                   categorías con sus platos subiendo en vertical.
     · PLATOS DEL DÍA → si el cajero eligió platos del día, pasan resaltados en una
                   cinta vertical (de abajo hacia arriba); cuando ya pasó el último,
                   sigue el menú normal y después vuelven a pasar, en ciclo.
                   (Si el cajero toca una categoría o vende, SIEMPRE manda la venta.)
     · VENTA     → cuando el cajero toca una categoría o agrega platos: los platos de
                   esa categoría, el pedido del cliente, el total, con cuánto paga
                   y la DEVUELTA.
     · GRACIAS   → al guardar la venta: resumen unos segundos y vuelve al MENÚ
                   (con el top 3 actualizado).

   Cómo se enteran los dos equipos:
     Todo se actualiza solo (tiempo real + revisión cada 5 s); nunca hay que refrescar.
     La sesión del monitor no se cierra: solo con el botón de apagado de esta pantalla.
     El cajero publica su estado en la colección «pantallaCliente» (Supabase) y,
     si el monitor está abierto en el mismo navegador, también por BroadcastChannel
     (instantáneo). El monitor solo LEE; nunca cobra ni modifica ventas.
   ===================================================================== */

const PantallaModule = {
  // ── lado del monitor ────────────────────────────────────────────────
  _bc: null,
  _reloj: null,
  _graciasMs: 9000,          // cuánto se ve la pantalla de «Gracias»
  _menuMs: 120000,           // tiempo de menú normal entre una pasada de platos del día y la siguiente
  _velPlatos: 60,            // velocidad de la cinta de platos del día (px por segundo)
  _fase: 'menu', _faseTs: 0, _selloFase: '',
  _modoVisto: null,
  _firmaMarca: '',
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

    const delivery = VentasModule._montoDelivery();
    const total = cart.reduce((a, c) => a + c.precio * c.cantidad, 0) + delivery;
    const metodo = VentasModule.payMethod || 'efectivo';
    const pago = metodo === 'efectivo' ? (parseFloat(document.getElementById('pagoCon')?.value) || 0) : 0;
    this._escribir({
      estado: 'venta',
      categoriaId: catId,
      items: cart.map(c => ({ id: c.productoId, nombre: c.nombre, precio: c.precio, cantidad: c.cantidad })),
      total,
      delivery,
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
      delivery: factura.delivery || 0,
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
    const marca = this._marcaHtml(empresa);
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
            ${App.esPantalla() ? `<button type="button" class="pc-tool" onclick="PantallaModule.cerrarSesion()" title="Cerrar sesión" aria-label="Cerrar sesión">⏻</button>` : ''}
          </div>
        </div>
      </header>
      <div class="pc-ribbon" id="pcRibbon" aria-label="Precios de los platos"></div>
      <main class="pc-body" id="pcBody"></main>
    </div>`;
  },

  _marcaHtml(empresa) {
    const nombre = ((empresa && empresa.nombre) || 'Nuestro comedor').trim();
    const logo = (empresa && empresa.logo) || '';
    return logo
      ? `<img src="${Helpers.esc(logo)}" alt="" class="pc-logo-img">`
      : `<span class="pc-logo-txt">${Helpers.esc(nombre.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'RS')}</span>`;
  },

  // Nombre y logo se actualizan solos si el administrador los cambia
  _pintarMarca() {
    const e = DB.get('empresa') || {};
    const firma = (e.nombre || '') + '|' + (e.logo || '').length;
    if (firma === this._firmaMarca) return;
    this._firmaMarca = firma;
    const lg = document.querySelector('.pc-logo');
    const nb = document.querySelector('.pc-brand-txt b');
    if (lg) lg.innerHTML = this._marcaHtml(e);
    if (nb) nb.textContent = (e.nombre || 'Nuestro comedor').trim();
  },

  // La sesión del monitor solo termina aquí, a propósito (pide confirmación por si se toca sin querer)
  cerrarSesion() {
    if (!confirm('¿Cerrar la sesión de esta pantalla?\nTendrá que iniciar sesión de nuevo para volver a mostrar el menú.')) return;
    App.logout();
  },

  init() {
    this._firmaCuerpo = '';
    this._firmaMarca = '';
    this._modoVisto = null;
    this._firmaCinta = '';
    this._visto = { ts: 0, desde: 0 };
    this._conectarCanal();
    if (!this._enlaces) {
      this._enlaces = true;
      const ya = () => { if (Router.currentRoute === 'pantalla') this._vigilarDatos(); };
      window.addEventListener('online', ya);
      window.addEventListener('focus', ya);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ya(); });
    }
    this._iniciarReloj();
    this._mantenerEncendida();
    this.actualizar();
  },

  _conectarCanal() {
    if (this._bcRx || !('BroadcastChannel' in window)) return;
    try {
      this._bcRx = new BroadcastChannel('mcs_pantalla');
      this._bcRx.onmessage = (ev) => {
        if (Router.currentRoute !== 'pantalla' || !ev.data) return;
        if (ev.data.platosDelDia) {                     // el cajero cambió los platos del día
          DB.collections.platosDelDia = ev.data.platosDelDia;
          this._topCache = { clave: '', valor: null };
          this.actualizar();
          return;
        }
        if (!ev.data.estado) return;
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
      // Cambio entre «platos del día» y menú normal (solo si no hay una venta en curso)
      const enMenu = est.estado !== 'venta' && est.estado !== 'gracias';
      if (est.estado === 'gracias' || this._n % 15 === 0 || (enMenu && this._modoMenu() !== this._modoVisto)) this.actualizar();
      // TIEMPO REAL: además del canal en vivo, cada 5 s se comparan los cambios con el servidor,
      // aunque la ventana esté tapada. Así el monitor nunca necesita recargarse.
      if (this._n % 5 === 0) this._vigilarDatos();
    };
    tick();
    this._reloj = setInterval(tick, 1000);
  },

  _vigilarDatos() {
    try {
      if (!DB._ready) return;
      if (!DB._channel) DB._suscribirRealtime(); else DB._asegurarCanal();
      DB.resync();
    } catch (e) { /* ignorar */ }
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

  // ── PLATOS DEL DÍA (los elige el cajero; valen solo para hoy) ─────────
  _cfgPlatosDia() {
    const c = DB.get('platosDelDia');
    if (!c || !Array.isArray(c.ids) || !c.ids.length || c.fecha !== Helpers.todayLocalISO()) return null;
    return c;
  },

  _platosDelDia() {
    const c = this._cfgPlatosDia();
    if (!c) return [];
    const ids = new Set(c.ids);
    return this._productosActivos().filter(p => ids.has(p.id))
      .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
  },

  // 'platos' = cinta vertical de platos del día · 'menu' = menú normal.
  // «platos» dura hasta que pasa el ÚLTIMO plato (lo avisa la animación); luego viene el menú
  // normal durante _menuMs y vuelve a pasar. Al guardar una selección nueva arranca de inmediato.
  _modoMenu() {
    const c = this._cfgPlatosDia();
    if (!c || !this._platosDelDia().length) { this._fase = 'menu'; this._selloFase = ''; return 'menu'; }
    const sello = (c.desde || 0) + '|' + c.ids.join(',');
    const ahora = Date.now();
    if (this._selloFase !== sello) { this._selloFase = sello; this._fase = 'platos'; this._faseTs = ahora; }
    else if (this._fase === 'menu' && ahora - this._faseTs > this._menuMs) { this._fase = 'platos'; this._faseTs = ahora; }
    else if (this._fase === 'platos' && ahora - this._faseTs > 20 * 60000) { this._fase = 'menu'; this._faseTs = ahora; } // seguro
    return this._fase;
  },

  _terminarPasada() {
    if (this._fase !== 'platos') return;
    this._fase = 'menu';
    this._faseTs = Date.now();
    this.actualizar();
  },

  // Mide la cinta y la arranca; al salir el último plato termina la pasada.
  _ajustarPlatos() {
    const caja = document.getElementById('pcSpotScroll');
    const pista = document.getElementById('pcSpotTrack');
    if (!caja || !pista) return;
    const alto = caja.clientHeight, largo = pista.offsetHeight;
    const seg = Math.max(10, Math.round((alto + largo) / this._velPlatos));
    pista.style.setProperty('--sp-desde', alto + 'px');
    pista.style.setProperty('--sp-hasta', (-largo) + 'px');
    pista.style.animationDuration = seg + 's';
    const fin = () => { if (this._pasadaId === marca) { this._pasadaId = 0; this._terminarPasada(); } };
    const marca = this._pasadaId = Date.now() + Math.random();
    pista.addEventListener('animationend', fin, { once: true });
    setTimeout(fin, seg * 1000 + 1500);          // respaldo (por si la animación está desactivada)
  },

  // Los 3 platos más vendidos HOY (sin contar bebidas ni facturas anuladas).
  // No se muestran cantidades. Si aún hay menos de 3 con ventas, se completa con
  // los platos del día (los elegidos y, si no hay, la categoría «Plato del día»).
  topDelDia() {
    const hoy = Helpers.todayLocalISO();
    const facturas = DB.get('facturas') || [];
    const prods = this._productosActivos();
    const cfg = this._cfgPlatosDia();
    const clave = hoy + '|' + facturas.length + '|' + ((DB._updatedAt && DB._updatedAt.facturas) || '') + '|' + prods.length +
      '|' + (cfg ? cfg.ids.join(',') : '');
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
      const sug = this._platosDelDia();
      const base = sug.length ? sug : prods.filter(p => /plato del d[ií]a/i.test(p.categoria || ''));
      base.filter(p => !lista.some(x => x.id === p.id)).slice(0, 3 - lista.length).forEach(p => lista.push(p));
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
    this._pintarMarca();

    let est = DB.get('pantallaCliente') || { estado: 'menu' };
    // Marca cuándo se vio por primera vez este estado (para el tiempo del «Gracias»)
    if (est.ts !== this._visto.ts) this._visto = { ts: est.ts, desde: Date.now() };
    const edad = Date.now() - (Number(est.ts) || 0);
    if (est.estado === 'gracias' && (Date.now() - this._visto.desde > this._graciasMs || edad > 300000)) est = { estado: 'menu' };
    // Un pedido abandonado (el cajero cerró el navegador) no se queda en pantalla para siempre
    else if (est.estado === 'venta' && edad > 1800000) est = { estado: 'menu' };

    const top = this.topDelDia();
    // Una venta en curso (o el «Gracias») SIEMPRE manda sobre los platos del día
    const modo = (est.estado === 'venta' || est.estado === 'gracias') ? null : this._modoMenu();
    this._modoVisto = modo;
    const dia = modo === 'platos' ? this._platosDelDia() : [];
    // Mientras pasan los platos del día solo importan ellos: si llega otro cambio (una venta, etc.)
    // la cinta no se reinicia.
    const firma = modo === 'platos'
      ? JSON.stringify([est, modo, dia.map(p => [p.id, p.nombre, p.precio, p.categoria]), this._categorias().map(c => [c.id, c.color])])
      : JSON.stringify([est, modo, top ? top.lista.map(p => p.id) : 0,
        (this._cfgPlatosDia() || {}).ids || 0,
        this._productosActivos().map(p => [p.id, p.nombre, p.precio, p.categoria]),
        this._categorias().map(c => [c.id, c.nombre, c.color, c.icono])]);
    if (firma === this._firmaCuerpo) return;
    this._firmaCuerpo = firma;

    const vista = est.estado === 'venta' ? this._vistaVenta(est)
      : est.estado === 'gracias' ? this._vistaGracias(est)
      : modo === 'platos' && dia.length ? this._vistaPlatosDia(dia)
      : this._vistaMenu(top);
    cuerpo.className = 'pc-body pc-' + (est.estado === 'venta' ? 'venta' : est.estado === 'gracias' ? 'gracias'
      : (modo === 'platos' && dia.length) ? 'dia' : 'menu');
    cuerpo.innerHTML = vista;
    this._ajustarMovimiento();
    this._ajustarPlatos();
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
      const dia = new Set(this._platosDelDia().map(p => p.id));
      const esTop = (p) => (top && top.lista.some(t => t.id === p.id)) || dia.has(p.id);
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

  // ── PLATOS DEL DÍA (resaltados) ─────────────────────────────────────
  _vistaPlatosDia(lista) {
    const cats = this._categorias();
    const tarjetas = lista.map(p => {
      const c = cats.find(x => x.nombre === p.categoria);
      return `<div class="pc-spot-card" style="--cat:${Helpers.esc((c && c.color) || '#f5b83d')}">
        <div class="pc-spot-name">${Helpers.esc(p.nombre)}</div>
        <div class="pc-spot-price">${this._precio(p.precio)}</div>
      </div>`;
    }).join('');
    return `
      <section class="pc-spot" aria-label="Platos del día">
        <div class="pc-spot-head"><span class="pc-spot-badge">Hoy en nuestro menú</span><h2>Platos del día</h2></div>
        <div class="pc-spot-scroll" id="pcSpotScroll">
          <div class="pc-spot-track" id="pcSpotTrack">${tarjetas}</div>
        </div>
      </section>`;
  },

  // ── ELEGIR LOS PLATOS DEL DÍA (lo usa el cajero / administrador) ─────
  abrirPlatosDelDia() {
    if (!AuthService.tiene('ventas.platosDelDia')) { Toast.show('No tienes permiso para elegir los platos del día.', 'err'); return; }
    const cats = this._categorias();
    const prods = this._productosActivos();
    const actual = new Set((this._cfgPlatosDia() || { ids: [] }).ids);
    const nombres = new Set(cats.map(c => c.nombre));
    const grupos = cats.map(c => ({ nombre: c.nombre, lista: prods.filter(p => p.categoria === c.nombre) }));
    const sueltos = prods.filter(p => !nombres.has(p.categoria));
    if (sueltos.length) grupos.push({ nombre: 'Otros', lista: sueltos });
    const orden = (l) => l.slice().sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));

    Modal.open(`
      <div class="modal-head"><h3>Platos del día</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <p class="pd-ayuda">Marca los platos de hoy. En la pantalla del cliente pasarán resaltados, en cinta vertical; cuando pase el último sigue el menú normal. Valen solo para hoy.</p>
        <input id="pdBuscar" class="pd-buscar" placeholder="Buscar plato…" oninput="PantallaModule.filtrarPlatosDelDia()">
        <div class="pd-lista">
          ${grupos.filter(g => g.lista.length).map(g => `
            <div class="pd-grupo"><div class="pd-grupo-t">${Helpers.esc(g.nombre)}</div>
              ${orden(g.lista).map(p => `
              <label class="pd-item" data-n="${Helpers.esc(String(p.nombre).toLowerCase())}">
                <input type="checkbox" class="pd-chk" value="${p.id}" ${actual.has(p.id) ? 'checked' : ''}>
                <span class="pd-n">${Helpers.esc(p.nombre)}</span><b>${this._precio(p.precio)}</b>
              </label>`).join('')}
            </div>`).join('') || '<p class="pd-ayuda">No hay productos activos.</p>'}
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="PantallaModule.guardarPlatosDelDia(true)">Quitar todos</button>
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="PantallaModule.guardarPlatosDelDia()">Guardar</button>
      </div>`, true);
  },

  filtrarPlatosDelDia() {
    const q = (document.getElementById('pdBuscar')?.value || '').trim().toLowerCase();
    document.querySelectorAll('.pd-item').forEach(el => { el.style.display = !q || el.dataset.n.includes(q) ? '' : 'none'; });
    document.querySelectorAll('.pd-grupo').forEach(g => {
      g.style.display = [...g.querySelectorAll('.pd-item')].some(i => i.style.display !== 'none') ? '' : 'none';
    });
  },

  guardarPlatosDelDia(quitarTodos) {
    if (!AuthService.tiene('ventas.platosDelDia')) return;
    const ids = quitarTodos ? [] : [...document.querySelectorAll('.pd-chk:checked')].map(e => Number(e.value));
    const cfg = { fecha: Helpers.todayLocalISO(), ids, desde: Date.now() };
    DB.save('platosDelDia', cfg);
    this._topCache = { clave: '', valor: null };
    try {
      if (!this._bc && 'BroadcastChannel' in window) this._bc = new BroadcastChannel('mcs_pantalla');
      if (this._bc) this._bc.postMessage({ platosDelDia: cfg });
    } catch (e) { /* ignorar */ }
    Modal.close();
    Toast.show(ids.length ? `${ids.length} plato(s) del día publicados en la pantalla del cliente.` : 'Platos del día quitados de la pantalla.');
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
          ${items.length && Number(est.delivery) > 0 ? `
            <div class="pc-line pc-line-delivery">
              <span class="q">+</span>
              <span class="d"><b>Delivery</b><small>Entrega a domicilio</small></span>
              <span class="s">${this._precio(est.delivery)}</span>
            </div>` : ''}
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
            ${Number(est.delivery) > 0 ? `<div><span>Delivery</span><b>${this._precio(est.delivery)}</b></div>` : ''}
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
