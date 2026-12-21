/* =====================================================================
   MÓDULO: PRODUCTOS - Gestión de productos (solo admin)
   VERSIÓN MEJORADA - Con categorías dinámicas desde DB (sin iconos)
   ===================================================================== */

const ProductosModule = {
  _filtro: 'todos',   // todos | activos | inactivos

  // Los productos NO manejan stock: el administrador solo los activa o desactiva.
  // Un producto activo aparece en Ventas/Cotización; uno inactivo no.

  render() {
    if (!AuthService.can('productos')) return `<div class="panel"><div class="panel-body empty-state">Acceso denegado.</div></div>`;
    const list = [...DB.get('productos')].sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
    const activos = list.filter(p => p.activo !== false).length;
    const inactivos = list.length - activos;
    const cats = DB.get('categorias');
    const tab = (id, label, n, cls = '') =>
      `<button class="chip ${cls} ${ProductosModule._filtro === id ? 'active' : ''}" data-filtro="${id}" onclick="ProductosModule.setFiltro('${id}')">${label}<span class="chip-n">${n}</span></button>`;

    return `
    <div class="kpis">
      <div class="kpi teal" style="cursor:pointer" onclick="ProductosModule.setFiltro('todos')">
        <div class="label">Productos</div>
        <div class="value">${list.length}</div>
        <div class="sub">registrados</div>
      </div>
      <div class="kpi ok" style="cursor:pointer" onclick="ProductosModule.setFiltro('activos')">
        <div class="label">Activos</div>
        <div class="value">${activos}</div>
        <div class="sub">visibles en ventas</div>
      </div>
      <div class="kpi danger" style="cursor:pointer" onclick="ProductosModule.setFiltro('inactivos')">
        <div class="label">Inactivos</div>
        <div class="value">${inactivos}</div>
        <div class="sub">ocultos en ventas</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div><h3>Productos</h3><div class="desc" id="prodCount">${list.length} producto(s)</div></div>
        <div class="toolbar">
          <div class="search-box"><input id="prodSearch" placeholder="Buscar producto…" oninput="ProductosModule.filterProd()"></div>
          <select id="prodCat" class="select-sm" onchange="ProductosModule.filterProd()">
            <option value="">Todas las categorías</option>
            ${cats.map(c => `<option value="${Helpers.esc(c.nombre)}">${Helpers.esc(c.nombre)}</option>`).join('')}
          </select>
          ${AuthService.tiene('ventas.platosDelDia') ? `<button class="btn btn-outline btn-sm" onclick="PantallaModule.abrirPlatosDelDia()">Platos del día</button>` : ''}
          ${AuthService.tiene('productos.guardar') ? `<button class="btn btn-teal btn-sm" onclick="ProductosModule.formProducto()">+ Nuevo producto</button>` : ''}
        </div>
      </div>

      <div class="panel-body filter-bar">
        <div class="chips">
          ${tab('todos', 'Todos', list.length)}
          ${tab('activos', 'Activos', activos, 'ok')}
          ${tab('inactivos', 'Inactivos', inactivos, 'danger')}
        </div>
        <div class="toolbar">
          <button class="btn btn-outline btn-sm" onclick="ProductosModule.listaActivos()">Lista de productos activos</button>
        </div>
      </div>

      <div class="panel-body flush table-wrap">
        <table id="prodTable">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Categoría</th>
              <th>Precio</th>
              <th>Costo</th>
              <th>Estado</th>
              <th class="col-actions">Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${list.length ? list.map(p => ProductosModule._rowProducto(p)).join('') : Helpers.emptyRow('No hay productos', '')}
            <tr class="empty-row" id="prodNoMatch" style="display:none"><td colspan="9">No hay productos con ese filtro.</td></tr>
          </tbody>
        </table>
      </div>
    </div>`;
  },

  _rowProducto(p) {
    const id = parseInt(p.id) || p.id;
    const activo = p.activo !== false;
    const cat = DB.get('categorias').find(c => c.nombre === p.categoria);
    const color = cat ? cat.color : '#64758a';

    return `<tr data-id="${id}" data-q="${Helpers.esc(String(p.nombre).toLowerCase())}" data-cat="${Helpers.esc(p.categoria || '')}" data-grupos="${activo ? 'activos' : 'inactivos'}" class="${activo ? '' : 'row-out'}">
      <td class="cell-main"><b>${Helpers.esc(p.nombre)}</b></td>
      <td>
        ${p.categoria
          ? `<span class="badge" style="background:${color}22;color:${color};border:1px solid ${color}44">${Helpers.esc(p.categoria)}</span>`
          : '<span class="muted">—</span>'}
      </td>
      <td>${Helpers.fmt(p.precio)}</td>
      <td>${Helpers.fmt(p.costo || 0)}</td>
      <td>${activo ? '<span class="badge ok">Activo</span>' : '<span class="badge danger">Inactivo</span>'}</td>
      <td class="col-actions">
        ${AuthService.tiene('productos.guardar') ? `<button class="btn btn-sm ${activo ? 'btn-danger' : 'btn-ok'}" onclick="ProductosModule.toggleProducto(${id})">${activo ? 'Desactivar' : 'Activar'}</button>` : ''}
        ${AuthService.tiene('productos.guardar') ? `<button class="icon-btn" onclick="ProductosModule.formProducto(${id})" title="Editar">✏️</button>` : ''}
        ${AuthService.tiene('productos.eliminar') ? `<button class="icon-btn danger" onclick="ProductosModule.eliminarProducto(${id})" title="Eliminar">🗑️</button>` : ''}
      </td>
    </tr>`;
  },

  setFiltro(f) {
    ProductosModule._filtro = f;
    document.querySelectorAll('.filter-bar .chip').forEach(c => c.classList.toggle('active', c.dataset.filtro === f));
    ProductosModule.filterProd();
  },

  filterProd() {
    const q = (document.getElementById('prodSearch')?.value || '').toLowerCase().trim();
    const cat = document.getElementById('prodCat')?.value || '';
    let visibles = 0;
    document.querySelectorAll('#prodTable tbody tr[data-q]').forEach(tr => {
      const show = (!q || tr.dataset.q.includes(q)) && (!cat || tr.dataset.cat === cat) &&
        (ProductosModule._filtro === 'todos' || tr.dataset.grupos === ProductosModule._filtro);
      tr.style.display = show ? '' : 'none';
      if (show) visibles++;
    });
    const nm = document.getElementById('prodNoMatch');
    if (nm) nm.style.display = visibles ? 'none' : '';
    const c = document.getElementById('prodCount');
    if (c) c.textContent = `${visibles} producto(s)`;
  },

  // =====================================================================
  // LISTA DE PRODUCTOS ACTIVOS (los que se pueden vender) — por categoría
  // =====================================================================
  _datosActivos() {
    const lista = DB.get('productos').filter(p => p.activo !== false)
      .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
    const grupos = {};
    lista.forEach(p => { const k = p.categoria || 'Sin categoría'; (grupos[k] = grupos[k] || []).push(p); });
    return { lista, grupos };
  },

  listaActivos() {
    const { lista, grupos } = this._datosActivos();
    const filas = Object.keys(grupos).sort((a, b) => a.localeCompare(b, 'es')).map(cat => `
      <tr class="group-row"><td colspan="2">${Helpers.esc(cat)} · ${grupos[cat].length}</td></tr>
      ${grupos[cat].map(p => `<tr><td class="cell-main"><b>${Helpers.esc(p.nombre)}</b></td><td>${Helpers.fmt(p.precio)}</td></tr>`).join('')}`).join('');

    Modal.open(`
      <div class="modal-head"><h3>Productos activos</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body" style="padding-bottom:0">
        <p class="muted" style="font-size:13px;margin-bottom:12px"><b>${lista.length}</b> producto(s) activos.</p>
      </div>
      <div class="modal-body table-wrap" style="padding:0">
        <table class="no-cards">
          <thead><tr><th>Producto</th><th>Precio</th></tr></thead>
          <tbody>${lista.length ? filas : Helpers.emptyRow('No hay productos activos', '')}</tbody>
        </table>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="ProductosModule.copiarActivos()">Copiar</button>
        <button class="btn btn-outline" onclick="ProductosModule.whatsappActivos()">WhatsApp</button>
        <button class="btn btn-teal" onclick="ProductosModule.imprimirActivos()">Imprimir</button>
      </div>`, true);
  },

  _textoActivos() {
    const { lista, grupos } = this._datosActivos();
    const fecha = new Date().toLocaleDateString('es-DO', { day: '2-digit', month: 'long', year: 'numeric' });
    let t = `PRODUCTOS ACTIVOS — ${fecha}\n`;
    Object.keys(grupos).sort((a, b) => a.localeCompare(b, 'es')).forEach(cat => {
      t += `\n${cat.toUpperCase()}\n`;
      grupos[cat].forEach(p => { t += `• ${p.nombre} — ${Helpers.fmt(p.precio)}\n`; });
    });
    return t + `\nTotal: ${lista.length} producto(s)`;
  },

  imprimirActivos() {
    const { lista, grupos } = this._datosActivos();
    const filas = Object.keys(grupos).sort((a, b) => a.localeCompare(b, 'es')).map(cat => `
      <tr><td colspan="2" class="g">${Helpers.esc(cat)}</td></tr>
      ${grupos[cat].map(p => `<tr><td>${Helpers.esc(p.nombre)}</td><td class="r">${Helpers.fmt(p.precio)}</td></tr>`).join('')}`).join('');
    this._imprimirReporte('Productos activos', DB.get('empresa') || {},
      `<table><thead><tr><th>Producto</th><th class="r">Precio</th></tr></thead><tbody>${filas}</tbody></table>
       <p class="tot">Total: ${lista.length} producto(s)</p>`);
  },

  // ---- utilidades de compartir ----
  _copiar(texto) {
    const ok = () => Toast.show('Lista copiada al portapapeles.');
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(texto).then(ok, () => this._copiarFallback(texto, ok));
    } else this._copiarFallback(texto, ok);
  },
  _copiarFallback(texto, ok) {
    const ta = document.createElement('textarea');
    ta.value = texto; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); ok(); } catch { Toast.show('No se pudo copiar.', 'err'); }
    ta.remove();
  },
  copiarActivos() { this._copiar(this._textoActivos()); },
  whatsappActivos() { window.open('https://wa.me/?text=' + encodeURIComponent(this._textoActivos()), '_blank'); },

  _imprimirReporte(titulo, empresa, cuerpo) {
    const fecha = new Date().toLocaleString('es-DO', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    Print._abrir(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>${Helpers.esc(titulo)}</title>
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>
        body{font-family:'Segoe UI',Arial,sans-serif;color:#152433;margin:0;padding:24px;font-size:13px}
        h1{font-size:20px;margin:0 0 2px} .sub{color:#64758a;font-size:12px;margin-bottom:16px}
        .head{border-bottom:3px solid #0b1c2c;padding-bottom:10px;margin-bottom:14px}
        table{width:100%;border-collapse:collapse}
        th{background:#f0f3f6;text-align:left;padding:8px 10px;border:1px solid #dde3ea;font-size:11px;text-transform:uppercase;letter-spacing:.4px}
        td{padding:7px 10px;border:1px solid #e3e8ee}
        .r{text-align:right} td.g{background:#e6f4f6;font-weight:700;color:#15677a}
        .tot{margin-top:14px;font-weight:700;font-size:14px}
        @media print{body{padding:0}}
      </style></head><body>
      <div class="head"><h1>${Helpers.esc(titulo)}</h1>
      <div class="sub">${Helpers.esc(empresa.nombre || 'Minimarket Cibao Sur')} · ${fecha}</div></div>
      ${cuerpo}</body></html>`);
  },

  // =====================================================================
  // GENERAR ID ÚNICO
  // =====================================================================
  _generarIdUnico() {
    const productos = DB.get('productos');
    let nuevoId;
    let intentos = 0;
    const maxIntentos = 1000;
    
    do {
      nuevoId = DB.nextSeq('producto');
      intentos++;
      
      if (productos.some(p => parseInt(p.id) === nuevoId)) {
        const secuencias = DB.get('secuencias');
        do {
          secuencias.producto = (secuencias.producto || 0) + 1;
          nuevoId = secuencias.producto;
          intentos++;
        } while (productos.some(p => parseInt(p.id) === nuevoId) && intentos < maxIntentos);
        
        DB.save('secuencias', secuencias);
      }
      
    } while (productos.some(p => parseInt(p.id) === nuevoId) && intentos < maxIntentos);
    
    if (intentos >= maxIntentos) {
      nuevoId = Date.now();
      console.warn('Usando timestamp como ID de respaldo:', nuevoId);
    }
    
    return nuevoId;
  },

  // =====================================================================
  // FORMULARIO DE PRODUCTO - SIN ICONOS
  // =====================================================================
  formProducto(id) {
    if (!AuthService.tiene('productos.guardar')) return;
    
    const productos = DB.get('productos');
    let p = null;
    
    if (id) {
      const idNum = parseInt(id);
      p = productos.find(x => parseInt(x.id) === idNum);
      if (!p) {
        Toast.show('Producto no encontrado.', 'err');
        return;
      }
    }

    const categorias = DB.get('categorias');

    // ⭐ SIN ICONOS - solo el nombre de la categoría
    const catOptions = categorias.map(cat => `
      <option value="${Helpers.esc(cat.nombre)}" ${p && p.categoria === cat.nombre ? 'selected' : ''}>
        ${Helpers.esc(cat.nombre)}
      </option>
    `).join('');

    Modal.open(`
      <div class="modal-head"><h3>${p ? ' Editar' : ' Nuevo'} producto</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body"><div class="form-grid">
        <div class="field full"><label>Nombre</label><input id="pNombre" value="${p ? Helpers.esc(p.nombre) : ''}"></div>
        <div class="field full">
          <label>Categoría</label>
          <select id="pCat">
            <option value="">Sin categoría</option>
            ${catOptions}
          </select>
        </div>
        <div class="field"><label>Precio venta</label><input type="number" id="pPrecio" min="0" step="0.01" value="${p ? p.precio : 0}"></div>
        <div class="field"><label>Costo</label><input type="number" id="pCosto" min="0" step="0.01" value="${p ? (p.costo || 0) : 0}"></div>
      </div></div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="ProductosModule.saveProducto(${id || 'null'})">Guardar</button>
      </div>
    `);
  },

  // =====================================================================
  // GUARDAR PRODUCTO
  // =====================================================================
  saveProducto(id) {
    if (!AuthService.tiene('productos.guardar')) return;
    
    const nombre = document.getElementById('pNombre').value.trim();
    if (!nombre) return Toast.show('El nombre es obligatorio.', 'err');
    
    const productos = DB.get('productos');
    const data = {
      nombre,
      categoria: document.getElementById('pCat').value.trim() || null,
      precio: parseFloat(document.getElementById('pPrecio').value) || 0,
      costo: parseFloat(document.getElementById('pCosto').value) || 0
    };
    
    let accion = 'Producto creado';
    let detalle = {
      nombre: nombre,
      categoria: data.categoria,
      precio: data.precio,
      costo: data.costo
    };
    
    if (id) {
      const idNum = parseInt(id);
      const idx = productos.findIndex(x => parseInt(x.id) === idNum);
      
      if (idx === -1) {
        Toast.show('Producto no encontrado.', 'err');
        return;
      }
      
      const productoAntiguo = productos[idx];
      accion = 'Producto actualizado';
      detalle = {
        nombre: nombre,
        categoria: data.categoria,
        precio: data.precio,
        costo: data.costo,
        antiguo: {
          nombre: productoAntiguo.nombre,
          categoria: productoAntiguo.categoria,
          precio: productoAntiguo.precio,
          costo: productoAntiguo.costo
        }
      };
      
      productos[idx] = { ...productos[idx], ...data };
      Toast.show('Producto actualizado.');
    } else {
      const nuevoId = this._generarIdUnico();
      data.id = nuevoId;
      data.activo = true;
      productos.push(data);
      Toast.show(`Producto creado con ID: ${nuevoId}`);
    }
    
    DB.save('productos', productos);
    Modal.close();
    
    AuditoriasModule.registrar(accion, detalle, 'productos');
    
    App.refresh();
    if (typeof VentasModule !== 'undefined' && VentasModule.refrescarVista) {
      VentasModule.refrescarVista();
    }
    if (typeof CotizacionModule !== 'undefined' && CotizacionModule.refrescarVista) {
      CotizacionModule.refrescarVista();
    }
  },

  // =====================================================================
  // TOGGLE PRODUCTO
  // =====================================================================
  toggleProducto(id) {
    if (!AuthService.tiene('productos.guardar')) return;
    
    const productos = DB.get('productos');
    const idNum = parseInt(id);
    const idx = productos.findIndex(x => parseInt(x.id) === idNum);
    
    if (idx === -1) {
      Toast.show('Producto no encontrado.', 'err');
      return;
    }
    
    const p = productos[idx];
    const estadoAnterior = p.activo;
    p.activo = p.activo === false ? true : false;
    DB.save('productos', productos);
    
    const accion = p.activo ? 'Producto activado' : 'Producto desactivado';
    Toast.show(p.activo ? 'Producto activado.' : 'Producto desactivado.');
    
    AuditoriasModule.registrar(accion, {
      id: p.id,
      nombre: p.nombre,
      estadoAnterior: estadoAnterior ? 'activo' : 'inactivo',
      estadoActual: p.activo ? 'activo' : 'inactivo'
    }, 'productos');
    
    App.refresh();
  },

  // =====================================================================
  // ELIMINAR PRODUCTO
  // =====================================================================
  eliminarProducto(id) {
    if (!AuthService.tiene('productos.eliminar')) return;
    
    const productos = DB.get('productos');
    const idNum = parseInt(id);
    const idx = productos.findIndex(x => parseInt(x.id) === idNum);
    
    if (idx === -1) {
      Toast.show('Producto no encontrado.', 'err');
      return;
    }
    
    const p = productos[idx];
    const nombreProducto = p.nombre;
    const categoriaProducto = p.categoria;
    const precioProducto = p.precio;
    const costoProducto = p.costo;
    
    Modal.confirm('Eliminar producto', '¿Seguro que deseas eliminar este producto? Esta acción no se puede deshacer.', () => {
      let productosActualizados = DB.get('productos');
      productosActualizados = productosActualizados.filter(x => parseInt(x.id) !== idNum);
      DB.save('productos', productosActualizados);
      Toast.show('Producto eliminado.');
      
      AuditoriasModule.registrar('Producto eliminado', {
        id: idNum,
        nombre: nombreProducto,
        categoria: categoriaProducto,
        precio: precioProducto,
        costo: costoProducto
      }, 'productos');
      
      App.refresh();
    });
  },

  // =====================================================================
  // REPARAR IDs DUPLICADOS
  // =====================================================================
  repararIdsDuplicados() {
    if (!AuthService.tiene('productos.repararIds')) {
      Toast.show('No tienes permiso para reparar IDs.', 'err');
      return;
    }
    
    const productos = DB.get('productos');
    const idsVistos = new Map();
    let productosReparados = [];
    let idsModificados = 0;
    let maxId = 0;
    
    productos.forEach(p => {
      const idNum = parseInt(p.id);
      if (idNum > maxId) maxId = idNum;
    });
    
    productos.forEach(p => {
      const idNum = parseInt(p.id);
      
      if (idsVistos.has(idNum)) {
        idsModificados++;
        
        let nuevoId = maxId + 1;
        while (idsVistos.has(nuevoId) || productosReparados.some(p => parseInt(p.id) === nuevoId)) {
          nuevoId++;
        }
        maxId = nuevoId;
        
        const copia = { ...p, id: nuevoId };
        idsVistos.set(nuevoId, true);
        productosReparados.push(copia);
        console.log(` Producto "${p.nombre}" (ID: ${p.id} → ${nuevoId})`);
      } else {
        idsVistos.set(idNum, true);
        productosReparados.push(p);
      }
    });
    
    if (idsModificados === 0) {
      Toast.show(' No se encontraron IDs duplicados.', 'ok');
      return;
    }
    
    const secuencias = DB.get('secuencias');
    secuencias.producto = maxId;
    DB.save('secuencias', secuencias);
    
    Modal.confirm(
      ' Reparar IDs duplicados',
      `Se encontraron ${idsModificados} producto(s) con IDs duplicados.\n\n¿Deseas repararlos automáticamente?`,
      () => {
        DB.save('productos', productosReparados);
        Toast.show(` ${idsModificados} producto(s) reparados. Secuencia actualizada a ${maxId}.`);
        App.refresh();
      }
    );
  }
};