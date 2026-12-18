/* =====================================================================  
   MÓDULO: CLIENTES - Gestión de clientes  
   ===================================================================== */  

const ClientesModule = {  
  render() {  
    const list = DB.get('clientes');  
    return `<div class="panel"><div class="panel-head"><div><h3>Clientes</h3><div class="desc">${list.length} cliente(s)</div></div>  
      ${AuthService.tiene('clientes.guardar') ? `<button class="btn btn-teal btn-sm" onclick="ClientesModule.formCliente()">+ Nuevo cliente</button>` : ''}</div>  
      <div class="panel-body flush table-wrap"><table><thead><tr><th>Nombre</th><th>Teléfono</th><th>Límite crédito</th><th>Saldo crédito</th><th>Fecha límite</th><th>Acciones</th></tr></thead>  
      <tbody>${list.length ? list.map(c => `<tr><td><b>${Helpers.esc(c.nombre)}</b></td><td>${Helpers.esc(c.telefono || '—')}</td>  
      <td>${Helpers.fmt(c.limiteCredito || 0)}</td><td>${Helpers.fmt(c.saldoCredito || 0)}</td>  
      <td>${c.fechaLimite ? ClientesModule.formatearFecha(c.fechaLimite) : '—'}</td>  
      <td>${AuthService.tiene('clientes.guardar') ? `<button class="icon-btn" onclick="ClientesModule.formCliente(${c.id})">✏️</button>` : ''}  
      ${AuthService.tiene('clientes.eliminar') ? `<button class="icon-btn" onclick="ClientesModule.eliminarCliente(${c.id})">🗑️</button>` : ''}</td></tr>`).join('') : Helpers.emptyRow('No hay clientes', '')}</tbody></table></div></div>`;  
  },  

  formatearFecha(fechaISO) {  
    if (!fechaISO) return '—';  
    try {  
      const fecha = new Date(fechaISO + 'T00:00:00');  
      const dia = String(fecha.getDate()).padStart(2, '0');  
      const mes = String(fecha.getMonth() + 1).padStart(2, '0');  
      const anio = fecha.getFullYear();  
      return `${dia}/${mes}/${anio}`;  
    } catch (e) {  
      return fechaISO;  
    }  
  },  

  formCliente(id) {  
    if (!AuthService.tiene('clientes.guardar')) return Toast.show('No tienes permiso para crear o editar clientes.', 'err');
    const clientes = DB.get('clientes');  
    const c = id ? clientes.find(x => x.id === id) : null;  
    Modal.open(`<div class="modal-head"><h3>${c ? 'Editar' : 'Nuevo'} cliente</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>  
    <div class="modal-body">  
      <div class="field"><label>Nombre completo</label><input id="cNombre" value="${c ? Helpers.esc(c.nombre) : ''}" oninput="this.value = this.value.toUpperCase()"></div>  
      <div class="field"><label>Teléfono</label><input id="cTel" value="${c ? Helpers.esc(c.telefono || '') : ''}" oninput="ClientesModule.formatTelefono(this)" maxlength="12"></div>  
      <div class="field"><label>Límite de crédito</label><input type="number" id="cLimite" value="${c && c.limiteCredito ? c.limiteCredito : ''}" step="0.01" placeholder=></div>  
      <div class="field"><label>Fecha límite</label><input type="date" id="cFechaLimite" value="${c && c.fechaLimite ? c.fechaLimite : ''}"></div>  
    </div>  
    <div class="modal-foot"><button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>  
    <button class="btn btn-teal" onclick="ClientesModule.saveCliente(${id || 'null'})">Guardar</button></div>`);  
  },  

  formatTelefono(input) {  
    // Eliminar todos los caracteres no numéricos  
    let value = input.value.replace(/\D/g, '');  
    
    // Limitar a 10 dígitos (formato XXX-XXX-XXXX)  
    if (value.length > 10) {  
      value = value.slice(0, 10);  
    }  
    
    // Aplicar formato automático  
    if (value.length >= 7) {  
      value = value.slice(0, 3) + '-' + value.slice(3, 6) + '-' + value.slice(6);  
    } else if (value.length >= 4) {  
      value = value.slice(0, 3) + '-' + value.slice(3);  
    }  
    
    input.value = value;  
  },  

  saveCliente(id) {  
    if (!AuthService.tiene('clientes.guardar')) return Toast.show('No tienes permiso para crear o editar clientes.', 'err');
    const nombreInput = document.getElementById('cNombre');  
    const nombre = nombreInput.value.trim().toUpperCase();  
    if (!nombre) return Toast.show('El nombre es obligatorio.', 'err');  
    
    const telefonoInput = document.getElementById('cTel');  
    const telefono = telefonoInput.value.trim();  
    
    // Validar formato de teléfono (XXX-XXX-XXXX)  
    if (telefono && !/^\d{3}-\d{3}-\d{4}$/.test(telefono)) {  
      return Toast.show('Formato de teléfono inválido. Use: 829-222-2842', 'err');  
    }  
    
    const clientes = DB.get('clientes');  
    const data = {  
      nombre,  
      telefono: telefono,  
      limiteCredito: parseFloat(document.getElementById('cLimite').value) || 0,  
      fechaLimite: document.getElementById('cFechaLimite').value || null  
    };  
    
    if (id) {  
      const clienteExistente = clientes.find(x => x.id === id);  
      if (clienteExistente) {  
        Object.assign(clienteExistente, data);  
        Toast.show('Cliente actualizado.');  
        AuditoriasModule.registrar('Cliente actualizado', {  
          nombre: data.nombre,  
          limiteCredito: data.limiteCredito,  
          fechaLimite: data.fechaLimite  
        }, 'clientes');  
      }  
    } else {  
      data.id = DB.nextSeq('cliente');  
      data.saldoCredito = 0;  
      clientes.push(data);  
      Toast.show('Cliente creado.');  
      AuditoriasModule.registrar('Cliente creado', {  
        nombre: data.nombre,  
        limiteCredito: data.limiteCredito,  
        fechaLimite: data.fechaLimite  
      }, 'clientes');  
    }  
    
    DB.save('clientes', clientes);  
    Modal.close();  
    App.refresh();  
  },  

  eliminarCliente(id) {  
    if (!AuthService.tiene('clientes.eliminar')) return Toast.show('No tienes permiso para eliminar clientes.', 'err');
    const clientes = DB.get('clientes');  
    const cliente = clientes.find(x => x.id === id);  
    
    Modal.confirm('Eliminar cliente', '¿Deseas eliminar este cliente?', () => {  
      let clientesActualizados = DB.get('clientes');  
      clientesActualizados = clientesActualizados.filter(x => x.id !== id);  
      DB.save('clientes', clientesActualizados);  
      Toast.show('Cliente eliminado.');  
      
      if (cliente) {  
        AuditoriasModule.registrar('Cliente eliminado', {  
          nombre: cliente.nombre,  
          limiteCredito: cliente.limiteCredito,  
          fechaLimite: cliente.fechaLimite  
        }, 'clientes');  
      }  
      
      App.refresh();  
    });  
  }  
};