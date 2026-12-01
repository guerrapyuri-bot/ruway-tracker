# Registro de desarrollo asistido por IA (`docs/agente.md`)

## Prompt original recibido

> Actúa como desarrollador web senior especializado en seguridad. Antes de escribir código, propón un plan de implementación (máximo 10 puntos) y espera mi aprobación. Si algo no puedes hacer o verificar, dímelo; no lo des por hecho ni inventes resultados.
>
> CONTEXTO (escenario ficticio): "Ruway Tracker" es una app para el equipo comercial de una consultora de IA que recibe unas 35 solicitudes de cotización por semana, las registra en hojas sueltas y no sabe cuáles atender primero. Objetivo: registrar o cargar solicitudes, controlar quién ve qué y obtener indicadores útiles.
>
> 0. ESTADO ACTUAL (ya configurado por mí; no lo vuelvas a crear)
> - Entorno: Windows, Node.js 24, Git 2.54. Trabaja en esta carpeta (ruway-tracker) y usa comandos compatibles con Windows.
> - GitHub: repositorio público y vacío https://github.com/guerrapyuri-bot/ruway-tracker (rama main).
> - Supabase: proyecto existente "ruway-tracker" en South America (São Paulo), plan Free. Data API activa, RLS automático en tablas nuevas, tablas nuevas NO expuestas automáticamente a la Data API, registro público desactivado y "Confirm email" activo. No crees otro proyecto: enlaza este y pídeme el project ref.
> - Vercel: cuenta Hobby conectada a GitHub (guerrapyuri-bot). El proyecto de Vercel aún no existe.
> - Cloudflare Turnstile: widget creado para el hostname ruway-tracker.vercel.app. El CAPTCHA todavía NO está activado en Supabase; lo activaré yo cuando el dominio de producción esté confirmado.
> - Te daré la Project URL, la publishable key (sb_publishable_...) y la site key de Turnstile cuando las pidas. La secret key de Turnstile y las claves secretas de Supabase no te las daré y no las necesitas.
>
> 1. ARQUITECTURA
> - Frontend estático: HTML, CSS y JavaScript sin framework. Librerías por CDN con versión fija (nunca @latest): supabase-js v2, PapaParse y Chart.js.
> - Backend: Supabase (Auth + Postgres). Despliegue en Vercel.
> - La Project URL de Supabase, la publishable key y la site key de Turnstile se leen de variables de entorno de Vercel mediante una función /api/config que devuelve solo esos tres valores públicos. Ningún valor real va en el repositorio: crea .env.example sin valores y agrega .env y .vercel a .gitignore. Nunca uses claves secretas ni la service_role key en el frontend.
> - Para desarrollo local, usa la site key de prueba de Cloudflare Turnstile que siempre aprueba (documentada por Cloudflare para testing), configurable por variable de entorno. En producción se usa la site key real.
>
> 2. BASE DE DATOS (supabase/schema.sql, también como migración en supabase/migrations/)
> - Tabla perfiles: id (uuid, FK a auth.users), nombre, rol ('admin' | 'vendedor', por defecto 'vendedor').
> - Trigger que crea la fila en perfiles cuando se crea un usuario en auth.users.
> - Función es_admin() con SECURITY DEFINER y search_path fijo, para usarla en las políticas sin recursión.
> - Tabla solicitudes: uuid como clave primaria; codigo (texto, único); fecha_solicitud (date); cliente; email; servicio; monto_estimado (numeric); estado; owner_id (uuid, por defecto auth.uid()); created_at.
> - Restricciones CHECK: servicio en (Consultoría IA, Automatización, Datos, Agentes IA); estado en (Nueva, En proceso, Cotizada, Ganada, Perdida); monto_estimado >= 0.
> - RLS activo en TODAS las tablas:
>   · Admin: ve y edita todo y es el único que puede eliminar.
>   · Vendedor: ve, crea y edita solo filas con owner_id = auth.uid(); no puede asignar otro owner_id.
>   · Perfiles: cada usuario lee el suyo; el admin lee todos; solo el admin puede cambiar roles.
> - El proyecto no expone tablas nuevas a la Data API automáticamente: incluye en la migración los GRANT explícitos solo para el rol authenticated (SELECT, INSERT, UPDATE, DELETE en solicitudes; SELECT, UPDATE en perfiles; EXECUTE en es_admin()) y ninguno para el rol anon.
> - No crees usuarios. Cuando la migración esté aplicada, avísame para que yo cree en el panel de Supabase dos usuarios demo (admin y vendedor) con "Auto Confirm User", y dame el SQL para asignar el rol admin al primero.
>
> 3. CONFIGURACIÓN Y DESPLIEGUE
> - Inicializa git en esta carpeta, conecta el remoto del repositorio indicado y trabaja en la rama main.
> - Usa la CLI de Supabase como dependencia de desarrollo (npx supabase) para enlazar el proyecto existente y aplicar la migración. Verifica la versión instalada y usa su sintaxis (en v3, los comandos contra el proyecto remoto llevan --remote).
> - Usa la CLI de Vercel (npx vercel) para crear el proyecto con el nombre ruway-tracker, conectarlo al repositorio de GitHub, configurar las variables de entorno y desplegar a producción. Dime cuál es el dominio de producción asignado; si no es ruway-tracker.vercel.app, avísame para agregarlo al widget de Turnstile.
> - Cuando necesites que inicie sesión, pegue un valor o cree algo en un panel, pídemelo y espera. Si necesitas la contraseña de la base de datos, deja que yo la escriba directamente en la terminal. No escribas claves en ningún archivo del repositorio ni en docs/.
>
> 4. CONTROL DE ACCESO
> - Login con email y contraseña usando Supabase Auth, con Cloudflare Turnstile (pasa el captchaToken en signInWithPassword). El login debe funcionar tanto antes como después de que yo active el CAPTCHA en Supabase.
> - Sin sesión no se muestra ninguna pantalla ni dato. Si la sesión expira, vuelve al login.
> - Ante credenciales erróneas, mensaje genérico que no revele si el correo existe. Botón de cerrar sesión.
> - La interfaz muestra el rol del usuario. El admin ve los KPIs globales y el vendedor solo los suyos.
>
> 5. ENTRADA DE DATOS
> - Formulario con validación en cada campo; el botón Guardar queda desactivado hasta que los datos sean válidos.
> - Carga de CSV con columnas codigo, fecha_solicitud, cliente, email, servicio, monto_estimado y estado:
>   · Detecta automáticamente si el separador es coma o punto y coma.
>   · Acepta fechas DD/MM/AAAA y AAAA-MM-DD.
>   · Lee UTF-8 con tildes e ignora el BOM.
>   · Tamaño máximo: 1 MB o 1000 filas.
> - Las filas importadas pertenecen al usuario que importa.
> - Filtros por estado y servicio.
>
> 6. VALIDACIÓN (en logic.js y reforzada por las restricciones de la base)
> - Rechaza: archivo vacío; columnas faltantes; fecha inválida o posterior a hoy (zona horaria America/Lima); email mal formado; servicio o estado fuera de la lista; monto vacío, negativo o no numérico.
> - Monto: solo punto decimal. Quita "S/" y espacios. Si contiene coma, rechaza la fila con un mensaje claro.
> - Código duplicado: dentro del archivo y contra los registros existentes.
> - Importa las filas válidas y muestra un reporte con número de fila, campo y motivo de cada error. La app nunca debe romperse ni quedar en blanco.
>
> 7. RESULTADO
> - Botón "Analizar": KPIs (total, cantidad por estado, tasa de cierre = Ganadas / (Ganadas + Perdidas), monto en cartera = suma de Nueva + En proceso + Cotizada) y un gráfico por servicio.
> - Exportación a CSV de la tabla filtrada.
>
> 8. SEGURIDAD
> - Muestra los datos solo con textContent, nunca con innerHTML.
> - vercel.json con cabeceras Content-Security-Policy, X-Frame-Options (DENY), Referrer-Policy y X-Content-Type-Options. La CSP debe permitir solo lo necesario: el CDN usado, challenges.cloudflare.com (script y frame) y la URL del proyecto de Supabase (connect-src). Verifica en el navegador que la consola no muestre bloqueos de CSP.
> - Al exportar CSV, antepone un apóstrofo a los valores que empiecen con =, +, - o @.
>
> 9. CALIDAD
> - logic.js como módulo ES con funciones puras: validación, parseo de fechas y montos, y KPIs. Las funciones que dependen de la fecha reciben "hoy" como parámetro.
> - package.json con "type": "module" y pruebas en tests/ ejecutables con node --test, sin red.
> - .github/workflows/tests.yml que corre las pruebas con Node 20 o superior en cada push.
> - .github/workflows/keep-alive.yml que cada 3 días hace una consulta ligera a Supabase, usando la URL y la publishable key guardadas como secretos del repositorio (yo los cargaré en GitHub; dime los nombres exactos), para evitar la pausa por inactividad del plan gratuito.
>
> 10. DATOS DE EJEMPLO (/data, todos ficticios, correos con dominio example.com)
> - solicitudes_ok.csv: 20 filas, separadas por punto y coma, con fechas DD/MM/AAAA y nombres con tildes.
> - solicitudes_invalidas.csv: errores de cada tipo de la sección 6, más un cliente llamado <script>alert(1)</script> y un campo =HYPERLINK("http://example.com").
> - vacio.csv: solo el encabezado, sin filas.
>
> 11. DOCUMENTACIÓN
> - README.md con:
>   · Enlace a la app en la primera línea.
>   · Problema y usuario (escenario ficticio).
>   · Arquitectura.
>   · Ejecución local con vercel dev.
>   · Configuración de Supabase, Turnstile y Vercel.
>   · Formato del CSV.
>   · Roles y permisos.
>   · Una sección "Seguridad" con la tabla amenaza → control.
>   · Limitaciones conocidas.
> - Indica que las credenciales demo se entregan por el aula virtual, sin incluirlas.
> - docs/agente.md con este prompt y un resumen de lo que hiciste, sin claves ni valores de configuración.
>
> 12. VERIFICACIÓN Y CIERRE
> - Abre la app de producción en el navegador:
>   · Prueba el login con credenciales erróneas y con los usuarios demo.
>   · Carga los tres CSV.
>   · Ejecuta "Analizar".
>   · Exporta el CSV.
> - Toma capturas sin mostrar claves y guárdalas en docs/capturas/.
> - Haz commit, crea el tag v1 y súbelo a GitHub.
> - Entrégame un resumen con lo que funcionó y lo que no.

### Ajustes adicionales indicados por el usuario durante la ejecución
1. Interfaz completamente en español, responsive para celular y con etiquetas accesibles en formularios.
2. CSP con el dominio exacto del proyecto de Supabase en `connect-src` (documentando la razón en el README).
3. Aceptar archivos CSV UTF-8 con o sin BOM (ignorando el BOM sin rechazarlo).
4. Manejar errores de unicidad de base de datos (`23505`) al importar CSV como error por fila (`"Código ya registrado"`) sin detener la importación de las demás filas válidas.
5. En `es_admin()` y la función del trigger usar `SET search_path = ''` y nombres calificados (`public.perfiles`, etc.).
6. Aplicar la migración manualmente en el SQL Editor de Supabase (ajustes: `(select auth.uid())` y `(select public.es_admin())`, `CHECK` de formato de email, límites de longitud y `GRANT UPDATE` por columnas).
7. No solicitar credenciales demo por chat; realizar commits pequeños por etapa en español.

## Resumen de lo realizado

- **Base y entorno**: repositorio Git inicializado en `main`, `.gitignore`, `.env.example` sin valores, `package.json` con `"type": "module"`, dependencias de desarrollo `supabase` y `vercel`.
- **Base de datos (`supabase/schema.sql` y `supabase/migrations/`)**: tablas `public.perfiles` y `public.solicitudes`, trigger `on_auth_user_created` con `handle_new_user()`, función `public.es_admin()`, RLS en todas las tablas con `(select auth.uid())` y `(select public.es_admin())`, `CHECK` constraints de negocio/formato/longitud y `GRANT UPDATE` por columnas excluyendo `id` y `created_at`.
- **Backend Vercel y cabeceras (`api/config.js`, `vercel.json`)**: endpoint `/api/config` para exponer únicamente configuración pública desde variables de entorno y cabeceras CSP, `X-Frame-Options: DENY`, `Referrer-Policy` y `X-Content-Type-Options: nosniff`.
- **Lógica pura y pruebas (`public/logic.js`, `tests/logic.test.js`)**: validación pura de fechas (`America/Lima`), montos, emails, CSV (BOM, delimitador, límites, duplicados), cálculo de KPIs y neutralización de *CSV Injection*, cubiertos por 11 pruebas unitarias sin red con `node --test`.
- **Frontend accesible y seguro (`public/index.html`, `public/styles.css`, `public/app.js`)**: autenticación Supabase + Turnstile, control por rol, formulario reactivo, importación CSV con inserción resiliente por fila, filtros, análisis con Chart.js, exportación CSV segura y renderizado exclusivo con `textContent`.
- **Datos y CI/CD (`data/`, `.github/workflows/`)**: los 3 CSV de prueba y workflows de pruebas automáticas y `keep-alive`.
- **Documentación (`README.md`, `docs/agente.md`)**: guía completa sin claves ni credenciales.

## Prompt de la v2

> Contexto: este repositorio es "Ruway Tracker", una app web estática (HTML, CSS y JS sin framework) con Supabase (Auth + Postgres con RLS) y despliegue en Vercel, para dar seguimiento a solicitudes de cotización. La versión v1 la construyó otro agente (Google Antigravity), cuya cuota se agotó; tú harás la mejora v2. Antes de cambiar nada, lee README.md, docs/agente.md, logic.js, la carpeta tests/ y public/ para entender la estructura. Si algo no puedes hacer o verificar, dímelo; no inventes resultados. Pide mi aprobación antes de git push y de desplegar.
>
> Paso 0 (pendiente de la v1): ejecuta git status. Si hay cambios sin commit relacionados con el keep-alive (función public.keepalive(), POST a /rest/v1/rpc/keepalive en .github/workflows/keep-alive.yml), revísalos, muéstrame el diff, haz commit con un mensaje descriptivo en español y súbelos.
>
> Mejora v2. Observé que la app resume los datos pero no indica qué solicitudes atender primero: tengo 22 solicitudes y algunas siguen en estado Nueva desde el 2 de noviembre sin ninguna alerta. Implementa:
>
> 1. SLA de respuesta: la fecha límite es el segundo día hábil posterior a fecha_solicitud. No se cuentan sábados ni domingos, ni las fechas de una lista configurable de feriados (vacía por defecto, documentada en el README como limitación). Aplica solo a los estados Nueva y En proceso; los demás no llevan semáforo.
> 2. Semáforo según la fecha de hoy en America/Lima:
>    - Vencida (rojo): hoy es posterior a la fecha límite.
>    - Vence pronto (ámbar): la fecha límite es hoy o el siguiente día hábil.
>    - En plazo (verde): cualquier otro caso.
>    Muéstralo como columna en la tabla, con texto además del color (accesibilidad).
> 3. Sección "Atender hoy" encima de la tabla: solicitudes vencidas y por vencer, ordenadas por fecha límite y luego por monto descendente. Respeta el rol: el vendedor ve solo las suyas (los datos ya vienen filtrados por RLS; no cambies la base de datos).
> 4. Botón para exportar "Atender hoy" a CSV, con la misma protección contra fórmulas que la exportación existente.
> 5. Funciones puras nuevas en logic.js que reciban "hoy" como parámetro, con pruebas en tests/ que cubran:
>    - Solicitud del viernes 27/11/2026: fecha límite martes 01/12/2026.
>    - Revisada el lunes 30/11/2026: ámbar.
>    - Revisada el miércoles 02/12/2026: rojo.
>    - Estado Cotizada: sin semáforo.
>    - Un feriado dentro del plazo corre la fecha límite un día hábil.
>
>    Ejecuta npm test y muéstrame el resultado. Todas las pruebas, nuevas y existentes, deben pasar.
> 6. Mantén las reglas de seguridad de la v1: datos mostrados solo con textContent (nunca innerHTML) y sin claves en el repositorio.
> 7. Actualiza README.md y docs/agente.md (agrega este prompt y explica que la v2 se hizo con Codex porque se agotó la cuota de Antigravity).
> 8. Haz commit, crea el tag v2 y, tras mi aprobación, haz git push (rama y tag) y despliega con: npx vercel deploy --prod --yes

## Resumen de la v2

Codex implementó la v2 porque se agotó la cuota de Google Antigravity, el agente que construyó la v1.

- Se añadió el SLA de dos días hábiles con fecha de referencia en Lima y una lista configurable de feriados.
- La sección «Atender hoy» usa los registros visibles por RLS y prioriza por fecha límite y monto. Su CSV reutiliza la protección contra fórmulas de la exportación original.
- Las pruebas cubren los plazos, el semáforo, los feriados, el orden y la seguridad de la exportación.
