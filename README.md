Aplicación en producción: https://ruway-tracker.vercel.app

# Ruway Tracker

Sistema web para el equipo comercial de una consultora de IA orientado al registro, control de acceso por rol, validación masiva y análisis de solicitudes de cotización.

> **Acceso demo:** Las credenciales de prueba (`admin` y `vendedor`) se entregan únicamente por el aula virtual y no forman parte del repositorio.

## Problema y usuario

El equipo comercial recibe alrededor de 35 solicitudes de cotización por semana que antes se registraban en hojas sueltas sin trazabilidad ni priorización. **Ruway Tracker** permite a los vendedores registrar y cargar solicitudes en formato CSV con validación estricta, mientras la dirección comercial (`admin`) supervisa los indicadores globales de cartera y tasa de cierre.

## Arquitectura

- **Frontend estático (`public/`)**: HTML, CSS y JavaScript modular (`ES Modules`) sin framework. Librerías cargadas por CDN con versión exacta fijada y verificación SRI (`@supabase/supabase-js@2.119.2`, `papaparse@5.5.2`, `chart.js@4.5.0`).
- **Lógica pura (`public/logic.js`)**: módulo independiente de la red y del DOM para validación de solicitudes, fechas (`America/Lima`), montos, CSV, cálculo de KPIs y sanitización contra *CSV Injection*.
- **Función serverless (`api/config.js`)**: expone exclusivamente las variables públicas `supabaseUrl`, `supabasePublishableKey` y `turnstileSiteKey` desde las variables de entorno de Vercel (con *fallback* a la clave de prueba oficial de Cloudflare Turnstile `1x00000000000000000000AA` solo fuera de producción).
- **Backend y seguridad de datos (`supabase/`)**: Supabase Auth (email/contraseña + Cloudflare Turnstile) y PostgreSQL con Row Level Security (RLS), restricciones `CHECK` y permisos `GRANT` granulares solo para el rol `authenticated`.
- **Cabeceras HTTP (`vercel.json`)**: `Content-Security-Policy`, `X-Frame-Options: DENY`, `Referrer-Policy` y `X-Content-Type-Options: nosniff`.
  - **Por qué se usa el dominio exacto de Supabase en `connect-src`**: la URL del proyecto (`https://mvxxjgqbznjjggoufuaj.supabase.co`) ya es pública porque el navegador la recibe desde `/api/config` para conectarse a Supabase Auth y Data API. Restringir `connect-src` al dominio exacto en lugar de `https://*.supabase.co` aplica el principio de mínimo privilegio y evita que un script pueda comunicarse con otros proyectos de Supabase distintos al de esta aplicación.

## Ejecución local con `vercel dev`

1. Clona el repositorio e instala las dependencias de desarrollo:
   ```bash
   npm install
   ```
2. Crea un archivo `.env` local (ignorado por Git) basado en `.env.example` con tus valores públicos:
   ```env
   SUPABASE_URL=https://tu-proyecto.supabase.co
   SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   TURNSTILE_SITE_KEY=1x00000000000000000000AA
   ```
   *(En desarrollo local, si omites `TURNSTILE_SITE_KEY`, `/api/config` utiliza automáticamente la site key de prueba oficial de Cloudflare Turnstile `1x00000000000000000000AA` que siempre aprueba).*
3. Inicia el servidor local de Vercel:
   ```bash
   npx vercel dev
   ```
4. Ejecuta las pruebas unitarias sin red:
   ```bash
   npm test
   ```

## Configuración de Supabase, Turnstile y Vercel

### 1. Base de datos en Supabase (vía SQL Editor)
La migración inicial no requiere ejecutar la CLI de Supabase; se aplica directamente desde el panel web:
1. Abre tu proyecto en Supabase y entra a **SQL Editor**.
2. Copia el contenido completo de [`supabase/migrations/20261129000001_init_ruway_tracker.sql`](supabase/migrations/20261129000001_init_ruway_tracker.sql) (sincronizado con [`supabase/schema.sql`](supabase/schema.sql)) y ejecútalo.
3. En **Authentication → Users**, crea manualmente los dos usuarios demo (`admin` y `vendedor`) marcando **Auto Confirm User** (el registro público permanece desactivado).
4. En el **SQL Editor**, asigna el rol `admin` al primer usuario (reemplaza el correo si corresponde):
   ```sql
   UPDATE public.perfiles
   SET rol = 'admin'
   WHERE id = (
     SELECT id
     FROM auth.users
     WHERE email = 'CORREO_DEL_ADMIN'
   );
   ```

### 2. Cloudflare Turnstile
1. Crea el widget en Cloudflare Turnstile apuntando al dominio de producción en Vercel.
2. Copia la **Site Key** para las variables de entorno de Vercel.
3. Una vez confirmado el dominio de producción, activa **Enable Captcha protection** en **Authentication → Attack Protection** de Supabase usando la **Secret Key** de Turnstile.

### 3. Vercel y secretos de GitHub Actions
1. Configura en Vercel (`Production`) las variables de entorno:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `TURNSTILE_SITE_KEY`
2. Para el workflow programado [`.github/workflows/keep-alive.yml`](.github/workflows/keep-alive.yml) (cada 3 días), configura en GitHub (**Settings → Secrets and variables → Actions**) los secretos:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - El workflow realiza un `POST` a `/rest/v1/rpc/keepalive` (`public.keepalive()` con `SECURITY INVOKER`, `SET search_path = ''`, que solo retorna `now()` y tiene `EXECUTE` exclusivo para `anon`) para generar actividad real en PostgreSQL y evitar la pausa por inactividad del plan gratuito sin exponer ninguna tabla.

## Formato del CSV

Columnas obligatorias (en cualquier archivo UTF-8 con o sin BOM, separador `,` o `;` autodetectado, máximo **1 MB** y **1000 filas**):

| Columna | Reglas de validación |
| --- | --- |
| `codigo` | Obligatorio, único, máximo 50 caracteres |
| `fecha_solicitud` | `DD/MM/AAAA` o `AAAA-MM-DD`, válida y no posterior a hoy (`America/Lima`) |
| `cliente` | Obligatorio, máximo 150 caracteres |
| `email` | Formato válido de correo electrónico, máximo 254 caracteres |
| `servicio` | `Consultoría IA`, `Automatización`, `Datos` o `Agentes IA` |
| `monto_estimado` | Numérico `>= 0` usando punto decimal (se quita `S/` y espacios; rechaza comas) |
| `estado` | `Nueva`, `En proceso`, `Cotizada`, `Ganada` o `Perdida` |

## SLA de respuesta y Atender hoy

El SLA de **Nueva** y **En proceso** vence el segundo día hábil posterior a la fecha de solicitud. El conteo omite sábados, domingos y los feriados configurados. La columna **SLA de respuesta** muestra texto y color según la fecha de hoy en **America/Lima**.

- **Vencida** (rojo) cuando ya pasó la fecha límite.
- **Vence pronto** (ámbar) cuando la fecha límite es hoy o el siguiente día hábil.
- **En plazo** (verde) en los demás casos.

**Atender hoy** reúne las solicitudes vencidas y próximas a vencer entre todos los registros visibles para el usuario, con independencia de los filtros de la tabla principal. Ordena por fecha límite ascendente y, en caso de empate, por monto estimado descendente. Su CSV conserva ese orden, agrega `fecha_limite` y `semaforo` y aplica la misma protección contra fórmulas que la exportación filtrada.

## Roles y permisos

| Capacidad | `admin` | `vendedor` |
| --- | --- | --- |
| Ver solicitudes | Todas | Solo propias (`owner_id = auth.uid()`) |
| Crear / editar solicitudes | Todas | Solo propias (sin cambiar `owner_id`) |
| Eliminar solicitudes | Sí | No |
| Cambiar roles en `perfiles` | Sí | No |
| KPIs en "Analizar" | Globales | Personales |
| Acceso anónimo (`anon`) | Bloqueado (`REVOKE ALL`) | Bloqueado (`REVOKE ALL`) |

## Seguridad

| Amenaza | Control implementado |
| --- | --- |
| XSS almacenado o reflejado (ej. `<script>alert(1)</script>`) | Renderizado exclusivo con `textContent` / `createElement` (cero `innerHTML`) y `Content-Security-Policy` estricta en `vercel.json`. |
| Inyección de fórmulas en CSV (`=HYPERLINK`, `+`, `-`, `@`) | `sanitizarCeldaCsv` antepone un apóstrofo (`'`) a cualquier valor exportado que empiece por `=`, `+`, `-` o `@`. |
| Acceso horizontal o escalada de privilegios (IDOR / cambio de rol) | RLS en `perfiles` y `solicitudes`, función `public.es_admin()` con `SECURITY DEFINER` y `SET search_path = ''`, trigger fuerza rol `vendedor` y `GRANT UPDATE` por columnas excluyendo `id` y `created_at`. |
| Exposición de tablas a usuarios no autenticados | `REVOKE ALL` para `anon` y `PUBLIC`; `GRANT` explícitos solo para `authenticated`. |
| Fuerza bruta o automatización en login | Cloudflare Turnstile (`captchaToken` en `signInWithPassword`) y mensajes de error genéricos sin enumeración de usuarios. |
| Exfiltración o carga de scripts maliciosos | CDN con versiones fijas y hashes SRI (`sha384`), `object-src 'none'`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`. |
| Filtración de secretos en repositorio o frontend | Ningún secreto en el repo; `/api/config` solo entrega `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` y `TURNSTILE_SITE_KEY`. |

### Revisión en Security Advisor de Supabase

El análisis de **Security Advisor** reportó **0 errores** y **2 advertencias aceptadas**:

1. **`es_admin()` ejecutable por `authenticated`**: es necesario para evaluar las políticas RLS en PostgreSQL y únicamente consulta el rol del propio usuario autenticado (`auth.uid()`), sin exponer datos de otros perfiles.
2. **Leaked password protection desactivada**: esta función depende del plan de Supabase (no disponible en el plan Free); el riesgo se mitiga usando contraseñas de 12+ caracteres para las cuentas demo, protección CAPTCHA con Cloudflare Turnstile y registro público desactivado.

## Limitaciones conocidas

- La lista de feriados del SLA está vacía por defecto. Para excluir feriados, agrega sus fechas en formato `AAAA-MM-DD` a `FERIADOS_SLA` en `public/logic.js` y vuelve a desplegar. Las fechas se mantienen manualmente.
- La aplicación asume un volumen moderado por usuario (~35 solicitudes semanales; límite de 1000 filas por carga CSV), cargando los registros visibles en memoria para filtrado y análisis inmediato.
- La validación de fecha "no posterior a hoy (`America/Lima`)" se ejecuta en `logic.js` tanto en formulario como en importación CSV (en PostgreSQL no se usa `now()` dentro de `CHECK` por no ser inmutable).
- Si un código ya fue registrado por otro vendedor (oculto por RLS), la detección ocurre al intentar insertar en base de datos (`23505`), informándose fila por fila sin interrumpir las demás filas válidas.
