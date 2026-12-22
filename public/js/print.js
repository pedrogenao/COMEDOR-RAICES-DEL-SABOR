/* =====================================================================
   PRINT.JS — Módulo de impresión centralizado
   Minimarket Cibao Sur

   Funciones públicas:
     Print.factura(facturaId)          → Ticket de venta
     Print.facturaDirecta(facturaObj)  → Ticket con objeto directo (sin buscar en DB)
     Print.cierre(datos)               → Reporte de cierre de caja

   GARANTÍA DE IMPRESIÓN CORRECTA:
   - Al vender:    la factura recién creada se guarda en _snapshot antes de
                   llamar Print, asegurando que se imprima SIN depender de
                   si el flush a Supabase ya ocurrió.
   - En historial: se busca en memoria; si no aparece (ej. dispositivo
                   diferente), se consulta Supabase directamente.
   ===================================================================== */

const Print = {

  // Snapshot de la última factura emitida (para impresión inmediata post-venta)
  _snapshot: null,

  /* ------------------------------------------------------------------
     ICONOS SVG inline (no dependen de fuentes externas)
  ------------------------------------------------------------------ */
  _svg: {
    ubicacion: `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/></svg>`,
    telefono:  `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/></svg>`,
    rnc:       `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm4 18H6V4h7v5h5v11zM8 15h8v2H8zm0-4h8v2H8z"/></svg>`,
    whatsapp:  `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>`,
    instagram: `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/></svg>`,
    facebook:  `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>`,
    tiktok:    `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.69a8.18 8.18 0 004.78 1.52V6.75a4.85 4.85 0 01-1.01-.06z"/></svg>`,
  },

  /* ------------------------------------------------------------------
     CSS COMPARTIDO
  ------------------------------------------------------------------ */
  _css() {
    return `
    <style>
      * {
        box-sizing: border-box; margin: 0; padding: 0;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }

      /* ---- TICKET DE VENTA ----
         Nota: en impresoras térmicas/de tickets los grises claros
         casi no dejan tinta/calor y se ven "opacos". Por eso aquí
         TODO el texto usa negro puro, con tamaños y pesos reforzados
         para que se lea parejo, tanto lo grande como lo pequeño.
      ------------------------------------------------------------ */
      body.ticket {
        font-family: 'Courier New', Courier, monospace;
        font-size: 15px;
        font-weight: 600;
        color: #000;
        background: #fff;
        padding: 14px 12px;
        max-width: 360px;
        margin: 0 auto;
        line-height: 1.5;
      }
      .tk-header { text-align: center; padding-bottom: 10px; margin-bottom: 10px; border-bottom: 2px dashed #000; }
      .tk-logo {
        width: 56px; height: 56px; border-radius: 50%;
        background: #000; color: #fff;
        display: flex; align-items: center; justify-content: center;
        font-weight: 800; font-size: 22px;
        margin: 0 auto 6px;
        overflow: hidden;
      }
      .tk-logo img { width: 100%; height: 100%; object-fit: contain; background: #fff; }
      .tk-qr-wrap { text-align: center; margin: 10px 0; }
      .tk-qr-box { width: 150px; margin: 0 auto; background: #fff; }
      .tk-qr-label { font-size: 10px; font-weight: 700; margin-top: 4px; text-transform: uppercase; letter-spacing: .06em; }
      .tk-politica {
        font-size: 11px; font-weight: 600; text-align: left;
        border-top: 1.5px dashed #000; margin-top: 8px; padding-top: 8px;
        line-height: 1.45; white-space: pre-wrap;
      }
      .tk-empresa { font-size: 19px; font-weight: 800; text-transform: uppercase; letter-spacing: .05em; margin-bottom: 4px; color:#000; }
      .tk-contacto { font-size: 13px; font-weight: 700; color: #000; line-height: 1.8; }
      .tk-contacto .linea { display: flex; align-items: center; justify-content: center; gap: 5px; }
      .tk-sep-dash { border: none; border-top: 1.5px dashed #000; margin: 8px 0; }
      .tk-sep-solid { border: none; border-top: 2px solid #000; margin: 8px 0; }
      .tk-tipo { text-align:center; font-size:12.5px; font-weight:800; text-transform:uppercase; letter-spacing:.12em; color:#000; margin-bottom:4px; }
      .tk-numero { text-align:center; font-size:22px; font-weight:800; margin-bottom:10px; color:#000; }
      .tk-meta { font-size: 14px; font-weight:700; color: #000; margin-bottom: 10px; padding-bottom: 10px; border-bottom: 1.5px dashed #000; line-height: 1.9; }
      .tk-meta b { color: #000; font-weight: 800; }
      table.tk-items { width:100%; border-collapse:collapse; margin-bottom:10px; font-size:14px; font-weight:700; }
      table.tk-items thead th { font-weight:800; text-align:left; border-bottom:1.5px solid #000; padding:4px 2px; font-size:12.5px; text-transform:uppercase; color:#000; }
      table.tk-items tbody td { padding:5px 2px; border-bottom:1px solid #999; vertical-align:top; color:#000; }
      .tc { text-align:center; } .tr { text-align:right; } .tf { font-weight:800; }
      .tk-subtitulo { font-size:12.5px; font-weight:700; color:#000; }
      .tk-total-box { border-top:2px solid #000; padding-top:8px; margin-top:4px; }
      .tk-row { display:flex; justify-content:space-between; padding:2px 0; font-size:14.5px; font-weight:700; color:#000; }
      .tk-row.grande { font-size:21px; font-weight:800; padding:6px 0 2px; }
      .tk-row.devuelta { font-size:15px; font-weight:800; color:#0e5c30; border-top:1.5px dashed #000; margin-top:6px; padding-top:6px; }
      .tk-footer { text-align:center; font-size:13px; font-weight:700; color:#000; border-top:2px dashed #000; padding-top:10px; margin-top:14px; line-height:1.9; }
      .tk-gracias { font-size:16px; font-weight:800; color:#000; margin-bottom:4px; }

      /* ---- REPORTE DE CIERRE ---- */
      body.reporte {
        font-family: 'Segoe UI', Arial, sans-serif;
        font-size: 15px;
        color: #000;
        background: #fff;
        padding: 20px 24px;
        max-width: 760px;
        margin: 0 auto;
        line-height: 1.5;
      }
      .rp-head { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:3px solid #000; padding-bottom:14px; margin-bottom:18px; }
      .rp-head h1 { font-size:22px; margin-bottom:3px; color:#000; }
      .rp-empresa { font-size:13.5px; font-weight:600; color:#000; line-height:1.8; }
      .rp-empresa .linea { display:flex; align-items:center; gap:5px; }
      .rp-meta { text-align:right; font-size:14px; font-weight:600; color:#000; line-height:1.8; }
      .rp-meta b { color:#000; font-weight:800; }
      .rp-section { font-size:13.5px; font-weight:800; text-transform:uppercase; letter-spacing:.4px; color:#000; border-bottom:1.5px solid #999; padding-bottom:5px; margin:20px 0 10px; }
      .rp-fila { display:flex; justify-content:space-between; padding:7px 0; border-bottom:1px dotted #777; font-size:14.5px; font-weight:600; }
      .rp-fila span:first-child { color:#000; }
      .rp-fila span:last-child { font-weight:800; color:#000; }
      .rp-total { margin-top:14px; padding:13px 16px; border-radius:6px; display:flex; justify-content:space-between; align-items:center; font-size:18px; font-weight:800; border:1.5px solid; }
      .rp-total.ok    { background:#eaf7ef; border-color:#1c7a3f; color:#0e5c30; }
      .rp-total.danger{ background:#fdecec; border-color:#b32424; color:#8f1d1d; }
      table.rp-table { width:100%; border-collapse:collapse; font-size:14px; font-weight:600; margin-top:6px; }
      table.rp-table th { text-align:left; background:#e4e6ea; padding:8px 10px; border:1px solid #999; font-size:12.5px; font-weight:800; text-transform:uppercase; color:#000; }
      table.rp-table td { padding:8px 10px; border:1px solid #bbb; color:#000; }
      .rp-firma { margin-top:50px; display:flex; justify-content:space-between; gap:40px; }
      .rp-firma div { flex:1; text-align:center; border-top:1.5px solid #000; padding-top:8px; font-size:12.5px; font-weight:700; color:#000; }
      .rp-pie { margin-top:28px; padding-top:12px; border-top:1px solid #999; display:flex; justify-content:space-between; font-size:12.5px; font-weight:600; color:#000; }

      @media print {
        body { padding: 6px 8px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        button { display: none !important; }
      }
    </style>`;
  },

  /* ------------------------------------------------------------------
     CABECERA DE EMPRESA
  ------------------------------------------------------------------ */
  _logoHTML(empresa, sizeClass) {
    if (empresa && empresa.logo) {
      return `<div class="tk-logo${sizeClass ? ' ' + sizeClass : ''}"><img src="${empresa.logo}" alt="Logo"></div>`;
    }
    const inicial = (empresa && empresa.nombre || 'M').trim().charAt(0).toUpperCase();
    return `<div class="tk-logo${sizeClass ? ' ' + sizeClass : ''}">${inicial}</div>`;
  },

  // Política que se muestra SOLO al escanear el QR (no se imprime en la factura).
  // Si el negocio no escribió una, se usa esta por defecto.
  _POLITICA_DEFECTO: [
    'No se aceptan devoluciones después de 24 horas.',
    'Antes de pagar, verifique que recibió lo que pidió y pagó, y que le entregaron correctamente su devuelta.',
    'Para quejas del servicio o de alguno de nuestros platos, comuníquese con nuestro soporte{TEL}.'
  ].join('\n'),

  _textoQR(f, empresa) {
    let politica = (empresa.politicaDevoluciones || '').trim();
    if (!politica) {
      politica = this._POLITICA_DEFECTO.replace('{TEL}', empresa.telefono ? ` al teléfono ${empresa.telefono}` : '');
    }
    politica = politica.slice(0, 500);       // más texto = QR más denso y difícil de leer
    const lineas = [
      empresa.nombre || 'Negocio',
      f && f.numero ? `Factura: ${f.numero}` : '',
      '',
      'POLÍTICAS Y REGLAS',
      politica,
      '',
      empresa.telefono ? `Soporte: ${empresa.telefono}` : '',
      empresa.whatsapp ? `WhatsApp: ${empresa.whatsapp}` : '',
      'Gracias por su preferencia.'
    ];
    return lineas.filter((l, i) => l !== '' || (lineas[i - 1] !== '' && i > 0)).join('\n').trim();
  },

  /** QR generado en el propio navegador (SVG): funciona sin internet y no envía datos a terceros. */
  _qrImgTag(text, id) {
    let svg = '';
    try {
      const qr = qrcode(0, 'L');
      qr.addData(String(text || ''));
      qr.make();
      svg = qr.createSvgTag({ cellSize: 2, margin: 2, scalable: true })
        .replace('<svg ', '<svg shape-rendering="crispEdges" style="width:100%;height:auto;display:block" ');
    } catch (e) {
      console.warn('[QR] No se pudo generar:', e.message);
      return '';
    }
    return `<div class="tk-qr-wrap" id="${id || ''}"><div class="tk-qr-box">${svg}</div><div class="tk-qr-label">Escanea para ver políticas<br>y reglas de devolución</div></div>`;
  },

  _headerTicket(empresa) {
    const ico = this._svg;
    const lineas = [
      empresa.direccion ? `<div class="linea">${ico.ubicacion} ${Helpers.esc(empresa.direccion)}</div>` : '',
      empresa.telefono  ? `<div class="linea">${ico.telefono} ${Helpers.esc(empresa.telefono)}</div>` : '',
      empresa.rnc       ? `<div class="linea">${ico.rnc} RNC: ${Helpers.esc(empresa.rnc)}</div>` : '',
      empresa.whatsapp  ? `<div class="linea">${ico.whatsapp} ${Helpers.esc(empresa.whatsapp)}</div>` : '',
      empresa.instagram ? `<div class="linea">${ico.instagram} ${Helpers.esc(empresa.instagram)}</div>` : '',
      empresa.facebook  ? `<div class="linea">${ico.facebook} ${Helpers.esc(empresa.facebook)}</div>` : '',
      empresa.tiktok    ? `<div class="linea">${ico.tiktok} ${Helpers.esc(empresa.tiktok)}</div>` : '',
    ].filter(Boolean).join('');

    return `
    <div class="tk-header">
      ${this._logoHTML(empresa)}
      <div class="tk-empresa">${Helpers.esc(empresa.nombre)}</div>
      <div class="tk-contacto">${lineas}</div>
    </div>`;
  },

  _headerReporte(empresa) {
    const ico = this._svg;
    const lineas = [
      empresa.direccion ? `<div class="linea">${ico.ubicacion} ${Helpers.esc(empresa.direccion)}</div>` : '',
      empresa.telefono  ? `<div class="linea">${ico.telefono} ${Helpers.esc(empresa.telefono)}</div>` : '',
      empresa.rnc       ? `<div class="linea">${ico.rnc} RNC: ${Helpers.esc(empresa.rnc)}</div>` : '',
      empresa.whatsapp  ? `<div class="linea">${ico.whatsapp} ${Helpers.esc(empresa.whatsapp)}</div>` : '',
      empresa.instagram ? `<div class="linea">${ico.instagram} ${Helpers.esc(empresa.instagram)}</div>` : '',
      empresa.facebook  ? `<div class="linea">${ico.facebook} ${Helpers.esc(empresa.facebook)}</div>` : '',
      empresa.tiktok    ? `<div class="linea">${ico.tiktok} ${Helpers.esc(empresa.tiktok)}</div>` : '',
    ].filter(Boolean).join('');
    return `<div class="rp-empresa">${lineas}</div>`;
  },

  /* ------------------------------------------------------------------
     GUARDAR SNAPSHOT — llamar ANTES de Print.factura() al vender
     Garantiza que la factura recién creada esté disponible para imprimir
     aunque el flush a Supabase aún no haya ocurrido.
  ------------------------------------------------------------------ */
  guardarSnapshot(facturaObj) {
    this._snapshot = facturaObj ? JSON.parse(JSON.stringify(facturaObj)) : null;
  },

  /* ------------------------------------------------------------------
     TICKET DE VENTA — desde objeto directo (post-venta inmediata)
     No busca en DB: usa el objeto pasado directamente.
  ------------------------------------------------------------------ */
  facturaDirecta(facturaObj) {
    if (!facturaObj) return Toast.show('Factura no disponible.', 'err');
    this._renderTicket(facturaObj);
  },

  /* ------------------------------------------------------------------
     TICKET DE VENTA — busca por ID (historial, reimpresión)
     1. Busca en memoria (DB).
     2. Si no está, busca en Supabase directamente.
     3. Si tampoco, usa el snapshot de la última venta.
  ------------------------------------------------------------------ */
  async factura(facturaId) {
    const empresa = DB.get('empresa');

    // 1. Buscar en memoria
    let f = DB.get('facturas').find(x => x.id === facturaId);

    // 2. Si no está en memoria, buscar en Supabase
    if (!f) {
      Toast.show('Cargando factura…', 'info');
      f = await DB.getFacturaRemota(facturaId);
    }

    // 3. Fallback al snapshot de la última venta
    if (!f && this._snapshot && this._snapshot.id === facturaId) {
      f = this._snapshot;
    }

    if (!f) {
      return Toast.show('Factura no encontrada. Verifica la conexión.', 'err');
    }

    this._renderTicket(f);
  },

  /* ------------------------------------------------------------------
     RENDERIZADO DEL TICKET — lógica compartida
  ------------------------------------------------------------------ */
  _renderTicket(f) {
    const empresa = DB.get('empresa');

    const pagoCon = f.pagoCon || f.total;
    const vuelto  = f.vuelto  || 0;

    const metodoLabel = {
      efectivo: 'Efectivo', tarjeta: 'Tarjeta',
      transferencia: 'Transferencia', credito: 'A Crédito'
    }[f.metodo] || Helpers.cap(f.metodo || '');

    const estadoLabel = {
      pagada: 'Pagada', pendiente: 'Pendiente',
      anulada: 'Anulada', credito: 'A Crédito'
    }[f.estado] || Helpers.cap(f.estado || '');

    const itemsHTML = (f.items || []).map(it => `
      <tr>
        <td>${Helpers.esc(it.nombre)}<br><span class="tk-subtitulo">@ ${Helpers.fmt(it.precio)}</span></td>
        <td class="tc">${it.cantidad}</td>
        <td class="tr tf">${Helpers.fmt(it.subtotal)}</td>
      </tr>`).join('');

    const pagoVueltoHTML = f.metodo === 'efectivo' ? `
      <div class="tk-row"><span>Pago con</span><span>${Helpers.fmt(pagoCon)}</span></div>
      <div class="tk-row devuelta"><span>Vuelto</span><span>${Helpers.fmt(vuelto)}</span></div>
    ` : '';

    // La política de devoluciones NO se imprime: solo se ve al escanear este QR.
    const qrFinal = this._qrImgTag(this._textoQR(f, empresa), 'qrTicket');

    const html = `<!DOCTYPE html><html lang="es"><head>
      <meta charset="UTF-8">
      <title>Factura ${f.numero}</title>
      ${this._css()}
    </head><body class="ticket">

      ${this._headerTicket(empresa)}

      <div class="tk-tipo">Comprobante de Venta</div>
      <div class="tk-numero">${f.numero}</div>

      <div class="tk-meta">
        <b>Fecha:</b> ${Helpers.fmtDateTime(f.fecha)}<br>
        <b>Cliente:</b> ${Helpers.esc(f.clienteNombre)}<br>
        <b>Atendido por:</b> ${Helpers.esc(f.usuario)}<br>
        <b>Método:</b> ${metodoLabel}<br>
        <b>Estado:</b> ${estadoLabel}
      </div>

      <table class="tk-items">
        <thead><tr><th>Producto</th><th class="tc">Cant</th><th class="tr">Total</th></tr></thead>
        <tbody>${itemsHTML}</tbody>
      </table>

      <hr class="tk-sep-solid">
      <div class="tk-total-box">
        ${Number(f.delivery) > 0 ? `
        <div class="tk-row"><span>Monto platos</span><span>${Helpers.fmt(f.subtotal != null ? f.subtotal : f.total - f.delivery)}</span></div>
        <div class="tk-row"><span>Monto delivery</span><span>${Helpers.fmt(f.delivery)}</span></div>` : ''}
        <div class="tk-row grande"><span>TOTAL</span><span>${Helpers.fmt(f.total)}</span></div>
        ${pagoVueltoHTML}
      </div>

      <div class="tk-footer">
        <div class="tk-gracias">¡Gracias por su compra!</div>
        <div>Buen Provecho</div>
        <div style="margin-top:6px;font-size:12px;font-weight:700;color:#000">${Helpers.esc(empresa.nombre)}</div>
        ${qrFinal}
      </div>

    </body></html>`;

    this._abrir(html);
  },

  /* ------------------------------------------------------------------
     REPORTE DE CIERRE DE CAJA
  ------------------------------------------------------------------ */
  cierre(datos) {
    if (!datos) return Toast.show('No hay datos de cierre disponibles.', 'err');
    const empresa = DB.get('empresa');
    const session = AuthService.session();
    const ahora   = new Date().toISOString();
    const denomLabels = (typeof DENOMINACIONES !== 'undefined' ? DENOMINACIONES : [])
      .filter(d => (datos.detalle || {})[d.id] > 0);

    const gastosTabla = datos.gastosHoy && datos.gastosHoy.length ? `
      <div class="rp-section">Pagos de servicio en efectivo</div>
      <table class="rp-table">
        <thead><tr><th>Hora</th><th>Concepto</th><th>Categoría</th><th style="text-align:right">Monto</th></tr></thead>
        <tbody>${datos.gastosHoy.map(g => `<tr>
          <td>${Helpers.fmtDateTime(g.fecha)}</td>
          <td>${Helpers.esc(g.concepto)}</td>
          <td>${Helpers.esc(g.categoria)}</td>
          <td style="text-align:right">− ${Helpers.fmt(g.monto)}</td>
        </tr>`).join('')}</tbody>
      </table>` : '';

    const denomTabla = denomLabels.length ? `
      <div class="rp-section">Conteo de efectivo</div>
      <table class="rp-table">
        <thead><tr><th>Denominación</th><th style="text-align:center">Cantidad</th><th style="text-align:right">Subtotal</th></tr></thead>
        <tbody>${denomLabels.map(d => `<tr>
          <td>${Helpers.esc(d.label)}</td>
          <td style="text-align:center">${datos.detalle[d.id]}</td>
          <td style="text-align:right">${Helpers.fmt(datos.detalle[d.id] * d.val)}</td>
        </tr>`).join('')}</tbody>
      </table>` : '';

    const html = `<!DOCTYPE html><html lang="es"><head>
      <meta charset="UTF-8">
      <title>Cierre de Caja — ${Helpers.fmtDate(ahora)}</title>
      ${this._css()}
    </head><body class="reporte">

      <div class="rp-head">
        <div>
          ${empresa.logo ? `<div style="margin-bottom:8px">${this._logoHTML(empresa)}</div>` : ''}
          <h1>${Helpers.esc(empresa.nombre)}</h1>
          ${this._headerReporte(empresa)}
        </div>
        <div class="rp-meta">
          <div><b>Reporte de Cierre de Caja</b></div>
          <div>Cajero/a: <b>${Helpers.esc(session?.name || 'Sistema')}</b></div>
          <div>Apertura: <b>${datos.fechaApertura ? Helpers.fmtDateTime(datos.fechaApertura) : '—'}</b></div>
          <div>Cierre: <b>${Helpers.fmtDateTime(ahora)}</b></div>
        </div>
      </div>

      <div class="rp-section">Resumen del turno</div>
      <div class="rp-fila"><span>Fondo inicial (apertura)</span><span>${Helpers.fmt(datos.fondoInicial || 0)}</span></div>
      <div class="rp-fila"><span>Ventas del sistema</span><span>${Helpers.fmt(datos.ventasSistema || datos.totalVentas || 0)}</span></div>
      ${datos.totalGastosEfectivo > 0 ? `<div class="rp-fila"><span>Pagos de servicio (efectivo)</span><span style="color:#b32424">− ${Helpers.fmt(datos.totalGastosEfectivo)}</span></div>` : ''}
      <div class="rp-fila"><span>Total contado</span><span>${Helpers.fmt(datos.saldoFinal)}</span></div>

      ${gastosTabla}
      ${denomTabla}

      <div class="rp-total ${datos.diferencia >= 0 ? 'ok' : 'danger'}">
        <span>Diferencia (contado − sistema)</span>
        <span>${datos.diferencia >= 0 ? '+' : ''}${Helpers.fmt(datos.diferencia)}</span>
      </div>

      ${(() => {
        const estado = datos.estado || (datos.diferencia < -0.009 ? 'faltante' : datos.diferencia > 0.009 ? 'sobrante' : 'exacto');
        const info = {
          exacto:   { texto: 'SIN FALTANTE — La caja cuadró perfectamente', color: '#1c7a3f', bg: '#eaf7ef', borde: '#bfe5cc' },
          faltante: { texto: `FALTA DINERO — Se descontará ${Helpers.fmt(Math.abs(datos.diferencia))} del sueldo`, color: '#b32424', bg: '#fdecec', borde: '#f3c6c6' },
          sobrante: { texto: `DINERO DE MÁS — Se sumará ${Helpers.fmt(datos.diferencia)} al sueldo`, color: '#0f6d5c', bg: '#e6f5f2', borde: '#bfe5dd' }
        }[estado];
        return `<div style="margin-top:10px;padding:10px 14px;border-radius:6px;border:1.5px solid ${info.borde};background:${info.bg};color:${info.color};font-weight:700;font-size:13.5px;text-align:center">${info.texto}</div>`;
      })()}

      ${datos.motivoFaltante ? `
      <div class="rp-section">Motivo del faltante</div>
      <p style="font-size:13.5px;color:#333">${Helpers.esc(datos.motivoFaltante)}</p>` : ''}

      ${datos.creditosPendientes > 0 ? `
      <div class="rp-section">Créditos pendientes</div>
      <div class="rp-fila"><span>${datos.creditosPendientes} cliente(s) con saldo pendiente</span><span>${Helpers.fmt(datos.totalCreditos)}</span></div>` : ''}

      ${datos.observaciones ? `
      <div class="rp-section">Observaciones</div>
      <p style="font-size:13.5px;color:#333">${Helpers.esc(datos.observaciones)}</p>` : ''}

      <div class="rp-firma">
        <div>Firma del cajero / vendedor</div>
        <div>Firma del supervisor / admin</div>
      </div>

      <div class="rp-pie">
        <span>Generado: ${Helpers.fmtDateTime(ahora)}</span>
        <span>${Helpers.esc(empresa.nombre)}</span>
      </div>

    </body></html>`;

    this._abrir(html);
  },

  /* ------------------------------------------------------------------
     ABRIR VENTANA DE IMPRESIÓN
  ------------------------------------------------------------------ */
  _abrir(html) {
    const win = window.open('', '_blank', 'width=480,height=680,scrollbars=yes');
    if (!win) {
      Toast.show('Activa las ventanas emergentes para imprimir.', 'warn');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.onload = () => setTimeout(() => { win.focus(); win.print(); }, 280);
  }
};

window.Print = Print;
console.log('✅ Print cargado correctamente');
