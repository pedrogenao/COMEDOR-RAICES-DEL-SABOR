/* =====================================================================
   MÓDULO: CUENTAS PARA TRANSFERENCIAS
   Cuentas bancarias del negocio que se muestran al cliente cuando
   paga una venta por transferencia desde el Punto de Venta.
   ===================================================================== */

const CuentasModule = {
  render() {
    const cuentas = DB.get('cuentas') || [];
    const esAdmin = AuthService.tiene('cuentas.gestionar');

    return `
    <div class="panel">
      <div class="panel-head">
        <div><h3> Cuentas para Transferencias</h3><div class="desc">Estas cuentas se muestran al cliente cuando elige pagar por transferencia en el Punto de Venta.</div></div>
        ${esAdmin ? `<button class="btn btn-teal btn-sm" onclick="CuentasModule.abrirForm()">+ Nueva cuenta</button>` : ''}
      </div>
      <div class="panel-body flush table-wrap">
        <table>
          <thead><tr><th>Banco</th><th>Tipo</th><th>Número</th><th>Titular</th><th>Estado</th>${esAdmin ? '<th>Acciones</th>' : ''}</tr></thead>
          <tbody>
            ${cuentas.length ? cuentas.map(c => `
              <tr>
                <td><b>${Helpers.esc(c.banco)}</b></td>
                <td>${Helpers.esc(c.tipo || '-')}</td>
                <td>${Helpers.esc(c.numero)}</td>
                <td>${Helpers.esc(c.titular || '-')}</td>
                <td>${c.activa !== false ? '<span class="badge ok">Activa</span>' : '<span class="badge danger">Inactiva</span>'}</td>
                ${esAdmin ? `<td style="display:flex;gap:6px">
                  <button class="btn btn-outline btn-sm" onclick="CuentasModule.abrirForm(${c.id})"> Editar</button>
                  <button class="btn btn-outline btn-sm" onclick="CuentasModule.toggleActiva(${c.id})">${c.activa !== false ? ' Desactivar' : ' Activar'}</button>
                  <button class="btn btn-danger btn-sm" onclick="CuentasModule.eliminar(${c.id})"> Eliminar</button>
                </td>` : ''}
              </tr>`).join('') : Helpers.emptyRow('No hay cuentas registradas todavía', '')}
          </tbody>
        </table>
      </div>
    </div>`;
  },

  abrirForm(id) {
    if (!AuthService.tiene('cuentas.gestionar')) return Toast.show('No tienes permiso para gestionar cuentas.', 'err');
    const cuentas = DB.get('cuentas') || [];
    const c = id ? cuentas.find(x => x.id === id) : null;

    Modal.open(`
      <div class="modal-head"><h3>${c ? ' Editar cuenta' : '+ Nueva cuenta'}</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        <div class="field"><label>Banco</label><input id="ctaBanco" placeholder="Ej: Banreservas" value="${c ? Helpers.esc(c.banco) : ''}"></div>
        <div class="field"><label>Tipo de cuenta</label>
          <select id="ctaTipo">
            <option value="Ahorros" ${c?.tipo === 'Ahorros' ? 'selected' : ''}>Ahorros</option>
            <option value="Corriente" ${c?.tipo === 'Corriente' ? 'selected' : ''}>Corriente</option>
          </select>
        </div>
        <div class="field"><label>Número de cuenta</label><input id="ctaNumero" placeholder="000-000000-0" value="${c ? Helpers.esc(c.numero) : ''}"></div>
        <div class="field"><label>Titular</label><input id="ctaTitular" placeholder="Nombre del titular" value="${c ? Helpers.esc(c.titular || '') : ''}"></div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="CuentasModule.guardar(${id || 'null'})">Guardar</button>
      </div>`);
  },

  guardar(id) {
    if (!AuthService.tiene('cuentas.gestionar')) return Toast.show('No tienes permiso para gestionar cuentas.', 'err');
    const banco = document.getElementById('ctaBanco')?.value.trim();
    const tipo = document.getElementById('ctaTipo')?.value;
    const numero = document.getElementById('ctaNumero')?.value.trim();
    const titular = document.getElementById('ctaTitular')?.value.trim();

    if (!banco) return Toast.show('Indica el banco.', 'err');
    if (!numero) return Toast.show('Indica el número de cuenta.', 'err');

    const cuentas = DB.get('cuentas') || [];

    if (id) {
      const c = cuentas.find(x => x.id === id);
      if (!c) return Toast.show('Cuenta no encontrada.', 'err');
      Object.assign(c, { banco, tipo, numero, titular });
      AuditoriasModule.registrar('Cuenta de transferencia editada', { banco, numero }, 'cuentas');
    } else {
      cuentas.push({ id: DB.nextSeq('cuenta'), banco, tipo, numero, titular, activa: true });
      AuditoriasModule.registrar('Cuenta de transferencia creada', { banco, numero }, 'cuentas');
    }

    DB.save('cuentas', cuentas);
    // DB.saveAll() eliminado — el debounce de 3s agrupa las escrituras
    Modal.close();
    Toast.show('Cuenta guardada correctamente.');
    App.refresh();
  },

  toggleActiva(id) {
    if (!AuthService.tiene('cuentas.gestionar')) return Toast.show('No tienes permiso para gestionar cuentas.', 'err');
    const cuentas = DB.get('cuentas') || [];
    const c = cuentas.find(x => x.id === id);
    if (!c) return;
    c.activa = c.activa === false ? true : false;
    DB.save('cuentas', cuentas);
    // DB.saveAll() eliminado — el debounce de 3s agrupa las escrituras
    Toast.show(c.activa ? 'Cuenta activada.' : 'Cuenta desactivada.');
    App.refresh();
  },

  eliminar(id) {
    if (!AuthService.tiene('cuentas.gestionar')) return Toast.show('No tienes permiso para gestionar cuentas.', 'err');
    Modal.confirm('Eliminar cuenta', '¿Deseas eliminar esta cuenta? Esta acción no se puede deshacer.', () => {
      const cuentas = (DB.get('cuentas') || []).filter(x => x.id !== id);
      DB.save('cuentas', cuentas);
      // DB.saveAll() eliminado — el debounce de 3s agrupa las escrituras
      Toast.show('Cuenta eliminada.');
      App.refresh();
    });
  }
};
