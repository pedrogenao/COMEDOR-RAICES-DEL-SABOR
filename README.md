# Minimarket Cibao Sur — Sistema de gestión

Aplicación web (HTML + JavaScript, sin compilación) para el punto de venta y la
administración del negocio: ventas, productos, clientes, créditos, abonos, caja,
nómina, suplidores, préstamos, ROI y **roles con permisos por módulo y por función**.

Los datos viven en Supabase (tabla `app_data`). El sistema no necesita servidor
propio: son archivos estáticos.

---

## Pantalla de clientes (usuario «anuncion»)

Monitor para que el cliente vea los precios, su pedido y su devuelta. Se maneja con un
usuario de rol **Pantalla de cliente** (ese usuario solo puede ver esa pantalla).

**Crear el usuario `anuncion`** (una sola vez, con sesión de administrador):

1. Entra como administrador (la primera vez después de subir esta versión; así queda
   guardado el rol nuevo).
2. **Empleados → Nuevo empleado**: usuario `anuncion`, contraseña de al menos 6
   caracteres, rol **Pantalla de cliente** (salario 0).
3. En el monitor del cliente abre la app, inicia sesión con `anuncion` y toca ⛶ para
   pantalla completa.

**Qué ve el cliente**

- **Menú**: cinta dorada con todos los platos y sus precios en movimiento, el
  **Plato top del día** (el más vendido hoy, sin contar bebidas ni facturas anuladas;
  si aún no hay ventas muestra el «Plato del día») y el menú ordenado por categoría.
- **Venta**: cuando el cajero toca una categoría o agrega platos, el monitor muestra
  los platos de esa categoría, el pedido del cliente, el **total**, **con cuánto paga**
  y la **devuelta** (o cuánto falta).
- **Al guardar la venta**: unos segundos de «¡Gracias por su compra!» con su resumen y
  vuelve solo al menú, con el plato top actualizado.

**Notas**

- El monitor no se cierra por inactividad y no muestra avisos internos (pagos a
  suplidores, nómina, etc.).
- La sesión del servidor dura 12 horas: al día siguiente hay que volver a entrar con `anuncion`.
- Mismo equipo (dos pestañas o dos monitores) → se actualiza al instante. Equipos
  distintos → en aproximadamente 1 segundo.
- Los permisos del rol se pueden ajustar en **Roles y Usuarios**.

---

## Qué se corrigió en esta versión

**1. El rol nuevo no se aplicaba al usuario.**
Al cambiar el rol de una persona, el sistema conservaba los *ajustes individuales*
que esa persona tenía del rol anterior. Como los ajustes individuales tienen
prioridad sobre el rol, el rol nuevo quedaba anulado en la práctica.
Ahora, al cambiar de rol esos ajustes se limpian y el rol se aplica completo
(queda registrado en Auditorías cuántos ajustes se limpiaron).

**2. La sesión se quedaba congelada con el rol viejo.**
Los permisos se leían del rol guardado en la sesión del navegador, y solo se
refrescaban si llegaba un evento de tiempo real o si la persona recargaba.
Ahora el rol se lee siempre del usuario en la base de datos, y cada 15 segundos
(al volver a la pestaña, al recuperar conexión y al enfocar la ventana) se
compara la sesión con la base: si el rol o los permisos cambiaron, el menú y la
pantalla se reconstruyen solos, con un aviso. No hay que recargar nada.

**3. Los roles nuevos no heredaban sus funciones.**
La herencia de funciones (abrir caja, anular facturas, etc.) se ejecutaba una
sola vez en la vida de la base. Un rol creado después se quedaba con los módulos
pero sin las funciones. Ahora la herencia se revisa rol por rol.

**4. Usuario sin módulos = pantalla en blanco.**
Si alguien no tenía ningún módulo asignado, el sistema intentaba abrir el panel,
lo bloqueaba y dejaba el área vacía. Ahora se muestra una pantalla clara
("Tu cuenta no tiene módulos asignados") con el rol actual y el botón de salir.

**5. Nuevo: cada usuario ve su propio acceso.**
Al tocar su nombre en el menú lateral se abre **Mi acceso**: los módulos y las
funciones que tiene permitidos, en claro.

**6. Interfaz renovada y totalmente responsive.**
Azul marino y blanco, tipografía Inter, tarjetas y tablas más limpias, menú
lateral en escritorio y **barra de navegación inferior en el móvil** con los
módulos permitidos. La pantalla de Roles y Usuarios se rehizo: tarjetas por rol
y editor de permisos por usuario con resultado en vivo (Puede / No puede).

**7. Seguridad de inicio de sesión reforzada.**
- Máximo **4 intentos fallidos por día** por usuario.
- Al superarlo, la cuenta queda **bloqueada** hasta que un administrador la
  desbloquee en **Configuración → Seguridad — Cuentas bloqueadas por intentos**.
- Notificación por **Telegram** cuando:
  - Alguien intenta entrar con un **usuario no registrado**.
  - Una cuenta está a punto de bloquearse o queda bloqueada por intentos.
- Las alertas usan el mismo bot/chat configurado en Notificaciones por Telegram.

**8. Protección de datos y anti-manipulación.**
- Escrituras a colecciones críticas (`usuarios`, `roles`, `empresa`, etc.)
  requieren sesión válida; se bloquean y se notifican por Telegram si alguien
  intenta modificarlas sin estar autenticado.
- Las sesiones llevan un token de integridad: una sesión inventada a mano en
  el navegador se detecta y se cierra.
- Exportar o restaurar respaldos solo lo puede hacer un **administrador**
  con sesión activa.
- Alerta por Telegram ante intentos de escritura no autorizados o restauración.

**9. Pago por transferencia más profesional.**
- Modal con tarjetas de cuenta seleccionables, monto destacado, icono de banco
  y botón para **copiar el número de cuenta** al portapapeles.

---

## Cómo se decide un permiso

1. Si el rol es **Administrador** → todo permitido.
2. Los permisos que nunca se delegan (Roles y Usuarios, promover admin) → solo admin.
3. **Ajuste individual** del usuario (Permitir / Denegar).
4. **Permisos del rol**.

En la pantalla *Roles y Usuarios*:

- **Permisos por rol**: marca los módulos y las funciones de cada rol.
- **Usuarios y su acceso**: busca a la persona y abre *Ver / editar* para
  permitir o denegar funciones solo para ella. Lo que dejes en "Según su rol"
  sigue la matriz del rol.

Los cambios se aplican al instante y quedan registrados en Auditorías.

---

## Probarlo en tu computadora

Opción rápida (Python):

    python3 -m http.server 3000

Opción con Node:

    npm install
    npm start

Abre http://localhost:3000

> Importante: ábrelo con un servidor (http://), no con doble clic en el archivo,
> porque los módulos se cargan como scripts y el navegador los bloquea desde file://.

---

## Subirlo a GitHub

1. Crea un repositorio nuevo y vacío.
2. En la carpeta del proyecto:

       git init
       git add .
       git commit -m "Sistema con roles y permisos corregidos"
       git branch -M main
       git remote add origin https://github.com/TU-USUARIO/TU-REPO.git
       git push -u origin main

El archivo `.gitignore` ya deja fuera lo que no debe subirse.

---

## Publicarlo en Render

1. Entra a Render → **New +** → **Static Site**.
2. Conecta el repositorio de GitHub.
3. Render detecta `render.yaml` automáticamente. Si te pide los datos a mano:
   - **Build Command**: (vacío)
   - **Publish Directory**: `.`
4. **Create Static Site**. En un minuto tienes la URL pública.

Cada `git push` a `main` vuelve a publicar. También puedes usar Netlify: el
proyecto incluye `netlify.toml`.

---

## Base de datos

La conexión está en `database/supabase-config.js`:

    const SUPABASE_URL = '...';
    const SUPABASE_ANON_KEY = '...';

Si cambias de proyecto de Supabase, solo edita esas dos líneas. El sistema crea
las claves que falten la primera vez que abre, y completa los roles nuevos sin
tocar los datos existentes.

**Recomendación de seguridad:** al ser una aplicación sin servidor propio, la
llave pública de Supabase viaja al navegador. Para un negocio con clientes,
conviene activar las políticas de acceso (RLS) en la tabla `app_data` y usar
Supabase Auth para las cuentas, en lugar de guardar los usuarios dentro de la
misma tabla. Está fuera del alcance de esta entrega, pero es el siguiente paso
natural si el sistema se abre a clientes.

---

## Estructura

    index.html                 Pantalla de entrada y estructura general
    public/css/styles.css      Estilos base
    public/css/responsive.css  Ajustes de móvil y tablet
    public/css/modern.css      Capa visual nueva (azul marino y blanco)
    public/js/app.js           Arranque, sesión y vigilancia de permisos
    public/js/router.js        Navegación, menú lateral y barra del móvil
    public/js/helpers.js       Utilidades, catálogo de módulos y permisos
    modules/auth/              Login, contraseñas y motor de permisos
    modules/roi/roles.module.js  Pantalla de Roles y Usuarios
    modules/...                Un módulo por área del negocio
    database/                  Conexión y sincronización con Supabase
    render.yaml                Configuración de Render

---

## Política de devoluciones en el código QR

La política y las reglas **ya no se imprimen en la factura**: el cliente las ve solo al
escanear el código QR del ticket.

- Se edita en **Configuración → Datos de la empresa → Política de devoluciones y reglas** (máx. 500 caracteres).
- Si se deja vacío se usa un texto profesional por defecto (24 horas, verificar pedido/pago/devuelta,
  quejas al teléfono del negocio).
- El QR se genera dentro del navegador (`public/js/qrcode.js`, librería MIT *qrcode-generator* 2.0.4):
  funciona sin internet y no envía datos de la venta a ningún servicio externo.
- El QR ya no incluye el nombre del cliente ni el total de la factura.

---

## Seguridad de acceso (servidor)

Límite de 4 intentos por día con bloqueo hasta que el administrador desbloquee (el administrador
solo entra en una pausa de 15 min, nunca queda fuera), alertas por Telegram, detección de amenazas
a los datos y base cerrada con sesiones. **Lee `SEGURIDAD.md` para instalarlo paso a paso**
(función `supabase/functions/secure` + `database/security_setup.sql`).
