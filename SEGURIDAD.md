# Seguridad de acceso — guía de instalación

Esta versión mueve la seguridad **al servidor**. Lo que antes se comprobaba en el navegador
(y se podía saltar) ahora lo decide Supabase.

## Qué hace

| Función | Cómo funciona |
|---|---|
| **4 intentos por día** | Cada usuario tiene 4 intentos fallidos al día. Al cuarto, la cuenta queda **bloqueada** hasta que el administrador la desbloquee. El contador está en el servidor: no se borra limpiando el navegador. |
| **El administrador nunca se bloquea para siempre** | Si el admin falla 4 veces entra en una **pausa de 15 minutos que se levanta sola**. Además puede levantarla al instante con el botón de Telegram. Un acierto reinicia su contador. |
| **Desbloqueo** | Configuración → *Seguridad de acceso* (botón «Desbloquear»), o el botón **🔓 Desbloquear** del aviso de Telegram, o los comandos `/bloqueados` y `/desbloquear usuario` en el chat del bot. |
| **Aviso por Telegram** | Usuario NO registrado, cuenta bloqueada, admin en pausa, intento en cuenta bloqueada o deshabilitada, inicio de sesión del admin desde una red nueva, un empleado intentando usar funciones de admin. |
| **Amenazas a los datos** | La base de datos vigila y avisa: borrado masivo (se bloquea y guarda copia), intento de cambiar roles o permisos, de ascender a administrador, de tocar una cuenta de administrador, contraseñas cambiadas, nuevo administrador. |
| **Base cerrada** | La llave pública ya no lee ni escribe nada sin una sesión válida. Las contraseñas (hash) y el token de Telegram salieron de las tablas que el navegador puede leer. |
| **Red bloqueada** | 20 intentos fallidos en un día desde la misma red la bloquean 1 hora (no afecta al administrador). |
| **Sesión** | Dura 12 horas y se cierra tras 30 minutos sin actividad (`_IDLE_MIN` en `public/js/app.js`, `0` lo desactiva). |
| **Mensajes** | «Usuario o contraseña incorrectos» es igual para usuario inexistente o clave mala: no revela quién existe. |

## Instalación (en este orden)

> Hazlo en un momento tranquilo y **sin cerrar tu sesión de administrador actual** hasta terminar.
> El paso 3 cierra la base: la versión vieja de la página deja de funcionar, por eso el paso 4 va justo después.

### 1. Bot de Telegram
1. En Telegram abre **@BotFather** → `/newbot` → copia el **token**.
2. Escríbele cualquier mensaje a tu bot. Luego abre `https://api.telegram.org/bot<TOKEN>/getUpdates` y copia el número de `"chat":{"id": …}` (tu **Chat ID**).
   Si ya tenías Telegram configurado en la app, se conserva y no tienes que repetirlo.

### 2. Subir la función segura a Supabase
**Con el panel (sin instalar nada):**
1. Supabase → **Edge Functions** → *Deploy a new function* → *Via Editor*.
2. El panel le pone un nombre automático (en tu caso `super-service`) y no se puede cambiar: **no importa**, el proyecto ya está configurado con ese nombre. Pega todo el contenido de `supabase/functions/secure/index.ts`.
   Si tu función quedó con otro nombre, cámbialo en dos sitios: `SECURE_FN_URL` en `database/supabase-config.js` y `functions_url` en `database/security_setup.sql`.
3. En los ajustes de la función **desactiva «Verify JWT»** (es necesario: el login ocurre antes de tener sesión).
4. *Deploy*.

**Con la línea de comandos:** `supabase functions deploy secure --no-verify-jwt` (en ese caso el nombre será `secure`; ajusta las dos direcciones de arriba).

*(Opcional, recomendado)* Supabase → Edge Functions → **Secrets** → añade
`ALLOWED_ORIGINS` = `https://tu-sitio.onrender.com` (la dirección de tu página; varias separadas por coma).

### 3. Ejecutar el SQL
Supabase → **SQL Editor** → *New query* → pega **todo** `database/security_setup.sql` → **Run**.
Se puede ejecutar más de una vez sin problema. Al terminar:
- Las contraseñas pasan a una tabla privada (tus usuarios y claves actuales siguen funcionando).
- El token de Telegram que estuviera guardado pasa a una tabla privada.
- Se borran las banderas de bloqueo de la versión anterior.

### 4. Publicar la nueva versión de la página
Sube este proyecto completo a tu hosting (Render/Netlify) como siempre.
La primera vez, pulsa *Ctrl+F5* (o abre en ventana privada) para evitar la copia vieja.

### 5. Primer ingreso y Telegram
1. Entra con tu usuario y clave de siempre.
2. **Configuración → Notificaciones por Telegram** → pega token y Chat ID → *Guardar Telegram* → *Enviar prueba*.
   Al guardar se activa automáticamente el botón de desbloqueo del chat.
3. Prueba segura: en una ventana privada intenta entrar 4 veces con un usuario inventado. Debe llegarte el aviso a Telegram.

## Si alguien queda fuera (emergencia)
En orden de comodidad:
1. **Admin en pausa:** espera 15 minutos, o pulsa **🔓** en el aviso de Telegram.
2. **Empleado bloqueado:** Configuración → Seguridad de acceso → *Desbloquear* (o botón de Telegram).
3. **Nadie puede entrar o Telegram no responde:** Supabase → SQL Editor:
   ```sql
   update public.login_security set locked = false, locked_until = null, attempts = 0;
   update public.ip_security    set blocked_until = null, attempts = 0;
   ```
4. **Olvidó la clave el único administrador:** en el SQL Editor pon una clave temporal (el sistema la convierte a hash segura en el primer ingreso; cámbiala luego en Configuración):
   ```sql
   update public.user_secrets set password = 'ClaveTemporal-2026!' where username = 'tu_usuario_admin';
   update public.login_security set locked = false, locked_until = null, attempts = 0;
   ```

## Si no entra nadie después de instalar
- Mensaje «No hay conexión con el servidor»: la función no está desplegada, se llama distinto a como está en `supabase-config.js`, o tiene *Verify JWT* activado. Revisa el paso 2.
- «Sesión no válida» al instante: el SQL del paso 3 no se ejecutó completo. Ejecútalo de nuevo.
- Para volver atrás por completo: restaura la versión anterior de la página y ejecuta en el SQL Editor
  `create policy "Acceso total (anon)" on public.app_data for all using (true) with check (true);`
  (no recomendado: deja la base abierta otra vez).

## Ajustes (valores al inicio de `supabase/functions/secure/index.ts`)
`MAX_INTENTOS` (4) · `PAUSA_ADMIN_MIN` (15) · `MAX_IP` (20) · `SESION_HORAS` (12).
Después de cambiarlos, vuelve a desplegar la función.

## Límites que conviene conocer
- **Los permisos por módulo** (qué ve cada rol) se aplican en la pantalla. En la base, cualquier usuario con sesión válida puede leer los datos del negocio; lo que el servidor sí impide es que un empleado cambie roles, se ascienda a administrador, toque cuentas de admin, borre o vacíe datos en masa.
- **El PIN de un solo uso** sigue funcionando como antes (se calcula en el navegador).
- **Pausa del administrador:** quien intente adivinar la clave del admin solo puede hacer 4 intentos cada 15 minutos y recibes aviso cada vez; usa una clave larga (12+ caracteres).
- **No publiques** las carpetas `supabase/` ni `database/*.sql` si puedes evitarlo: en Netlify ya quedan ocultas; en otros hostings quítalas del repositorio público.
