/* =====================================================================
   MÓDULO: ROUTER
   ===================================================================== */

const Router = {
  currentRoute: 'dashboard',
  _params: null,

  routes: {
    dashboard: { module: DashboardModule, template: DashboardModule.render },
    ventas: { module: VentasModule, template: VentasTemplates.main, init: VentasModule.init },
    pantalla: { module: PantallaModule, template: PantallaModule.render, init: function () { PantallaModule.init(); } },
    historial: { module: HistorialModule, template: HistorialModule.render, init: function () { HistorialModule.filterHist(); } },
    productos: { module: ProductosModule, template: ProductosModule.render },
    clientes: { module: ClientesModule, template: ClientesModule.render },
    creditos: { module: CreditosModule, template: CreditosModule.render, init: function () { DateFilter.apply('cre'); } },
    abonos: { module: AbonosModule, template: AbonosModule.render, init: function () { DateFilter.apply('abo'); } },
    pagos: { module: PagosModule, template: PagosModule.render, init: function () { DateFilter.apply('pag'); } },
    cuentas: { module: CuentasModule, template: CuentasModule.render },
    suplidores: { module: SuplidoresModule, template: SuplidoresModule.render, init: function () { DateFilter.apply('sup'); } },
    gastos: { module: GastosModule, template: GastosModule.render, init: function () { DateFilter.apply('gas'); } },
    recordatorios: { module: RecordatoriosModule, template: RecordatoriosModule.render },
    nomina: { module: NominaModule, template: NominaModule.render, init: function () { DateFilter.apply('nom'); } },
    cuadre: { module: CajaModule, template: CajaModule.renderCuadre },
    cierreCaja: { module: CajaModule, template: CajaModule.renderCierre },
    empleados: { module: EmpleadosModule, template: EmpleadosModule.render },
    roi: { module: RoiModule, template: RoiModule.render },
    prestamos: { module: PrestamosModule, template: PrestamosModule.render },
    saldo: { module: SaldoModule, template: SaldoModule.render },
    auditorias: { module: AuditoriasModule, template: AuditoriasModule.render },
    roles: { module: RolesModule, template: RolesModule.render },
    configuracion: { module: ConfiguracionModule, template: ConfiguracionModule.render, init: function () { ConfiguracionModule.cargarSeguridad(); } },
    // ⭐ COTIZACION - UN SOLO REGISTRO
    cotizacion: { 
      module: CotizacionModule, 
      template: CotizacionModule.render,
      init: function() {
        // Esperar a que el DOM esté listo
        setTimeout(function() {
          if (typeof CotizacionModule.init === 'function') {
            CotizacionModule.init();
          }
        }, 200);
      }
    },
    facturaDetail: { 
      module: FacturaDetailModule, 
      template: () => {
        const id = Router._params?.id || null;
        if (typeof FacturaDetailModule !== 'undefined' && FacturaDetailModule.render) {
          return FacturaDetailModule.render(id);
        }
        return `<div class="panel"><div class="panel-body" style="text-align:center;padding:40px;color:var(--muted)">Cargando detalle de factura...</div></div>`;
      } 
    }
  },

  // ⭐ MÉTODO GO MEJORADO CON SOPORTE PARA PARÁMETROS
  go(route, param) {
    // Guardar parámetro si existe
    this._params = param ? { id: param } : null;

    if (!AuthService.can(route)) {
      Toast.show('No tienes permiso para ver ese módulo.', 'err');
      // Lo llevamos al primer módulo que sí puede ver; si no tiene ninguno,
      // se muestra la pantalla de "sin acceso" en vez de dejarlo en blanco.
      const alt = MODULES.find(m => !INTERNAL_MODULES.includes(m.id) && AuthService.can(m.id));
      if (alt && alt.id !== route) return this.go(alt.id);
      if (typeof App !== 'undefined' && typeof App.sinAcceso === 'function') App.sinAcceso();
      return;
    }
    // Al cambiar de pantalla, los filtros de fecha vuelven al día actual
    if (this.currentRoute !== route) DateFilter.reset();
    // Si el cajero se va del punto de venta, el monitor del cliente vuelve al menú
    if (this.currentRoute === 'ventas' && route !== 'ventas' && typeof PantallaModule !== 'undefined') PantallaModule.publicarMenu();
    this.currentRoute = route;
    this._marcarActivo();
    Responsive.closeMenu();
    window.scrollTo(0, 0);

    const m = MODULES.find(x => x.id === route);
    document.getElementById('pageTitle').textContent = m ? m.label : 'Panel';
    document.getElementById('pageCrumb').textContent = m ? m.group : '';

    const routeConfig = this.routes[route];
    if (routeConfig) {
      // Ejecutar template preservando el contexto del módulo (evita perder "this")
      let templateResult;
      try {
        if (typeof routeConfig.template === 'function') {
          templateResult = routeConfig.module
            ? routeConfig.template.call(routeConfig.module)
            : routeConfig.template();
        } else {
          templateResult = routeConfig.template;
        }
      } catch (err) {
        console.error('Error renderizando ruta', route, err);
        templateResult = `<div class="panel"><div class="panel-body" style="padding:24px;color:var(--danger)">Error al cargar el módulo. Revisa la consola.</div></div>`;
      }

      document.getElementById('content').innerHTML = templateResult || '';

      if (routeConfig.init) {
        setTimeout(() => routeConfig.init.call(routeConfig.module), 50);
      }
    } else {
      document.getElementById('content').innerHTML = '<p>Módulo no encontrado.</p>';
    }
    App.updateCajaStatus();
  },

  // Repinta la pantalla actual SIN mover al usuario: conserva scroll, foco,
  // filtros de fecha y lo escrito en campos con id. Lo usa el tiempo real.
  repaint() {
    const route = this.currentRoute;
    const cfg = this.routes[route];
    const c = document.getElementById('content');
    if (!cfg || !c) return;

    const scroll = window.scrollY;
    const snap = {};
    c.querySelectorAll('input[id],select[id],textarea[id]').forEach(el => {
      snap[el.id] = (el.type === 'checkbox' || el.type === 'radio') ? { checked: el.checked } : { value: el.value };
    });
    const act = document.activeElement;
    const actId = act && act.id && c.contains(act) ? act.id : null;
    const selIni = act && typeof act.selectionStart === 'number' ? act.selectionStart : null;
    const selFin = act && typeof act.selectionEnd === 'number' ? act.selectionEnd : null;

    let html;
    try {
      html = typeof cfg.template === 'function'
        ? (cfg.module ? cfg.template.call(cfg.module) : cfg.template())
        : cfg.template;
    } catch (err) {
      console.error('Error repintando ruta', route, err);
      return;                       // no destruir lo que ya se ve
    }
    c.innerHTML = html || '';

    const restaurar = () => {
      Object.keys(snap).forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        if ('checked' in snap[id]) el.checked = snap[id].checked;
        else if (el.value !== snap[id].value) el.value = snap[id].value;
      });
      if (actId) {
        const el = document.getElementById(actId);
        if (el) {
          el.focus();
          try { if (selIni !== null) el.setSelectionRange(selIni, selFin); } catch { /* tipos sin selección */ }
        }
      }
      window.scrollTo(0, scroll);
    };
    restaurar();
    if (cfg.init) setTimeout(() => { cfg.init.call(cfg.module); restaurar(); }, 50);
    App.updateCajaStatus();
  },

  // Módulos internos que nunca deben aparecer en el menú lateral
  // (se acceden desde otras pantallas, p. ej. detalle de factura).
  _ocultosEnMenu: INTERNAL_MODULES,

  renderNav() {
    const groups = {};
    MODULES.forEach(m => {
      // Solo módulos con permiso explícito y que no sean vistas internas
      if (this._ocultosEnMenu.includes(m.id)) return;
      if (!AuthService.can(m.id)) return;
      (groups[m.group] = groups[m.group] || []).push(m);
    });
    // Orden de los grupos en el menú: primero lo del día a día, al final la administración
    const ORDEN = ['General', 'Operaciones', 'Caja', 'Administración'];
    const grupos = Object.keys(groups).sort((a, b) => {
      const ia = ORDEN.indexOf(a), ib = ORDEN.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    let html = '';
    grupos.forEach(g => {
      html += `<div class="nav-section-label">${Helpers.esc(g)}</div>`;
      groups[g].forEach(m => {
        html += `<div class="nav-item" data-route="${m.id}" title="${Helpers.esc(m.label)}" onclick="Router.go('${m.id}')">` +
          `<span class="ic">${NavIcons.get(m.id)}</span><span class="lbl">${Helpers.esc(m.label)}</span></div>`;
      });
    });
    const sideNav = document.getElementById('sideNav');
    if (sideNav) sideNav.innerHTML = html;
    this._marcarActivo();
    this.renderMobileNav();
  },

  // Marca el módulo actual en el menú lateral y en la barra del móvil
  _marcarActivo() {
    document.querySelectorAll('.nav-item').forEach(n => {
      const on = n.dataset.route === this.currentRoute;
      n.classList.toggle('active', on);
      if (on) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current');
    });
    document.querySelectorAll('.mnav-item').forEach(n => n.classList.toggle('active', n.dataset.route === this.currentRoute));
  },

  // Barra inferior del móvil: solo los módulos permitidos
  renderMobileNav() {
    const cont = document.getElementById('mobileNav');
    if (!cont) return;
    const permitidos = MODULES.filter(m => !this._ocultosEnMenu.includes(m.id) && AuthService.can(m.id));
    const principales = permitidos.slice(0, 4);
    cont.innerHTML = principales.map(m => `
      <button class="mnav-item" type="button" data-route="${m.id}" onclick="Router.go('${m.id}')" title="${Helpers.esc(m.label)}">
        <span class="ic">${NavIcons.get(m.id)}</span><span class="lbl">${Helpers.esc(m.label.split(' ')[0])}</span>
      </button>`).join('') + (permitidos.length > 4 ? `
      <button class="mnav-item" type="button" onclick="Responsive.toggleMenu()" title="Todos los módulos">
        <span class="ic">${NavIcons.get('menu')}</span><span class="lbl">Más</span>
      </button>` : '');
    cont.querySelectorAll('.mnav-item[data-route]').forEach(b => b.classList.toggle('active', b.dataset.route === this.currentRoute));
  }
};