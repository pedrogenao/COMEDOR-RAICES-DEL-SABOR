/* =====================================================================
   RESPONSIVE.JS — Utilidades de interfaz (menú móvil, tablas como
   tarjetas en celular, iconos del menú, PWA).
   ===================================================================== */

const Responsive = {
  toggleMenu() {
    const open = document.getElementById('sidebar').classList.toggle('open');
    document.body.classList.toggle('menu-open', open);
  },
  closeMenu() {
    document.getElementById('sidebar')?.classList.remove('open');
    document.body.classList.remove('menu-open');
  },

  // Etiqueta cada celda con el título de su columna (para la vista de tarjetas en móvil)
  enhanceTables(root) {
    (root || document).querySelectorAll('.table-wrap table').forEach(t => {
      if (t.classList.contains('no-cards') || t.classList.contains('role-matrix')) return;
      const heads = [...t.querySelectorAll('thead th')].map(th => th.textContent.trim());
      if (!heads.length) return;
      t.querySelectorAll('tbody tr').forEach(tr => {
        let col = 0;
        [...tr.children].forEach(td => {
          const span = td.colSpan || 1;
          if (span === 1 && heads[col] && !td.hasAttribute('data-label')) td.setAttribute('data-label', heads[col]);
          col += span;
        });
      });
    });
  },

  _scheduled: false,
  schedule() {
    if (this._scheduled) return;
    this._scheduled = true;
    requestAnimationFrame(() => { this._scheduled = false; this.enhanceTables(document); });
  },

  init() {
    ['content', 'modalBox'].forEach(id => {
      const el = document.getElementById(id);
      if (el) new MutationObserver(() => this.schedule()).observe(el, { childList: true, subtree: true });
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') { Modal.close(); this.closeMenu(); }
    });
    window.addEventListener('resize', () => { if (window.innerWidth > 880) this.closeMenu(); });
    this.enhanceTables(document);

    // PWA: instalable en Android ("Agregar a pantalla de inicio")
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }
};

// Iconos SVG del menú lateral (trazo, heredan el color del texto)
const NavIcons = {
  _p: (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`,
  get(id) {
    const p = {
      menu:          '<path d="M4 7h16M4 12h16M4 17h16"/>',
      dashboard:     '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
      ventas:        '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 2-1.5L21 8H6"/>',
      pantalla:      '<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4"/><path d="M7 9h4M7 12h7"/>',
      historial:     '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
      productos:     '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/>',
      clientes:      '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
      creditos:      '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19"/><path d="M6.5 15h4"/>',
      abonos:        '<circle cx="12" cy="12" r="9"/><path d="M12 7v10"/><path d="M15 9.5c-.6-1-1.7-1.5-3-1.5-1.7 0-3 .9-3 2.2s1.2 1.9 3 2.3 3 .9 3 2.3-1.3 2.2-3 2.2c-1.4 0-2.5-.5-3.1-1.5"/>',
      pagos:         '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9.5v.01M18 14.5v.01"/>',
      cuentas:       '<path d="M3 10 12 4l9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8"/><path d="M3 20h18"/>',
      suplidores:    '<path d="M1.5 6.5h12v10h-12z"/><path d="M13.5 10h4.5l3 3.2v3.3h-7.5z"/><circle cx="6" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>',
      cuadre:        '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.5 7.5h7M8.5 12h2M13.5 12h2M8.5 16h2M13.5 16h2"/>',
      cierreCaja:    '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 14.5v2.5"/>',
      gastos:        '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
      nomina:        '<rect x="3" y="7" width="18" height="12" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 13h18"/>',
      recordatorios: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="m9.500 15 2 2 3.500-3.800"/>',
      empleados:     '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
      roi:           '<path d="M3 17 9 11l4 4 8-8"/><path d="M15 7h6v6"/>',
      prestamos:     '<path d="M12 2v20"/><path d="M17 6.5c-.8-1.4-2.5-2.2-4.8-2.2C9 4.3 7 5.6 7 7.7s1.8 3 5 3.7 5 1.5 5 3.7-2 3.4-5.2 3.4c-2.400 0-4.200-.8-5.100-2.300"/>',
      saldo:         '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v11a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z"/><circle cx="16.5" cy="14.5" r="1.2"/>',
      auditorias:    '<path d="M12 3 4 6v6c0 4.500 3.200 8.200 8 9.500 4.800-1.300 8-5 8-9.500V6z"/><path d="m8.500 12 2.500 2.500 4.500-5"/>',
      roles:         '<path d="M12 3 4 6v6c0 4.500 3.200 8.200 8 9.500 4.800-1.300 8-5 8-9.500V6z"/><circle cx="12" cy="10.500" r="2"/><path d="M8.500 16.500a3.500 3.500 0 0 1 7 0"/>',
      facturaDetail: '<path d="M6 2.500h9l4 4V21l-3-1.800-3 1.800-3-1.800-3 1.800z"/><path d="M9 9h6M9 13h6"/>',
      configuracion: '<circle cx="12" cy="12" r="3"/><path d="M19.400 15a1.700 1.700 0 0 0 .3 1.800l.1.100a2 2 0 1 1-2.800 2.800l-.1-.1a1.700 1.700 0 0 0-1.800-.3 1.700 1.700 0 0 0-1 1.500V21a2 2 0 1 1-4 0v-.1a1.700 1.700 0 0 0-1.100-1.500 1.700 1.700 0 0 0-1.800.3l-.1.100a2 2 0 1 1-2.800-2.800l.1-.1a1.700 1.700 0 0 0 .3-1.800 1.700 1.700 0 0 0-1.500-1H3a2 2 0 1 1 0-4h.1a1.700 1.700 0 0 0 1.500-1.100 1.700 1.700 0 0 0-.3-1.800l-.1-.1a2 2 0 1 1 2.800-2.800l.1.100a1.700 1.700 0 0 0 1.800.3H9a1.700 1.700 0 0 0 1-1.500V3a2 2 0 1 1 4 0v.1a1.700 1.700 0 0 0 1 1.500 1.700 1.700 0 0 0 1.800-.3l.1-.1a2 2 0 1 1 2.800 2.800l-.1.100a1.700 1.700 0 0 0-.3 1.800V9a1.700 1.700 0 0 0 1.500 1H21a2 2 0 1 1 0 4h-.1a1.700 1.700 0 0 0-1.500 1z"/>',
      cotizacion:    '<path d="M6 2.500h9l4 4V21H6z"/><path d="M14 2.500V7h5"/><path d="M9 12h7M9 16h5"/>'
    }[id];
    return this._p(p || '<circle cx="12" cy="12" r="3"/>');
  }
};

window.Responsive = Responsive;
window.NavIcons = NavIcons;
