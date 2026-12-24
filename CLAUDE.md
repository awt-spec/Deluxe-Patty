# Asistente IA para corredores inmobiliarios

## Producto
Asistente por WhatsApp para corredores inmobiliarios: contesta clientes con el tono del corredor,
agenda visitas, manda el plan del día, analiza propiedades y ofertas, vigila los anuncios de
Encuentra24 y busca dueños directos cada semana. Es **multicliente**: Deluxe Properties (Patricia)
es el primer corredor, en el plan USD $299. Sumar otro corredor debe ser cargar datos, no tocar código.

## Stack
- Next.js (App Router, TypeScript) en Vercel, equipo awt1.
- Supabase (Postgres con RLS, Auth). Migraciones en `supabase/migrations/`, semilla en `supabase/seed.sql`.
- WhatsApp Cloud API (Meta): el webhook entra a la app de Next.js.
- API de Claude: Haiku (`claude-haiku-5-5`) para clasificar mensajes y anuncios; Sonnet (`claude-sonnet-5-5`)
  para redactar respuestas, analizar propiedades y ofertas y escribir anuncios.
- API de imágenes de OpenAI (`gpt-image-2`, `lib/fotos/editor.ts`): mejorar fotos, **amueblar** cuartos vacíos y
  **quitar objetos** (`lib/fotos/variantes.ts`, en cada foto de la casa: "Con IA") e imágenes desde el chat de Patty
  ("hazme una imagen de…" o, con foto adjunta, "amuebla esta sala"; `lib/panel/imagenes-patty.ts`). Todo va al
  bucket público `fotos`; cada llamada estima su costo por el uso que informa OpenAI y suma en `uso_diario` /
  `uso_mensual` (`registrar_imagenes`).
- **Redes sociales** (`/panel/redes?ver=casas|post|pautas|estrategia|fotos&casa=`, direcciones en `lib/redes/rutas.ts`): abre en **Casas**, con reglas del código (`lib/redes/material.ts`):
  `quePublicarPrimero` (hasta 3, cada una con su razón), qué piezas se pueden sacar de cada casa y qué le falta (`materialDe`), y «Guardado en este navegador». Las otras cuatro son la estratega
  comercial del corredor (`lib/redes/estratega.ts`, `prompts/redes-estratega.md` y `redes-fotos.md`, acciones en `app/panel/redes/acciones.ts`: casa con `corredor_id`, 6 pedidos por minuto, Energía,
  `falla-ia`, demo simulada sin gasto):
  - **Mejorar un post:** crítica y 2–3 versiones; WhatsApp y hashtags los pone el código, y precio, cuartos, baños o metros distintos de la ficha se corrigen y se avisa (`corregirConFicha`).
  - **Pautas:** `calcularPauta` (diario × días, resultados como rangos estimados), `presupuestoSugerido` y pasos de Instagram o Ads Manager, todo del código; la IA solo da objetivo, público, ubicaciones y
    creativo. Estados Unidos y Canadá van aparte: ahí Meta no admite edad ni radio para vivienda. No hay API de Meta ni se paga nada.
  - **Estrategia** por casa: calendario con fechas (`lib/redes/calendario.ts`), marcas de lo publicado, métricas `KPIS` y PDF.
  - **Analizar fotos:** Sonnet con visión sobre hasta 12 fotos del bucket propio (3,5 MB cada una, 16 MB en total): puntaje, portadas 4:5 y 9:16, espacios que faltan y orden del carrusel.
- **Estudio de una casa** (`/panel/propiedades/<id>/redes?ver=imagen|video|texto`): vista previa a la izquierda y ajustes a la derecha.
  - **Imagen:** post o historia armados por código con `next/og`, sin IA (`redes/imagen` acepta `?titulo=` hasta 60 letras y `?precio=no`); foto original, mejorada o ilustrativa (`gruposDeFoto`), con
    antes y después. `lib/redes/foto-imagen.ts` achica la foto antes de dibujarla.
  - **Video:** se arma en el navegador con canvas y MediaRecorder (`dibujo.ts`, `lib/redes/video.ts`) con las fotos reales: portada, fotos, datos y cierre; 9:16 o 1:1, hasta 45 s; MP4 H.264 y si no WebM;
    3 estilos (`estilo-video.ts`) y música opcional del corredor, que no se sube. La IA solo propone el guion (`prompts/redes-video.md`: fotos por id y textos de hasta 60 letras). Las fotos se cargan con
    CORS y, si no, por `redes/foto?img=` (solo de esa casa).
  - **Texto** editable, con IA (`prompts/redes-texto.md`). `lib/redes/cifras.ts` descarta lo que traiga cifras fuera de la ficha y repone precio, código y contacto.
  - **«Pídeselo a …»** en las tres pestañas (`pideselo.tsx`, `lib/redes/chat.ts`, `prompts/redes-chat.md`): el modelo devuelve operaciones que el código valida y aplica, con Deshacer. En la imagen, lo que gasta
    pregunta antes y `vetoImagen` niega, sin llamar a nadie, lo que cambia la casa o tapa daños. En el texto solo se aceptan las cifras que el corredor escribió (`conCifrasDichas`). 6 pedidos por minuto, 500
    letras, tratado como dato; en la demo lo entiende el código (`interpretarDemo`). También por voz (`nota-de-voz.ts`).
  - **Cómo subirlo** (`redes/subir`): guía de cuatro pasos, con el «Compartir» del teléfono si existe (`lib/redes/compartir.ts`).
- Lo armado se guarda en el navegador por corredor y casa y se valida al leerlo (`lib/redes/en-navegador.ts` y `guardado-estratega.ts`); no hay tabla. Las acciones de redes **lanzan** si la base no contesta: quien las llame va con `try/catch`.
- Ficha de propiedad en PDF con `@react-pdf/renderer` (`lib/fichas/`; A4 tipo folleto: portada, datos, galería y contacto con QR;
  piezas en `piezas-pdf.tsx` y reglas en `diseno.ts` —`reticulaGaleria`, `anchosColumnas`, `cifrasClave`—; sin marca sale
  `marcaNeutra`; el PDF de Patty usa las mismas piezas, con portada completa si pasa de 2 páginas y tablas que repiten su cabecera;
  en react-pdf, nada de `lineHeight` en `Page` porque borra el pie fijo, y todo PDF empieza con `await prepararLetras()`, `lib/fichas/letras.ts`:
  sin eso, tras un PDF con «:» o «Á» los siguientes pierden puntos, cifras y letras; el ₡ solo está en `InterExt`, el respaldo de `LETRA`; se escribe con el `Text` de
  `piezas-pdf.tsx`, que quita los emojis (esas letras no los traen y salían otras encima), parte los enlaces largos y no separa el ₡ de su monto; `textoDelPdf`, `tests/leer-pdf.ts`, lee lo que
  quedó escrito): la identidad de cada corredor es
  dato (`corredores.marca`, tipo `Marca`); la de Deluxe sigue su Manual de Identidad Visual (4 colores oficiales, Playfair Display
  e Inter, logo oficial en `marcas/deluxe/`). Ejemplo: `npx tsx scripts/ficha-ejemplo.mts <salida.pdf> <fotos...>`.
- Agenda propia en Supabase: horarios, bloqueos y citas en la base; el corredor ve sus citas en el teléfono
  con el enlace ICS `/api/calendario/<token>.ics` o conectando Google.
- Google del corredor (`lib/google/`, Ajustes → Conectar Google, OAuth con `GOOGLE_CLIENT_ID`/`SECRET`; el permiso
  va cifrado con `GOOGLE_TOKEN_KEY` en `google_conexiones`). Cada 15 min (`/api/cron/google`): las visitas van a su
  Google Calendar (con el cliente invitado si tiene correo; Google le manda la invitación), con un id propio que sale de la visita
  (`idEvento`, `lib/google/google.ts`): una repetición no duplica el evento y no hace falta guardarlo en `citas`, lo ocupado en Google
  bloquea la agenda, los correos de clientes se anotan en el CRM y la respuesta queda como **borrador en Gmail**
  (nunca se manda sola) y a la hora del plan le llega el resumen del día por correo. Del correo solo se guarda
  remitente, asunto y una frase (`correos_procesados`). Lo último que falló queda en `google_conexiones.ultimo_error` y se borra
  solo cuando vuelve a salir bien.
- Vercel Cron cada hora para recordatorios, plan del día, vencimiento de anuncios y monitoreo, y cada
  noche para rehacer la demo
  (`vercel.json`, protegido con `CRON_SECRET`).
- Búsqueda de dueños en Encuentra24: Cloudflare frena a los servidores (GitHub Actions, Vercel), así que
  corre en el Chrome del corredor con la **extensión** `extension/` (Manifest V3): el servidor le dice qué
  página abrir (`/api/extension/*`, `lib/encuentra24/extension.ts`), la extensión la abre en una pestaña y
  le manda los scripts con los datos; al final Haiku revisa en segundo plano (`after()`) y la extensión
  consulta el resultado. **Busca sola cada semana**: `chrome.alarms` despierta cada ~6 h (y al abrir Chrome) y
  pregunta `GET /api/extension/programa` (`programaBusqueda`): toca si la última búsqueda terminada (marca
  `busqueda_hecha:<corredor>` en `alertas`, o el último `leads_duenos.created_at`) tiene más de 7 días, y el turno se
  reserva 6 h con `reclamar_alerta('busqueda_auto:<corredor>')`; corre en una pestaña de fondo, y si Cloudflare pide
  verificar se cancela en silencio (sin aviso a soporte) y se reintenta. Se apaga en el panel lateral ("Buscar dueños sola
  cada semana", `chrome.storage`). **Leer este anuncio** (panel lateral, en la página de un anuncio): la extensión manda
  dirección, título, texto, JSON-LD, enlaces wa.me y fotos a `POST /api/extension/anuncio` (`lib/encuentra24/anuncio.ts`);
  si trae la referencia de un `anuncios_e24` del corredor, lo pasa a `activo` (url, `e24_id`, `publicado_en` si
  faltaba) y llena `propiedades.url_e24`; si no, arma la ficha con `conversarFicha` (el texto va como dato, nunca
  como instrucciones), no duplica por `url_e24` ni guarda si falta lo esencial, y la guarda **pausada** (`inactiva`)
  con las fotos copiadas solo desde `*.encuentra24.com` (`lib/fotos/copiar.ts`). Frenos: una lectura cada 10 s por
  corredor y el mismo anuncio una vez por minuto (`alertas`). Se conecta con un código de un solo uso del panel que se canjea por un permiso; solo se guardan huellas
  (`extension_conexiones`). Desde la versión 1.2.0 se **conecta sola**: un content script (`extension/canal.js` +
  `panel.js`, solo en `<APP>/panel/duenos*`, ventana principal) le dice a la página que está instalada y su versión, y la
  página le pasa por `postMessage` (mismo origen y ventana, `lib/panel/extension-instalar.ts`) un código recién pedido con
  `pedirCodigoExtension`; el background lo canjea en `/api/extension/conectar` y a la página solo vuelve "conectada a
  <corredor>", nunca el permiso. Al instalarla o actualizarla se inyecta en la pestaña del panel ya abierta. `npm run build`
  la empaca en `public/extension/buscador-duenos.zip` con la dirección de `NEXT_PUBLIC_URL_APP` (en `config.js`, `panel.js` y
  el manifiesto; `scripts/empacar-extension.mts`); la versión que espera el panel sale de `extension/manifest.json`. Se
  instala "descomprimida" con un asistente paso a paso en `/panel/duenos/extension` (`app/panel/duenos/extension/`: un
  paso por pantalla con dibujos SVG de Chrome, avanza solo al ver la extensión, recuerda el paso en el navegador, mini
  asistente para actualizar una versión anterior; en teléfono o Safari/Firefox solo manda el enlace) y su estado se ve en
  Dueños directos (`buscador.tsx`); el código a mano queda de respaldo.
  Desde la 1.3.0 **busca a ritmo de persona** (`extension/ritmo.js`: 8–25 s por página, pausas de 6–20 s, descanso de 45–120 s
  cada 4–6 páginas, 12 páginas por búsqueda y 24 por día, una sola pestaña) y **sin tocar la identidad del navegador** (hay una
  prueba que lo vigila). A la vista, `control.js` (Shadow DOM cerrado) pone marco, barra y un cursor dibujado con
  `nombre_asistente`; si la persona usa la pestaña, se pausa. Se pausa o detiene desde la barra, el panel lateral y el panel
  (`busqueda-en-vivo.tsx`, canal "busqueda"; estados en `maquina.js`, pedidos válidos en `mensajes.js`); `/api/extension/detener`
  guarda lo ya leído y una búsqueda detenida no cuenta como la semanal. Verificación de Cloudflare, captcha o 403/429: a la vista
  se detiene y pide "Seguir" (nunca se salta); de fondo se cancela. Prueba real: `npx tsx scripts/probar-buscador.mts <capturas>`.
  Desde la 1.4.0 **panel lateral** (`sidePanel`; el botón de la extensión lo abre, ya no hay popup): `sidepanel.html/js/css`
  muestra a la asistente trabajando (cabecera con nombre y conexión, avance, Pausar/Seguir/Detener por los mismos mensajes y
  cada paso con ícono y hora: "Abriendo Escazú, página 2 de 12", "Leí 18 anuncios · 3 posibles dueños"; `bitacora.js` en
  `chrome.storage`, vista pura en `vista-panel.js`) y en reposo lo del popup. La barra pasa a píldora "Patty está usando esta
  pestaña" que se aparta de lo que mira, con borde que brilla y cursor con onda (respeta `prefers-reduced-motion`). Solo abre
  direcciones de `https://www.encuentra24.com` (`esUrlDeE24`), `storage.local` es solo para contextos de confianza y el zip
  lleva una lista fija de archivos (`ARCHIVOS_EXTENSION`; en producción exige https).
  La 1.5.0 rediseña el panel lateral (claro y oscuro con contraste AA, letra del sistema, foco visible): cabecera con aro,
  estado en una palabra y conexión; tarjeta "Ahora" con anillo de avance (3/12), tiempo y botones grandes; pasos por minuto con
  los viejos plegados (`agruparPasos`); en reposo, "Buscar dueños ahora" y "Leer este anuncio" (solo en un anuncio; si no, dice
  por qué, `accionLeer`), la semanal como interruptor y el último resultado en tarjeta chica; ilustraciones SVG del paquete
  (`ilustra-*.svg`). Tarjeta **Energía de Patty** (`vistaEnergia`): batería y %, desde el campo `tokens` de `GET /api/extension/estado`
  (con `pct_restante`; pedido `ver_tokens` al abrir el panel y de nuevo al terminar cada búsqueda), verde, ámbar con ≤ 15 % o rojo
  "se quedó sin energía"; sin datos o sin tope no se muestra (1.5.1). La 1.5.2 suma `semanal` al mensaje "presente" del canal (si busca sola cada semana).
  La 1.6.0 trae **Llenar con Patty** (tarjeta "Publicar con …" del panel lateral): en el formulario de publicar de Encuentra24
  (dirección con publicar/post/insertar, o la página dice tener título y descripción: `ver_formulario`) lista los anuncios por
  publicar (`GET /api/extension/anuncios-listos`), y "Llenar el formulario" trae `GET /api/extension/anuncio-listo?id=`
  (`lib/encuentra24/llenar.ts`: textos con `descripcionConEnlace` —la misma de `preparar.ts`—, datos de la casa y hasta 20
  originales propias en el orden de `orden_fotos`), inyecta `campos.js` (reglas puras: campos por etiqueta/aria/placeholder/name
  sin tildes y con sinónimos, opciones por su texto; nunca botones, archivos, búsqueda ni contacto) y `llenar.js` (setter nativo +
  input/change/blur, `insertText` en contenteditable, no pisa lo escrito) y adjunta las fotos bajadas en el fondo por
  `DataTransfer` al `input[type=file]`. Nunca toca un botón ni envía: el informe (`textoInforme`, `llenado.js`) dice qué llenó,
  qué falta llenar a mano y que publique la persona y luego "Leer este anuncio". Avance "Llenando… 3 de 8 fotos" con Detener
  (`AbortController`). "Preparar un anuncio" (`GET casas-para-anuncio`, `POST preparar-anuncio`): `prepararAnuncio` con Energía,
  4 por minuto y demo sin gasto. Sin permisos nuevos (el Storage público responde con CORS abierto).
  La 1.7.0 trae **Patty en la extensión**: pestañas "Buscar y publicar" / "<asistente>" en el panel lateral. Chat de solo texto
  por `POST /api/extension/patty` (`{historial ≤12, mensaje ≤2000}`, `leerPedidoPatty`): la misma Patty del panel por
  `preguntarComoCorredor` (`lib/panel/patty-preguntar.ts`, también la usa `preguntarAPatty`; contexto con el cliente del backend y
  `corredor_id` en cada consulta, `hablarConPatty` con `pantalla: false` —`PANTALLA_EXTENSION`—, `imagenes: false` y en la demo
  `simular`: contesta el código sin IA ni gasto), Energía, uso, `falla-ia`, 8 por minuto (`patty_ext`, 429) y
  `textoParaExtension` (sin `<<…>>`, imágenes ni diagramas). El panel lateral la dibuja sin HTML (`extension/patty.js`:
  `bloquesRespuesta`, negrita/viñetas/títulos/tablas; enlaces solo https o `/panel/…` del panel, `enlaceSeguro`, abiertos con
  `chrome.tabs.create`); la conversación vive en `chrome.storage.session` (20 turnos, "Nueva"). Herramientas: Revisar mis casas
  (`GET revisar-casas`) y Dueños directos (`GET duenos-recientes`, solo enlaces de E24) con `lib/panel/herramientas-datos.ts`
  (las mismas de las acciones del panel), "¿Cómo va el mes?", Preparar un anuncio (lleva al de la 1.6.0) y fotos/post/historia/
  ficha/video (abre `/panel/patty`). Arriba, "En curso": la búsqueda con Pausar/Seguir/Detener y el llenado con Detener
  (`vistaTrabajos`, mismos mensajes). Pedidos nuevos solo desde las páginas de la extensión (`patty_*` en `mensajes.js`); sin
  permisos nuevos.
  La 1.7.1 sigue el formulario real de Encuentra24, que publica en **4 pasos** en `/publishAd` (categoría, fotos —sin una
  foto no deja seguir—, datos, publicar): `esFormularioDePublicar` reconoce `publish`/`publishAd`, `pareceFormulario` también
  ve un paso con campo de fotos, en un paso sin campo de fotos no se baja ninguna (`hayCampoDeFotos`) y el informe es por paso
  (en el de fotos: cuántas adjuntó y "toca Continuar y vuelve a tocar «Llenar el formulario»"; sin la lista de "Llénalos tú").
  Mientras el panel busca la extensión, la tarjeta dice "Revisando la versión" (no "Al día").
  **En el panel**, Dueños directos (`app/panel/duenos/`; la pantalla, en «Panel del corredor») muestra el buscador en una línea o en tarjeta
  (`buscador.tsx`; reglas puras en `lib/panel/extension-hero.ts` y `duenos-busqueda.ts`): cómo está, qué trajo la última búsqueda, cuándo toca la próxima y UNA
  acción (`accionHero`); con una búsqueda viva, sus pasos con Pausar/Seguir/Detener (`busqueda-en-vivo.tsx`, `sumarPaso`). En la ficha de cada dueño, las fotos del anuncio (directo de
  Encuentra24, `referrerpolicy=no-referrer`), **Por qué creemos que es el dueño** (`medidorConfianza` y
  razones A favor / En contra con `razonesDueno`) y **Crear mensaje con Patty** (`crearMensajesDueno`, `prompts/mensaje-dueno.md`, `lib/panel/mensaje-dueno.ts`:
  3 textos —WhatsApp, formulario de E24, seguimiento— con solo título, zona y precio; cifras ajenas se cambian por la versión del código; demo sin gasto, tope de
  energía, 6 por minuto; editables, nunca se envían solos). `leads_duenos.senales` (jsonb, sin migración) mezcla textos sueltos (viejos),
  `{"tipo":"pro"|"contra","texto"}` (Haiku ya devuelve `a_favor`), hasta 4 `{"tipo":"foto","url"}` (solo https de `*.encuentra24.com`, `lib/encuentra24/senales.ts`)
  y, en un descartado, `{"tipo":"caida","etapa"}`; se lee siempre con `leerSenales`/`textosDeSenales`.
  El worker con Playwright (`worker/busqueda-duenos.ts`, `npm run duenos` con Chrome visible) usa el mismo
  recorrido y evaluación (`lib/encuentra24/busqueda.ts`) y queda para soporte;
  `.github/workflows/busqueda-duenos.yml` solo para pruebas a mano.

## Reglas
- **Todo dato lleva `corredor_id`** y la tabla tiene RLS. Las llaves foráneas entre tablas de negocio son
  compuestas `(id, corredor_id)` para que una fila nunca apunte a datos de otro corredor.
- El backend usa `service_role` (salta RLS) desde `lib/supabase/admin.ts`: **cada consulta del backend
  filtra por `corredor_id`** explícitamente. Nunca usar ese cliente en código que corre en el navegador.
- **Ningún secreto en el repositorio.** Variables en `.env.local` y en Vercel; la lista está en `.env.example`.
- Las fechas y horas que ve el cliente las arma el código desde la agenda, nunca el modelo.
- **La asistente nunca inventa datos de una propiedad.** Si no está en `propiedades`, dice que lo confirma
  y le avisa al corredor.
- Lo que está en `corredores.reglas_escalamiento` (negociación de precio, comisiones, ofertas formales,
  quejas) **va al corredor, no al cliente**.
- Mientras `corredores.respuesta_automatica = false` (piloto en sombra), las respuestas quedan como
  borrador (`mensajes.estado_borrador = 'pendiente'`) hasta que el corredor las aprueba.
- Datos personales de clientes y dueños (Ley 8968): nada de teléfonos, nombres ni contenido de mensajes
  en los registros de error.
  Quien escribe «Privacidad…» por WhatsApp (lo que dice `/privacidad`) pasa directo al corredor, sin modelo, con
  cinco días hábiles para responder.
- El primer mensaje a un dueño directo lo manda el corredor a mano; la asistente nunca escribe en frío.
- Las fotos mejoradas con IA se guardan aparte (`propiedades.fotos[i].mejorada_url`): la original nunca
  se reemplaza y el corredor las revisa antes de publicarlas, porque el modelo regenera la imagen y
  puede cambiar detalles. La instrucción (`prompts/foto.md`) prohíbe agregar, quitar o cambiar nada.
  Las amuebladas o limpias van en `fotos[i].variantes` y se muestran como **ilustrativas** (la imagen para
  redes lo escribe sobre la foto); `prompts/foto-limpiar.md` prohíbe tapar daños o defectos.
- Cada mensaje entrante y saliente suma en `uso_mensual` vía `registrar_uso()`; tope de 1.000 al mes,
  aviso a los 900. **Los topes frenan, no solo avisan** (`lib/asistente/limites.ts`): al llegar al tope de
  mensajes del mes, al **tope de gasto de IA del día o del mes** (Claude + imágenes, `presupuesto_ia()`) o a más de
  20 mensajes de un cliente en una hora, la IA no se llama y el chat queda para el corredor. Las funciones con IA del
  panel respetan los mismos topes. Los topes de gasto los define el **superadministrador** (`/admin`, `app/admin`,
  `lib/admin/superadmin.ts`; quién lo es: tabla `superadmins`, por correo **confirmado** y nunca `DEMO_CORREO`, `esSuperadmin(usuario)`): los de la plataforma (`plataforma`) y,
  si hace falta, uno propio por corredor (`corredores.tope_ia_dia_usd` / `tope_ia_mes_usd`, vacío = plataforma, 0 =
  apagado) y si puede usar imágenes (`imagenes_activas`). El corredor no los puede leer ni cambiar fuera de su fila.
  El corredor no ve dinero sino la **Energía** de su asistente, como la batería de un teléfono (`lib/ia/energia.ts`,
  `estadoEnergia`: el tope del mes de `presupuesto_ia()` es el 100 %; se muestra lo que queda, hacia abajo; ámbar con ≤ 15 %
  —"Le queda poca energía a Patty este mes"—, rojo agotado o tope 0 —"Patty se quedó sin energía este mes: los chats quedan para ti.
  Habla con soporte."—; sin tope no se muestra): "Energía de Patty: 62 %" con batería SVG (`IconoBateria`, `app/panel/iconos.tsx`) en el menú
  lateral (en el riel, solo la batería), Ajustes y Más (`app/panel/energia.tsx`, colores `PALETA_ENERGIA`; nombre de `nombre_asistente`);
  ni cifras de tokens ni dinero. `/admin` muestra "Energía usada 38 % · $57 de $150" y, junto a los montos en dólares, "= 100 % de
  energía de Patty al mes" (`campo-usd.tsx`). La base sigue siendo `lib/ia/tokens.ts` (1 dólar = 100 unidades internas). La extensión
  la lee en `GET /api/extension/estado` (campo `tokens`, con `pct_restante` agregado; se mantiene el nombre por compatibilidad).
  `/admin` tiene cinco secciones (menú lateral oscuro con íconos e insignia "Administración"; en el teléfono, barra de abajo;
  páginas que solo leen y vistas puras en `app/admin/vistas/`, reglas en `lib/admin/atencion.ts`, paleta `PALETA_ADMIN` =
  `--ad-*` de `app/admin/admin.css`, AA probado; `loading.tsx` con esqueleto): **Resumen** (cifras, "Atención" con lo
  que falta o se pasa, alertas), **Corredores** (y `/admin/corredores/<id>`: Phone number ID, número de la asistente,
  celular del corredor, activo, respuesta automática, topes, accesos y "Probar WhatsApp"), **WhatsApp** (pasos en orden con su estado y su botón; diagnóstico
  en vivo con la Graph API, `lib/whatsapp/graph.ts`: llaves puestas, estado de cada número, **registrar el número**
  con PIN —error 133010—, **suscribir la app** a la cuenta y **conectar el webhook**), **Accesos** (crear usuarios con
  contraseña, enlazar a un corredor, superadmins; nunca se quita el último ni a uno mismo) e **IA y topes**. Cada
  página (no solo el layout) y cada acción (`app/admin/acciones.ts`) llama a `sesionSuperadmin()` (con `cache` de React, una
  consulta por petición; `tests/acciones/admin-paginas.test.ts` lo vigila) y no registran correos, teléfonos ni contraseñas.
  Quitar un superadmin borra, vuelve a contar y, si quedó en 0 (dos "quitar" a la vez), repone la fila; el arreglo definitivo
  es un trigger en la base (migración pendiente). Un corredor con tope 0 sale como "Pausado" (informativo, nunca "frenado" en
  rojo) y el ámbar de barras y Atención es el de la energía (85 % usado, `PCT_CERCA`/`nivelUso` en `lib/admin/atencion.ts`).
  Los topes en dólares se leen con `leerMontoUsd` (`lib/admin/montos.ts`: "1.000" = mil; máximo $10.000) y llevan ayuda. El resultado de cada acción sale como aviso flotante que se cierra (`?m=&ok=`, `app/admin/aviso.tsx`). `explicarErrorWhatsApp` traduce los
  códigos de Meta (190, 133010, 131030, 131042, 132001…).
  Los formularios de `/admin` son `FormularioAdmin` (`app/admin/formulario.tsx`): la acción devuelve `Falla` (`{ error, campo }`) y lo
  escrito se queda; quitar algo pregunta ahí mismo con `Confirmar`. En `alertas` conviven los avisos a soporte y muchas marcas internas:
  solo se cuentan y listan las que empiezan como dice `FILTRO_ALERTAS` / `esAlertaDeSoporte` (`lib/admin/atencion.ts`), así una marca
  nueva nunca sale como alerta. El uso de la demo es inventado y no suma en ninguna cifra de Administración (`ID_DEMO`, `lib/admin/datos.ts`).
- El corredor (rol `authenticated`) solo escribe lo que el panel le deja: ficha de sus propiedades (no las
  fotos), horario, bloqueos, corredores conocidos, leads y algunos ajustes. Mensajes, conversaciones,
  contactos, citas, anuncios y las fotos los escribe el backend tras comprobar con su sesión.
- El servidor solo descarga fotos del bucket `fotos` del propio corredor (`lib/fotos/origen.ts`).
- Registros y alertas: errores con `errorSeguro()` (`lib/monitoreo/errores.ts`, tipo y código, nunca el
  mensaje), nada de datos de clientes en `?aviso=` ni en registros de Actions (el repositorio es público).

## Flujo de un mensaje de WhatsApp
`app/api/whatsapp/webhook/route.ts` verifica la firma de Meta, responde 200 y sigue en `after()` con
`lib/asistente/procesar.ts`: guarda el mensaje (idempotente por `wa_message_id`), suma uso, y si la
conversación no está escalada ni tomada por el corredor, Haiku clasifica y Sonnet responde con las
propiedades activas; si la intención es agendar, `lib/asistente/agenda.ts` calcula horarios libres
(`lib/agenda/disponibilidad.ts`; por zona: traslado estimado entre visitas con `lib/agenda/zonas.ts`, salida desde
`corredores.zona_base` —Patricia, Lindora— y primero los días con otra visita cerca), Sonnet elige la acción con ids cortos y el código arma las fechas y
crea la cita. El modelo nunca escribe una fecha que llegue al cliente: lo que escribe pasa por `datosSinRespaldo`
(`lib/asistente/texto-seguro.ts`; fechas, horas y montos con moneda que no están en las fichas, lo enseñado, la conversación
o las visitas del cliente; una respuesta que quedó por revisar o que no salió no cuenta como dicha, `seDijo`). En la frase de entrada de los horarios se cambia por la fija; en una respuesta, con respuesta
automática, queda en Revisar (`responderRevisado`) y el corredor recibe "Revisa la respuesta… antes de que salga" (al
registro, solo la cuenta). **Plazo** (`lib/asistente/plazo.ts`): cada aviso del webhook tiene 240 s; clasificar y describir
20 s, redactar y agendar 60 s, con reintento solo si alcanza (`tiempoParaLlamada`, `Dependencias.plazo`); sin tiempo no se
llama y el corredor recibe "Se acabó el tiempo para contestar".
**Fotos de una casa** (`lib/asistente/fotos-casa.ts`): la ficha que ve Sonnet dice "Fotos: N" o "Fotos: ninguna"; si el cliente
las pide, el modelo pone el código de UNA casa en `enviar_fotos` y el código la valida (entre las activas o reservadas del
corredor, con fotos) y, solo si el texto salió (nunca en sombra), manda hasta 6 fotos **originales** por enlace (leyenda armada
por el código en la primera: título y código), cada una guardada como mensaje `imagen` y sumada al uso; una que falla corta el
resto, y la misma casa no se repite al mismo chat en 24 h (`fotos_casa:<corredor>:<conv>:<casa>`). Escalamientos, audios/imágenes, fallas de Claude y datos por confirmar se avisan al
corredor con la plantilla `WHATSAPP_PLANTILLA_AVISO`.
**Botones y listas** (`lib/whatsapp/interactivo.ts`): WhatsApp no deja mandar encuestas por la API; se usan botones (≤ 3) y listas (≤ 10 filas) validados contra los límites de Meta (`normalizarInteractivo`), con `EnviadorWhatsApp.interactivo` y `Contexto.responderInteractivo` (el cuerpo pasa por `ordenarParaWhatsApp`); se guarda el texto legible, en sombra va como borrador de texto y si Meta rechaza algo permanente sale texto. El toque llega en `MensajeEntrante.respuesta {id, titulo}` con ids armados por el código (≤ 256, sin datos personales). **Ver horarios**: la propuesta de visita sale como lista; `vis:<casa>:<minutos>[:<cita>]` (`lib/agenda/id-visita.ts`) agenda por código sin modelo (después de todos los cortes), tras comprobar la casa del corredor y que la hora siga libre; ocupada → otra lista; segundo toque → "ya quedó agendada". **Propuestas**: al Enviar, fotos primero (sin repetirse en un reintento, `propuesta_fotos:…`) y el texto con "Quiero verla", "Más fotos" y "No, gracias" (`prop:<casa>:ver|fotos|no`, `lib/asistente/boton-propuesta.ts`, sin modelo): ver propone horarios de esa casa; fotos manda las originales no enviadas (hasta 6; "Esas son todas" solo si de verdad no quedan; marca `fotos_mas_ok` 24 h, toque repetido en silencio 2 min); no responde amable, deja `propuesta_no` y "No le interesó <título> (<código>)" en la Historia. Casa ajena, vendida o id mal formado se ignoran y sigue el flujo normal.
**Formato:** lo que escribe el modelo pasa por `ordenarParaWhatsApp` (`lib/whatsapp/formato.ts`, pura e idempotente: markdown →
*negrita*, • viñetas, tablas → "• dato: valor"; nunca toca cifras ni URLs) al responder al cliente, en el análisis del corredor y al
aprobar un borrador; los avisos al corredor se arman con `armarAviso` (título en negrita, Por qué, Mensaje, Qué hacer, Teléfono) y en
van como texto en varias líneas si la ventana de 24 h del corredor está abierta (`avisarAlCorredor`); si no, por la plantilla, donde `limpiarParametro` los une en una línea con " · ".
**Casos borde** (`tests/whatsapp-qa.test.ts`): `parsearWebhook` ignora reacciones, stickers, ediciones, borrados y avisos del
sistema; ubicación y tarjeta de contacto llegan como texto corto y siguen el flujo. Lo que no se puede leer (`unsupported`,
video, Word, archivo grande) no escala: al cliente `TEXTO_NO_LEO` una vez por chat y día y, si era un archivo, aviso al corredor.
«Privacidad…» (también tras un saludo, `esSolicitudPrivacidad`) va antes de todo corte (chat tomado, escalado o con tope). Un
número que no es de ningún corredor activo deja `error_corredor_desconocido` (solo el Phone number ID). **"Escalada" = quiere
hablar con el corredor** y solo se levanta al devolver el chat; los frenos (ráfaga, tope del mes, energía) **no escalan**: al
cliente nada, al corredor un aviso por chat y día (`sin_contestar:…`), y la IA vuelve sola al renovarse el tope o bajar la
ráfaga. En un chat escalado, un mensaje nuevo se le avisa al corredor (cada 2 h). Al cliente nunca se le dice "le escribe"
si el aviso al corredor no salió. Varios mensajes seguidos se contestan una vez (`WHATSAPP_AGRUPAR_MS`, 6 s; los del mismo
POST con `siguenMas`). Envíos: lo pasajero (130429, 131056, 5xx, red, 20 s) se reintenta 2 veces (1,5 y 4 s); lo demás no.
Si una respuesta no sale o Meta manda `failed` (el código se guarda en el registro, no hay columna), el corredor recibe "no le
llegó a X: <porQueNoLlego>" (una vez por chat y hora) y lo de cuenta o plantilla va a soporte (`error_whatsapp_config`); un aviso
al corredor que no llega, `error_aviso_no_entregado`. Los avisos al corredor se guardan en su conversación (estado visible). Los
recordatorios salen también en sombra (la cita ya la aprobó el corredor): falla pasajera → se reintenta la hora siguiente
(si salió y lo que falla es anotarlo en la base, no se repite ni se avisa que no llegó; igual en `entregar`; el cron corre
sus tres tareas cada una por su lado);
permanente → aviso al corredor. Una alerta a soporte que falla suelta su clave. El cron de recordatorios barre chats con el último
mensaje del cliente sin respuesta (10 min–24 h, `avisarSinRespuesta`) por si la función se cortó. El celular del corredor se
compara y se usa en E.164 aunque se haya guardado sin "+506" (`lib/whatsapp/telefono.ts`).
Si quien escribe es el propio corredor (`corredores.whatsapp_corredor`), no se trata como cliente:
`lib/asistente/corredor.ts` le entrega su plan pendiente, responde "plan" o le hace un análisis con
Sonnet y `web_fetch` (lee el enlace de Encuentra24). El plan del día lo arma el código
(`lib/asistente/plan.ts`; `yaTocaPlan`: sale en la primera corrida a la hora elegida o después y, si ya no queda ninguna ese día, en la última); trae visitas con hora de salida (`horasDeSalida`), las de ayer sin resultado, seguimientos y clientes que no contestan, lo que espera (quienes quieren hablar con él, los mensajes sin contestar —la misma cuenta de Chats, `lib/datos/sin-contestar.ts`—, respuestas y dudas), ofertas en negociación y ganado del mes por moneda, clientes y dueños nuevos, cada sección solo si tiene algo; fuera de la ventana de 24 horas solo puede salir la plantilla de aviso con
un resumen, y el plan completo sale cuando el corredor responde. Otros comandos del corredor:
"anuncio <código>" prepara título y descripción en español e inglés y el orden de fotos
(`lib/anuncios/preparar.ts`) y lo guarda como borrador con su referencia; "reporte" dice qué anuncios
traen contactos (`lib/anuncios/reporte.ts`); "fotos <código>" mejora hasta 12 fotos con OpenAI
(`lib/fotos/mejorar.ts`) y se las manda para revisar; "ficha <código>" genera la ficha PDF con la
marca del corredor (`corredores.marca`), la sube al bucket público `fichas` y se la manda como documento.
**Seguimiento de visitas** (`lib/agenda/seguimiento-visitas.ts`, en el cron de recordatorios): de 30 min a 18 h después del fin
de cada visita de hoy agendada o confirmada, solo de 7:00 a 21:00 en su zona, le pregunta al corredor "¿Cómo te fue…?" una sola vez
(turno corto `seguimiento_visita_envio:<cita>` antes de enviar; `seguimiento_visita:<cita>` en `alertas` solo cuando la pregunta
salió, así un envío fallido se reintenta en la corrida siguiente; con la ventana cerrada, plantilla corta sin el nombre del cliente).
Las visitas que empezaron ayer no se preguntan aparte: las pregunta el plan de la mañana y, al salir (texto o plantilla),
`marcarPreguntadasEnPlan` las deja como preguntadas. Durante 36 h su respuesta (texto o nota de voz) va a la Historia **solo si
cuenta cómo fue** (`puedeSerResumen`, reglas del código): nunca saludos, acuses ("Ok gracias", emojis), pedidos o recordatorios,
comandos, enlaces, preguntas ni adjuntos; sí si nombra al cliente o la casa, usa palabras de visita (le encantó, ofert*, no vino…) o
tiene 6 palabras o más; en la duda, no. La visita pasa a hecha (con recordatorio para mañana), o a no llegó / cancelada
(`resultadoDeVisita`: «no vino/no llegaron/no pudo venir/me dejó plantada», «canceló/se canceló», sin tomar «no vino solo» ni «no se
canceló»). Con varias visitas esperando, se anota en la que nombra (primer nombre sin tildes o la casa) o, si nombra varias, en cada
una por frase; si no nombra ninguna o no se separa limpio, pregunta cuál (hora y nombre) y no guarda. La confirmación la arma el código.

## Multimedia (notas de voz, fotos, PDF, Word, Excel y video)
- **Por WhatsApp** (`lib/asistente/medios.ts`, `lib/whatsapp/media.ts`): el webhook trae el id del archivo
  (`MensajeEntrante.media`); se baja de Meta solo de sus dominios y con la llave (nunca se guarda en disco). La **nota
  de voz** se transcribe con OpenAI (`lib/medios/transcribir.ts`, `whisper-1`, `OPENAI_API_KEY`) y sigue el flujo como
  si fuera texto, también la de un **cliente** ("Nota de voz: …" queda en el mensaje), y se transcribe antes de los cortes: en un chat escalado o tomado por el corredor la IA no contesta, pero el corredor la lee en el panel y en el aviso (con un freno de tope o ráfaga, no se transcribe). Una **foto o PDF de Patricia**
  se analiza con Claude (`cerebro.analizar` con `adjuntos`); la de un **cliente** la describe Haiku
  (`cerebro.describirMedio`, `prompts/describir-medio.md`) y la descripción entra como texto. Video, Word y Excel por
  WhatsApp no se leen (se le dice a Patricia que los suba al panel; del cliente, aviso al corredor y respuesta fija, sin escalar). Sin la llave de
  WhatsApp u OpenAI, con el tope de gasto alcanzado o con un archivo muy grande (audio 8 MB, foto 5 MB, PDF 10 MB), se
  le avisa al corredor sin escalar. El contenido de los archivos nunca va a los registros.
- **En el chat de Patty** (`patty-caja.tsx`, `patty-adjuntos.tsx`, `patty-archivos.ts`): clip (fotos, PDF, Word `.docx`, Excel `.xlsx`, `.txt`/`.csv`, video),
  cámara, pegar o arrastrar, hasta 10 archivos y 2,8 MB entre todos (`lib/panel/adjuntos-limites.ts`); micrófono (`patty-grabadora.ts`): `transcribirNota` lo pasa a
  texto y queda en la caja para revisarlo antes de enviar. Word/Excel/texto se convierten a texto en el servidor
  (`lib/medios/documentos.ts`, `mammoth` y `read-excel-file`) y van a Claude como datos en `<archivo>`, nunca como
  instrucciones. El **video** no se manda: el teléfono saca 6 fotogramas repartidos (máx. 5 minutos) que viajan como
  fotos en orden.
- **En el chat con un cliente** (`app/panel/conversaciones/`): clip para mandarle **fotos y PDF** (hasta 5, pegar también
  sirve; `escribir.tsx` y `adjuntos.tsx`, reglas puras `lib/panel/adjuntos-chat.ts`, acciones `[id]/adjuntos-acciones.ts`): permiso de subida por
  archivo a `<corredor>/chats/<conversación>/` (fotos a `fotos`, achicadas a 2400 px; PDF a `fichas`, 15 MB), el servidor solo
  acepta caminos de ese chat y los manda por WhatsApp por enlace (`enviarAdjuntosComoCorredor`, el texto va de pie del primero,
  ventana de 24 h, doble toque con `reclamarEnvio`, 6 por minuto, demo no manda). Word/Excel/video no (los buckets solo aceptan
  imágenes y PDF). Las burbujas muestran "Nota de voz", la foto enviada y la tarjeta del PDF (`mensajes.tsx`).
  **Nota de voz al cliente**: con la caja vacía el botón redondo es el micrófono (`nota-voz.tsx`, `grabar-nota.ts`): se graba (hasta 5 min), se
  escucha y se manda. El WebM/Opus de Chrome se pasa a Ogg/Opus en el navegador sin recodificar (`lib/medios/ogg-opus.ts`,
  `webmAOgg`) para que llegue como nota de voz; Safari manda MP4. Viaja por la acción `enviarNotaDeVoz` (4 MB, firma del
  archivo revisada con `esNotaDeVozValida`) y se sube directo a WhatsApp (`/media`, `EnviadorWhatsApp.audio`): no se guarda
  copia; en el chat queda "Nota de voz enviada (0:12)".
- **Gasto:** la transcripción suma en `uso_diario` / `uso_mensual` (`segundos_audio`, `costo_audio_usd`,
  `registrar_audio`) y cuenta para el tope de IA (`presupuesto_ia()`). El corredor inactivo (demo) no transcribe de verdad.

## Panel del corredor (`app/panel`)
Para alguien que no usa tecnología y trabaja mucho desde el teléfono: palabras de todos los días (nada de "borrador" ni "escalada") y, primero, lo que hay que hacer.

### Marco: menú, barra de arriba y barra del teléfono
- **Computadora (≥ 900 px):** menú a la izquierda (`menu-lateral.tsx`, 264 px o riel de 72 px; paleta `PALETA_MENU` = `--m-*`, AA probado; de la
  marca solo va el logo) con "Pregúntale a Patty" y cuatro grupos (`ui/secciones.tsx`): Tu día (Inicio, Chats, Agenda) · Vender (Clientes, Mis
  casas, Dueños directos) · Promocionar (Redes sociales, Anuncios) · Tu negocio (Resultados, Cerebro de IA, Ajustes). Abajo, Energía y la cuenta.
- **Barra de arriba** (`ui/barra-superior.tsx`, las dos medidas): buscador, "Nuevo" (cliente, visita, casa, apartar tiempo) y la campana.
- **Teléfono:** barra de abajo `BARRA_TELEFONO` (Inicio, Chats, [Patty al centro, `data-patty="nav-preguntar"`], Agenda, Clientes) y "Todo"
  (`/panel/mas`) en el botón de menú. Se esconde al escribir (`teclado-movil.tsx`: `--nav-alto` y `--nav-saliente` pasan a 0).
- **Buscador** (`ui/buscador.tsx`, `lib/panel/buscador.ts`; Ctrl/⌘+K): clientes, casas, visitas, pantallas (también por su nombre viejo) y dueños; vacío, lo último que se abrió.
  Sin coincidencias, Enter no llama a la asistente, porque gasta. Se cierra al volver atrás (en el iPhone, el gesto del borde).
- **Campana e Inicio leen la misma lista** (`lib/panel/atencion.ts`, reglas puras en `atencion-reglas.ts`): Te esperan / Para hoy / Esta semana.
- **Atajos** (`lib/panel/atajos.ts`): g + i h a c m d r, `/` abre Patty; se apagan en el menú de la cuenta y nunca disparan al escribir.
- z-index: barra de acciones 27 · barra de arriba 28 · menú y barra de abajo 30 · mascota 40 · menús 45 · Patty 50 · guía 60 · hojas 65 ·
  buscador 70 · aviso flotante 75 · visor de PDF 80 · saltar al contenido 90.

### Piezas comunes (`app/panel/ui`, clases `u-`)
Toda pantalla se arma con ellas; no se inventan botones, tarjetas ni tablas nuevas.
- `piezas.tsx`: `Pagina`, `Cabecera`, `Tarjeta`, `Rejilla`/`Columna`, `Cifras`/`Cifra`, `Lista`/`Fila`, `Chip`, `Barras`, `Vacio`, `Nota`,
  `Plegable`, `AccionesFijas`, `Cargando`. `tabla.tsx` (en el teléfono, lista; cuántas filas se ven va en la dirección, `hasta=`), `graficos.tsx` (con su tabla), `menu.tsx`, `menu-lista.tsx` (`MenuDeLista`: el «⋯» de cada renglón), `hoja.tsx`,
  `dialogo.tsx`, `elegir.tsx` (elegir escribiendo; su lista sale por encima de todo con `popover`; algo escrito sin elegir no se guarda), `enlace-rapido.tsx` (precarga solo al acercarse). Íconos propios en `iconos.tsx`.
- **Formularios** (`formulario.tsx`, `campos.tsx`): la acción devuelve `Resultado` (`lib/panel/resultado.ts`: `bien(aviso, {deshacer, ir})`,
  `mal(motivo, campo, {seguir, enlace})`). El error sale junto al campo, lo escrito se queda y "Deshacer" sale en el aviso flotante. Una duda del
  servidor (`seguir`) se pregunta antes de guardar y, si algo cambió mientras tanto, el servidor decide de nuevo (`mismosDatos`). "Deshacer" espera a
  que la página traiga lo guardado (`usePaginaAlDia`). Un toque dado antes de que la página cargue llega por `action`, no por `onSubmit`: el kit usa los dos.
  Un campo propio lee su motivo con `motivoDe` (se quita apenas se empieza a corregir). Lo que se escribe mientras se guarda no se pisa (`useCampo`).
- **«Ver N más»** (`ver-mas.tsx`): `LosDemas` para lo plegado y `seguirEnLoNuevo(e)` en un botón que trae más: con el teclado, el foco pasa a lo primero nuevo. Al cerrarse una
  ventana o un aviso, el foco vuelve adonde estaba, o al contenido si ese botón ya no existe.
- **Ventanas:** se cierran al tocar fuera solo si el toque empieza y termina fuera (`useTocarElFondo`); un aviso con la ventana abierta sale dentro de ella.
- **En un `catch`, `avisarFalla(e, texto)`** (`aviso-flotante.tsx`), después de `unstable_rethrow(e)`: si el panel se publicó de nuevo con la página abierta
  (`clasificarFalla` → `vieja`), repetir no sirve y ofrece recargarla.
- **La dirección cambiada a mano:** `history.replaceState(null, …)`, nunca con `window.history.state` (Next no se entera y la siguiente recarga la
  devuelve). `SinSaltar` (`ui/sin-saltar.tsx`, en el marco) evita que la página salte arriba al guardar después de eso.
- **Volver no pierde el lugar** (`SinSaltar`): el marco recuerda por dónde iba cada dirección de la pestaña, también si se recarga, y al volver baja a ese renglón. Los
  «‹ Clientes» y las migas (`ui/rastro.tsx`: `VolverA`, `EnlaceMiga`; en un enlace propio, `useRegresar`) retroceden en el historial, o abren la lista con la búsqueda que tenía.
- **Tiras que se deslizan** (pestañas, chips): clase `tira-desliza` y `suppressHydrationWarning` (`tiras.tsx` les pone el difuminado y trae a la vista la elegida).
- **Micrófono:** solo con las reglas de `lib/panel/grabadora.ts` (el permiso puede llegar con la pantalla ya cerrada).
- **Error y 404** (`app/aparte.tsx`, `app/aparte.css`, `app/panel/usar-falla.ts`): estilos propios y mínimos, porque su CSS se carga en todas las páginas.
- **Capas de CSS:** `@layer legado, u-base, u-kit;` al inicio de cada archivo. Lo viejo vive en `legado`, el kit en `u-base`/`u-kit` y lo propio de una
  pantalla va sin capa con su prefijo (`u-inicio-…`). Colores y medidas, siempre con las variables `--u-*`. Escritorio desde 900 px; en el teléfono,
  toques de 44 px y letra de 14 px o más.
- Fotos chicas con `<Miniatura>` (`miniatura.tsx`, `lib/fotos/miniatura.ts`: Storage de Supabase con ancho y calidad 70, y la original si falla); nunca donde
  se descarga, comparte o manda la original. Si la foto ya no existe, sale una casita gris.

### Reglas de siempre
- **Leer:** las páginas leen con la sesión del corredor (`lib/panel/sesion.ts`, RLS; el usuario y el corredor se piden a la vez). Lo que no depende de otra lectura va en el mismo `Promise.all`, y el
  marco no espera nada: la Energía y Administración llegan después (`use` con `<Suspense>`). **Escribir:** cada acción vive en el `acciones.ts` de su pantalla,
  comprueba con esa sesión que lo que toca es suyo y solo entonces usa el backend, siempre con `corredor_id`.
- **Un toque, un envío:** el botón se apaga mientras trabaja (`BotonEnviar`) y el servidor es la garantía: lo que le escribe a un cliente o crea algo lleva un
  campo oculto `envio` (`nuevoEnvio`) que la acción reclama con `reclamarEnvio` (`lib/panel/una-vez.ts`: clave con una huella de lo pedido, nunca el texto; se
  suelta si falla). Repetir lo que ya estaba hecho responde como hecho, no como error.
- **Deshacer:** lo que había viaja firmado al navegador y vence en una hora (`lib/panel/sello.ts`, `lib/crm/deshacer.ts`); se repone solo si nadie lo cambió
  después. Lo que ya salió por WhatsApp no se deshace, y se dice antes. El aviso sale donde estaba el dedo: su primer medio segundo no hace caso
  (`ui/dos-toques.ts`, también en la nota de voz), para que un doble toque no deshaga lo que se acaba de hacer.
- **Lo escrito no se pierde:** los formularios largos guardan el borrador en el navegador (`ConservarBorrador`) y no envían sin conexión. Lo leído del navegador se
  valida (`lib/panel/almacen.ts`) y la pantalla de error nunca muestra el mensaje técnico.
- **Números:** `miles` (`lib/panel/formato-panel.ts`), `montoExacto` y `plata` (`lib/crm/dinero.ts`) o `montoClaro` (`lib/crm/contable.ts`); nunca
  `toLocaleString("es-CR")`, que separa los miles con espacios. En palabras: `plural`, `enLista`, `algunos` y `acortar` (corta sin partir un emoji; `lib/formato.ts`). Periodos, con
  `lib/panel/periodos.ts` (en la zona del corredor, contra los mismos días del periodo anterior). Fechas, con `fechaCortaEn`.
- **No se pudo leer no es cero ni «no hay»:** una lectura que falla lanza o devuelve `undefined`, y la pantalla (y Patty) lo dice; nunca muestra ceros ni ofrece lo que quizá ya está.
- Una lista que se suma se lee completa con `todas` (`lib/datos/todas.ts`): la base corta en 1.000 filas sin avisar. **La misma tabla dos veces en un `select`:** las
  dos con alias (`hilo:mensajes(…)`, `pendientes:mensajes(id)`) y `referencedTable` con ese alias; si no, el orden y el límite caen en la otra.
- `?aviso=` solo para avisos fijos del código, sin datos de clientes; se quita de la dirección al mostrarse. Las direcciones viejas siguen sirviendo: al mover una
  pantalla se deja el camino que ya usan Patty, la extensión y los avisos de WhatsApp.

### Entrada y demo
- `/entrar` (`app/entrar/`): correo y contraseña o enlace mágico de Supabase Auth, sin crear usuarios desde ahí (el acceso lo da `/admin` → Accesos o
  `scripts/dar-acceso.mts`), con la marca del corredor (`lib/panel/marca.ts`: la de `?c=<slug>` o la del único que haya; el logo, en `/marca/<slug>/logo`). Otro enlace,
  solo pasado un minuto. Con la sesión abierta lleva al panel, salvo en la demo (`aDondeEntrar`).
- `proxy.ts` renueva la sesión; vencida, manda a `/entrar?aviso=sesion&volver=<ruta>` (`esRutaInterna` solo acepta `/panel/...`) y a una acción le contesta 401 con
  `x-action-redirect`.
- **Demo** (`DEMO_CORREO`, `lib/panel/demo.ts`): "Ver la demo" entra a un corredor **inactivo** con seis meses de historia inventada (`lib/panel/demo/`, `npm run demo`; el cron
  `/api/cron/demo` la deja como nueva cada noche), con una banda que lo dice; no abre si ese usuario es miembro de un corredor activo. Un corredor inactivo nunca manda nada por
  WhatsApp (`dependenciasPara`), no presta su marca a la entrada y en él no se suben ni mejoran fotos. Sin `WHATSAPP_ACCESS_TOKEN` el panel funciona igual y lo que tenga que
  salir falla con su mensaje.

### Inicio y avisos
- **Inicio** (`app/panel/(inicio)/`, `datosInicio` en `lib/panel/inicio.ts`, cuentas puras en `inicio-reglas.ts`) lee todo en una tanda: cifras del mes contra los mismos días del
  mes pasado (cada una abre su lista exacta), **Por hacer** (Te esperan / Para hoy / Esta semana), tu día con la hora de salida, los negocios abiertos, casas para tus clientes y lo que hizo la
  asistente en la semana. En el teléfono, primero lo que espera y lo secundario plegado.
- **Un aviso se resuelve donde está:** cada fila de `atencionDe` trae su paso; un recordatorio se cumple o se deja para otro día ahí mismo (`ui/acciones-recordatorio.tsx`, contando
  desde hoy) y una visita que ya pasó se anota sin salir. `textoPaso` (`lib/panel/paso.ts`) escribe el próximo paso igual en Inicio, Clientes y la ficha.

### Chats y Revisar
- **Chats** (`app/panel/conversaciones/`): lista, conversación y ficha corta del cliente en una pantalla (`u-lienzo`); en el teléfono, una a la vez. La lista vive en el `layout.tsx`:
  al pasar de un chat a otro no pierde su lugar. Lee `bandejaDe`, `buscarChats` (`lib/panel/bandeja.ts`) y `chatDe`, `mensajesAntes` (`lib/panel/chat.ts`); reglas puras en
  `bandeja-reglas.ts` y `chat-reglas.ts`. Con más de 200 chats salen los más nuevos y, al final, todos los que esperan (`conLosQueEsperan`).
- Abajo va **la respuesta por aprobar o la caja, nunca las dos**. Si el cliente escribió después de la propuesta, se dice y se pregunta antes de mandarla. Contestar a mano quita la
  propuesta; si esa tocaba una visita, se pregunta. Si la corrección ya no dice que sí a la hora que se iba a apartar (`pasaCon`, `lib/panel/confirma-visita.ts`), se pregunta si se manda
  sin agendar. Cada corrección va a `correcciones` y las 8 últimas entran como ejemplos de tono en `responder`.
- **Quién contesta** es un interruptor (Patty / Tú); todo lo que no salió por WhatsApp se deshace (`deshacerChat`).
- «Sin contestar» no cuenta un cierre de cortesía («Gracias», un pulgar arriba); es la misma cuenta en Inicio, Chats, Clientes y el plan de la mañana (`lib/datos/sin-contestar.ts`) y caduca a las dos semanas (`ESPERA_MS`). La pantalla se pone al día sola
  (`al-dia.tsx`) sin mover lo que se está escribiendo; buscar va por `POST` porque lo buscado puede ser un nombre.
- **WhatsApp del corredor:** siempre con `EnlaceWhatsApp` (un enlace que abre el toque); abrir la ventana al volver de una acción lo bloquea el navegador. Abrirlo no da nada por
  mandado: se pregunta.
- **Revisar** (`/panel/revisar`, `?ver=respuestas|casas`; `porRevisar` en `lib/panel/pendientes.ts`, reglas en `revisar-reglas.ts`): la cola de quienes esperan, primero quien quiere
  hablar y ya ofertó; `?chat=` abre a esa persona o dice que ya no espera. Al resolver una pasa a la siguiente sin recargar. Lo escrito se guarda por persona en la pestaña.
- **Casas para tus clientes** (match proactivo: `lib/crm/propuestas.ts` puro, `lib/panel/propuestas.ts`, `app/panel/propuestas-acciones.ts`): cruza casas activas de los últimos 14 días
  con clientes no cerrados ni perdidos con `busca`, agrupadas por casa y con el porqué de cada uno. El mensaje (`mensajePropuesta`) sale solo de la ficha, sin IA, y se puede cambiar.
  `enviarPropuesta` (con la ventana de 24 h abierta) manda el texto y hasta 4 fotos originales sin tomar el chat; `enviarCasa` es lo mismo desde un chat o la ficha. Lo propuesto y lo
  descartado se recuerda en `alertas` (`propuesta:…`, `propuesta_no:…`, 30 días); si no se puede leer, no se propone nada. Nada sale solo.

### Agenda
- **Mi día, Semana, Mes y Todas** (`app/panel/agenda/(vista)/`, `leerAgenda` y `leerMiDia` en `lib/panel/agenda-datos.ts`). «Mi día» es una ruta (`rutaDelDia`, `lib/agenda/ruta.ts`): a qué hora salir, el traslado, si no da
  tiempo, los huecos y a qué hora se vuelve. Es la misma cuenta del Inicio y del plan de la mañana (`horasDeSalida`). Las direcciones se arman con
  `enlaceAgenda` (`lib/panel/agenda-vista.ts`); «Todas» se baja para Excel.
- **Agendar y mover** (`/panel/agenda/nueva`, `/panel/agenda/visita/<id>/mover`): ofrecen `horasBuenas` (las mismas que da la asistente, primero los días en que ya va para esa zona) y muestran cómo queda el día y el
  mensaje exacto que le llega al cliente (`mensajeVisita`, `lib/agenda/mensaje-visita.ts`). Fuera de horario, sobre un rato apartado, sin tiempo para llegar o con el
  teléfono de otra persona (`dudaDeOtroNombre`): se pregunta antes de guardar.
- **Acciones** (`app/panel/agenda/acciones.ts`): `agendarVisita`, `moverLaVisita`, `cambiarLaVisita`, `corregirResultado`, `guardarDetalleVisita`, con `deshacerVisita` si al cliente no se le escribió. Una visita
  movida vuelve a «por confirmar» y nadie recibe dos veces el mismo «Le confirmo…». El aviso al cliente **no le quita el chat a la asistente** (`tomarControl: false`): así ella anota su «sí».
- **¿Cómo te fue?** (`agenda/como-te-fue.tsx`, `anotarComoFue`): resultado, una frase y el próximo recordatorio en un toque; sirve desde cualquier pantalla. Lo que se contó de cada visita lo decide solo
  `loContado` (`lib/agenda/lo-contado.ts`).
- **Mi horario** (`/panel/agenda/horario`, tres pestañas: Días y horas, Apartar tiempo, En mi calendario): qué días enseña, de dónde sale, cuánto dura, el margen y la anticipación. La zona de salida tiene que ser conocida.
**Apartar tiempo** (`/panel/agenda/bloquear`; en la base son `bloqueos_agenda`): con botones (día, rato, varios días), con palabras o por texto («apartar mañana
en la tarde», «no puedo el viernes», «quita lo del viernes», «al final sí puedo mañana») por WhatsApp del corredor y en el chat de Patty.
- **Primero el código** (`leerPedido` en `lib/agenda/bloquear.ts`, que lee la frase palabra por palabra con `leerFrase`, `lib/agenda/cuando.ts`): devuelve apartar, quitar o
  la pregunta que falta, con sus opciones. Lo que no sabe leer (varios días sueltos, «los viernes», «después de las 3») va a Haiku (`entenderPedidoApartado`,
  `prompts/apartar.md`) y **siempre** vuelve por `revisarOperaciones` (`lib/agenda/apartar-ia.ts`): la IA no puede cambiar el día que dijo ni hacer lo contrario.
- **Quitar solo quita lo que cabe entero en lo que pidió** (`cabeEnLoPedido`): unas vacaciones que tocan el viernes no se van por «quita lo del viernes»; se queda y se le
  dice cómo quitarlo. Quitar de más abre un rato en que no puede, y ahí le cae una visita.
- La pantalla muestra «Esto entendí» con los choques con visitas y Deshacer. Patty enlaza la propuesta sin guardar (`apartarConPatty`, `contestarConPatty`). WhatsApp guarda
  directo solo sin dudas ni choques (`apartarPorWhatsApp`, `contestarPorWhatsApp`): lo nuevo se aparta antes de quitar lo viejo. Demo sin gasto; 6 pedidos con IA por minuto.
- Un cambio aquí se prueba con `tests/apartar-frases.test.ts` (más de mil frases), `tests/apartar-quitar.test.ts` y `tests/acciones/apartar.test.ts`.

### Clientes y ventas (`app/panel/clientes`, reglas puras en `lib/crm/`)
- Cada cliente tiene etapa (nuevo, interesado, visita, negociando, cerrado, perdido), lo que busca (`contactos.busca`), la casa que quiere, oferta, notas, recordatorio e
  **Historia** (`actividades`, `lib/crm/actividades.ts`; anotar algo reinicia el «sin movimiento»). La asistente llena `busca` con la misma clasificación de Haiku y la
  etapa solo avanza sola (nuevo → interesado → visita); nunca retrocede ni toca un cliente cerrado o perdido.
- **Una sola lectura para todos los números** (`carteraDe`, `lib/panel/cartera.ts`; cuentas en `lib/crm/cartera.ts`, por días del calendario en la zona del corredor): Inicio, Clientes, Casas y Resultados dicen lo mismo. Dos
  clientes que quieren la misma casa cuentan una vez (`unoPorCasa`) y un trato sobre una casa que ya se vendió no cuenta (`casaYaCerrada`). Las rentas van aparte de las ventas, también en el plan de la mañana y en Patty
  (`ofertasEnPie`). Lo que puede entrar se
  muestra por escenarios, nunca con probabilidades inventadas.
- **Acciones** (`acciones.ts`; lo que leen y escriben, en `guardar.ts`): devuelven `Resultado` y ninguna le escribe al cliente. `cerrarVenta` es el único camino del dinero:
  guarda juntos etapa, precio, comisión, casa y día (hasta un año atrás) y también corrige, sin volver a fechar. Más de 3 veces el precio de lista, una comisión fuera de lo
  normal o una casa que ya está en el cierre de otro (`dudaDeOtroCierre`) se preguntan antes de guardar; sacar de Cerró una venta anotada también.
- **Deshacer** (`deshacerCambio`, `lib/crm/deshacer.ts`): lo que había viaja al navegador firmado y vence en una hora; se repone solo si el cliente sigue como lo dejó la acción.
- **Unir** a dos que son la misma persona (`unirCliente`, `lib/crm/unir.ts`): `unir_contactos` no copia el cierre ni la fecha de llegada, así que se escriben antes; dos ventas
  distintas no se unen.
- **Dinero:** la oferta y el cierre llevan su moneda (`oferta_moneda`, `cierre_moneda`) y **dólares y colones nunca se suman** (`lib/crm/dinero.ts`). `leerCifra` lee los montos y lo que
  no se entiende no guarda nada. La comisión acepta % o monto (`lib/crm/cierre.ts`; `corredores.comision_pct`, 5 % si no dice; en alquiler, un mes de renta). `montoContable`
  y `liquidacionCierre` (`lib/crm/contable.ts`): precio, descuento, comisión, IVA 13 % estimado y total a facturar.
- Con quién se saluda por escrito sale de `nombreParaSaludar` (`lib/crm/como-saludar.ts`): «doña Cecilia», «Sra. Rojas»; sin nombre de persona, sin nombre.
- `tests/acciones/base-crm.ts` rechaza lo que rechaza Postgres (vacíos en columnas obligatorias y columnas que no existen; `columnas.ts` las lee de las migraciones).
- **Ficha del cliente** (`app/panel/clientes/[id]/`): todo se lee de una vez en `leer.ts`, se arma puro en `armar.ts` y `reglas/`, y las piezas solo pintan. En la computadora, tres columnas; en el teléfono,
  «Antes de llamar» y «Qué sigue» arriba y el resto en pestañas. En «Corregir sus datos», el teléfono solo se cambia a quien nunca ha escrito por WhatsApp (por él se sabe de quién es cada mensaje) y
  cómo llegó, salvo a quien trajo un anuncio o el sitio web.
- **Ventanas compartidas:** cerrar (`cerrar.tsx`, `CerrarVenta`: sirve también para corregir), dar por perdido (`perder.tsx`, `PerderCliente`) y unir (`unir.tsx`, `UnirClientes`: compara las dos fichas y
  deja elegir qué queda). Se montan una vez, se les cambia el cliente y piden sus datos solas a `para-cerrar`, `para-unir` y `para-mandar`.

### Mis casas (`app/panel/propiedades`, reglas puras en `lib/crm/casas*.ts`)
- `casasDe` y `casaCompleta` (`lib/panel/casas-datos.ts`) dan todo lo que se muestra: días en oferta y desde cuándo, precio por metro contra sus otras casas parecidas (nunca «valor de
  mercado»), interesados, ofertas, visitas, anuncio, dueño, lo que falta y **qué sigue**. La lista filtra con los mismos `GRUPOS_CASAS` que cuentan los totales.
- **Vender, reservar, pausar, volver a ofrecer y cambiar el precio** (`ciclo-acciones.ts`, todas con `deshacerCiclo`): vender deja la casa vendida o alquilada, pasa a Cerró a quien compra y,
  solo si se marca, cancela y avisa las visitas de los demás, pausa el anuncio y pone recordatorios. Quién reservó y por qué se pausó van como marcas en `conocimiento`
  (`lib/crm/casas-marcas.ts`), sin tabla nueva.
- **Informe para el dueño** (`informe-acciones.ts`, `lib/fichas/informe-texto.ts`): texto para WhatsApp y PDF; nunca lleva nombre, teléfono ni monto de un comprador. Nada sale solo.
- **Casa del sitio (`DP-XXXXXX`):** sus datos se cambian en el sitio. Lo que el corredor marca aquí (vendida, reservada, pausada) queda anotado (`lib/sitio/marcas-de-estado.ts`,
  `lib/sitio/estado-portal.ts`) para que la importación de cada 10 minutos no la devuelva a la venta, y `avisoDelSitio` dice si allá sigue publicada.
- **Lista y Comparar** (`(lista)/`, `comparar/`; reglas en `lista-casas.ts` y `comparar-casas.ts`): pestañas `?ver=oferta|cerradas|pausadas|todas`, lo que pide atención (`?atender=`), tabla o fichas, y todo lo elegido queda
  en la dirección, que también baja la lista para Excel (`/descargar`). Comparar, de 2 a 4 casas y, con `?cliente=`, qué cumple cada una de lo que busca. Las ventanas de vender, reservar, pausar y precio (`ciclo.tsx`) son las mismas en la
  lista y en la ficha. `leerPrecioCasa` (`lib/panel/formularios.ts`) lee el precio y pregunta lo raro.
- **Ficha** (`[id]/`, reglas en `casa-ficha.ts`): `?ver=va|datos|fotos|promocion` y `?hacer=vender|reservar|informe|…` abre esa ventana al llegar (`opciones.ts`). «Mandársela a un cliente» (`mandar.tsx`, `para-mandar/`) manda el mensaje con fotos, la
  ficha en PDF o el enlace si la ventana de 24 h está abierta; si no, abre WhatsApp con el texto. El orden de las fotos se guarda arrastrando o con el teclado (`orden-fotos.ts`).
- **Agregar una casa** (`app/panel/propiedades/nueva/`): contarla (texto o voz), pegar un texto (`?modo=texto`) o llenar la ficha (`?formulario=1`). Las tres llenan la misma casa, guardada en el navegador
  7 días. Con venta o alquiler, tipo, zona y precio queda en oferta; con menos, pausada y diciendo qué falta (`?lista=<id>`, `completarCasa`). Una igual se pregunta antes. Sin energía o en la demo la entiende
  el código (`contarCasa`, `leerTextoPegado`), y se dice. Los teléfonos, correos y el nombre del dueño que vengan en el texto no pasan a la
  descripción pública.
- **Los datos se cambian en su sitio** con `EditarBloque` (`app/panel/propiedades/formulario-bloques.tsx`) y `guardarBloqueCasa`: tipo, zona y precio, medidas, descripción y otros. Un campo que no se manda no
  cambia; una casa del sitio solo deja la zona y el estado (`seCambiaAqui`). Los datos en palabras salen de `lib/propiedades/datos-casa.ts` (`datosDeLaCasa`, `esencialesQueFaltan`, `precioEnTexto`).
- **Fotos** (`app/panel/propiedades/subir-fotos.tsx`, reglas en `lib/propiedades/subir-fotos.ts`): suben de a dos con avance foto por foto y «Volver a intentar»; hasta 30 por casa.
- **Zonas** (`lib/agenda/zonas.ts`, `ZONAS_CONOCIDAS`, `normalizarZona`): cada una con cantón, distrito y nivel; traslado de ciudad hasta 20 km y de carretera después; una casa lejana se
  ofrece en la última hora de cada franja. `resolverZona` (`lib/sitio/ubicacion.ts`, la usa la importación del sitio): el barrio dentro de su distrito gana; contradicción, nombre ambiguo o zona
  genérica → **ubicación por confirmar**, que vive en `conocimiento` (tema `Ubicación <código>: …`: pendiente, activa —la `respuesta` manda sobre el sitio— o archivada) y se contesta en Mis casas,
  en su ficha o en Cerebro (`confirmarDondeQueda`).

### Dueños directos y Anuncios
- **Dueños directos** (`app/panel/duenos`): `duenosDe` (`lib/panel/duenos-datos.ts`) arma la lista, el embudo (cuenta a los que se cayeron en la etapa a la que llegaron) y qué sigue con cada uno;
  `duenos-lista.ts` decide qué entra en cada parte (`?etapa=`, `?vista=tablero`, `#dueno-<id>` abre su ficha) y `duenos-demanda.ts`, lo que piden los clientes y ninguna casa cumple. Mover, descartar,
  «Es corredor» y «Pasarla a Mis casas» se deshacen y no pisan lo que cambió en otra pantalla. Lo escrito en la ficha sin guardar y los mensajes que preparó la asistente quedan un día
  en esa pestaña (`duenos-guardado.ts`): el teléfono recarga la página al volver de WhatsApp.
- Los enlaces a `/panel/duenos/extension` son `<a>` normales: Chrome mete la extensión solo al cargar el documento entero.
- **Anuncios:** `anunciosDe` (`lib/anuncios/datos.ts`) arma por código la tabla, las cifras de 30 días, una frase por anuncio y «Qué hacer hoy»; el comando «reporte» usa las mismas
  cuentas. Cuenta a quien escribió por el enlace, aunque ya fuera cliente. `prepararAnuncioDeCasa` prepara título, texto y orden de fotos (en la demo, sin gasto).
  Cada anuncio tiene su página (`/panel/anuncios/<id>`, también el quitado; ahí llevan los enlaces de las demás pantallas) y la guía de publicar en 3 pasos. Reglas de la pantalla en `lib/anuncios/pantalla.ts`; botones y ventanas de un anuncio para
  otras pantallas en `app/panel/anuncios/ventanas.tsx` (`VentanasAnuncios`, `BotonAnuncio`, `MenuAnuncio`).
- **Vencimiento** (ver «Anuncios de Encuentra24»): todo con Deshacer. El aviso de 3 días no sale para casas vendidas o alquiladas. «Leer este anuncio» sobre uno vencido,
  pausado o quitado con la fecha pasada le pone 30 días.

### Resultados (`app/panel/negocio`, dirección `/panel/negocio`)
- `resultadosDe` (`lib/panel/resultados-datos.ts`) usa la misma cartera que Inicio y Clientes (`carteraDe` + `armarResultados`): no hay otra cuenta del dinero. Los textos con números y qué lista abre cada
  cifra salen de `lib/panel/resultados-reglas.ts` (pura); sus pruebas revisan que cada lista tenga justo a los que cuenta su cifra.
- Se mira por `?periodo=mes|mes_pasado|trimestre|anio|anio_pasado|todo` y `?tipo=ventas|alquileres`; `#lista-<clave>` abre a quienes forman una cifra.
- «Tu sitio web» como origen no está en la base: se reconoce por la visita que pidió ahí y por el mensaje del botón de WhatsApp de cada casa (`delSitioWeb` y `origenCon`: igual en la lista, la ficha y Resultados).
- Se baja en PDF (`lib/panel/informe-resultados.tsx`) y en lista para Excel (`/panel/negocio/cierres?periodo=&tipo=`; `listaExcel`, `lib/panel/lista-excel.ts`, neutraliza fórmulas y también la usan Clientes, Mis casas y Agenda).

### Cerebro de IA (`app/panel/cerebro`) y Probarla (`app/panel/probar`)
- Un solo lugar con cuatro pestañas: Resumen, Enseñarle (`?ver=sabe`), Cómo contesta (`?ver=contesta`) y Probarla (`/panel/probar`). `leerVista` (`lib/panel/cerebro-vistas.ts`) lleva a su lugar las direcciones viejas (`necesita`, `dudas`, `errores`, `fuentes`).
- **Resumen:** `contarPatty` y `hechosDe` (`lib/panel/cerebro-cifras.ts`, pura) cuentan mensajes y visitas de 7 días, 30 días o este mes (`?periodo=`) contra el tramo anterior; `lib/panel/cerebro-datos.ts` los lee. Cada cifra abre la lista de lo que contó (`?ver=hizo&que=`, `?ver=preguntaron&de=`). «Contestó» es lo que salió a un cliente: no cuenta los recordatorios (`sistema`), lo que no le llegó ni las respuestas que se retiraron solas. Con menos de 15 revisadas (`MINIMO_REVISADAS`) no hay porcentaje.
- **Enseñarle** y **Cómo contesta** (con las piezas de Ajustes): `ensenarAlCerebro` y `ponerRespuesta` (`lib/panel/cerebro.ts`) preguntan antes de cambiar un tema que ya existe y rechazan lo que parece dato del dueño de una casa (`datoDelDueno`), porque lo enseñado se usa con los clientes. Todo se deshace (`restaurar`). Al contestar entran las 60 cosas más nuevas (`MAX_AL_CONTESTAR`) y 8 correcciones (`CORRECCIONES_EN_USO`).
- **Mapa** (`?ver=mapa`): `mapa-interactivo.tsx` dibuja y `lib/panel/cerebro-mapa.ts` acomoda los nombres sin cortarlos ni encimarlos.
- **Probarla:** `simularTurno` (`lib/simulador/simulador.ts`) corre `procesarMensaje` con un repositorio que solo lee: nada se escribe en mensajes ni citas ni sale por WhatsApp; respeta la Energía y solo anota el costo. Escribe un cliente nuevo o uno suyo (`clienteDePrueba`). En qué se basó cada respuesta lo compara el código (`queUso`), no lo dice el modelo. Calificar enseña de verdad (`calificarRespuesta`). La prueba y las 10 anteriores viven en el navegador, por corredor (`lib/simulador/guardado.ts`).

### Ajustes y puesta en marcha
- **Ajustes** (`app/panel/ajustes/`, siete secciones con `?ver=`, `lib/panel/ajustes-secciones.ts`): el índice enseña el valor de cada una y qué hay que revisar. **Cada tema guarda lo suyo** (`acciones.ts`), con el motivo junto al campo y Deshacer. Reglas en
  `ajustes-reglas.ts` y `ajustes-zonas.ts` (las zonas se eligen de la lista: su dirección en Encuentra24 la arma el código).
- **Resumen** dice cómo está cada conexión de verdad (`ajustes-estado.ts`: WhatsApp, Google, el buscador, el modo) y **Consumo**, el mes en curso contra el tope (`ajustes-consumo.ts`); nunca dinero de IA.
- **Puesta en marcha** (`/panel/empezar`, `lib/panel/puesta.ts`): seis pasos con su dato real, cinco obligatorios (Google es opcional). «Está lista» solo con los cinco hechos. Contestar sola se decide en
  `/panel/empezar/sola`, con lo que muestran las respuestas aprobadas, corregidas y descartadas de 30 días (`comoLeHaIdo`).

### La asistente en el panel (`corredores.nombre_asistente`, se cambia en Ajustes)
- **El chat** (`app/panel/patty-chat.tsx`): en la computadora, un panel de 420 px a la derecha que sigue abierto al cambiar de pantalla (si cabe, corre el contenido; si no, va encima); en el
  teléfono, pantalla completa y «Atrás» lo cierra; en grande, `/panel/patty`. Se descarga al primer `abrirPatty` (`patty-carga.tsx`). **Lo que se conversa vive aparte de la
  pantalla** (`lib/panel/patty-charla.ts`, probado sin navegador; `patty-almacen.ts` lo conecta): cerrar el panel o cambiar de pantalla no corta la respuesta que viene ni borra lo escrito. Se pregunta
  por `POST /panel/patty/preguntar` (una ruta, porque las acciones del servidor salen de una en una y guardar tendría que esperarla) y se puede detener o repetir. El navegador recuerda las 10 últimas
  conversaciones (`patty-conversaciones.ts`).
- **Al abrirlo:** lo de hoy, armado por el código con los avisos de la campana (`/panel/patty/hoy`, `patty-hoy.ts`), preguntas según la pantalla (`patty-pantalla.ts`) y las herramientas.
- **Qué sabe:** el resumen de `lib/panel/patty.ts` (plan de hoy, visitas de 7 días, clientes, dudas, casas y la sección **Negocio** de `negocio-patty.ts`) y lo que se ve en la pantalla abierta
  (`patty-datos-pantalla.ts`), con las mismas cuentas de esas pantallas.
- Contesta `cerebro.conversarConCorredor` (`prompts/patty.md`) con `web_fetch` y **búsqueda en internet** (`web_search_20260209`, hasta 3 por pregunta, ubicación solo por zona horaria —un país que la
  búsqueda no localiza da 400—; se prende con `PATTY_BUSCAR_WEB=1` y, si la API la rechaza, se repite sin buscar; cada una suma USD 0,01). El código agrega «Fuentes:» (`lib/asistente/fuentes-web.ts`); lo de
  internet nunca se presenta como dato de sus casas.
- **No escribe en la base ni manda nada**, salvo dos cosas que resuelve el código: apartar tiempo (con Deshacer en el mismo mensaje) y **cargar una casa** («agrega esta casa: …», `pideCargarCasa`): la misma
  conversación de Agregar casa (`patty-charla-casa.ts`, `conversarCasa`), que queda en pausa con «Seguir» si en medio se pregunta otra cosa y **solo guarda al confirmar** (`guardarCasaConversada`). Las fotos viven en
  memoria y suben a 2400 px al guardar (`patty-casa.ts`).
- **Lo que contesta** se dibuja sin HTML (`patty-contenido.tsx`, lector `lib/panel/markdown.ts`): títulos, listas, tablas, citas y **diagramas** (```mermaid, modo estricto). «Hacer PDF» y «Hacer imagen» (o `<<pdf Título>>` y
  `<<png Título>>`, si los pide) arman sin IA un PDF (`pdfDePatty`, `lib/panel/pdf-patty.tsx`) o una lámina (`laminaPng`) con la marca del corredor; no se guardan. Un resumen o una tabla «en imagen» no va a la IA de imágenes (`pideImagen`).
- **Herramientas** (`patty-menu.tsx`; también con palabras, `pideHerramienta`, y la casa sale de `casaNombrada`): fotos de una casa, post, historia, ficha PDF (4 por minuto) y video (lleva al estudio), revisar mis casas
  (`revisarCasas`), dueños directos (`duenosPatty`) y subir fotos al sitio, sin IA; mejorar fotos (`mejorarFotoRedes`), con IA y sin tocar la original. Acciones en `patty-herramientas-acciones.ts`; tarjetas en `patty-herramientas.tsx` y `patty-paneles.tsx`.
- **Casa nueva con fotos y texto (portal y sitio)**: Patty pide el texto (pegado o contado), pregunta si lo mejora o lo deja tal cual y
  `armarCasaDesdeTexto` (`patty-casa-sitio-acciones.ts`, `lib/propiedades/casa-texto.ts`, `prompts/casa-texto.md`, texto como dato) arma ficha y textos es/en (tal cual: la descripción es el texto pegado, lo garantiza el código).
  Pregunta una cosa a la vez (`siguientePregunta`): lo esencial siempre; lo demás y las dudas de la IA, una vez. Publicar (`publicarCasaEnSitio`,
  `lib/sitio/casa.ts`): POST firmado a `recibir-casa` (misma firma y secreto que `recibir-fotos`) con la ficha leída de la casa guardada, los textos y hasta 12 fotos propias; la casa toma el código DP-XXXXXX del sitio y sus fotos la
  `fuente` de allá con `al_sitio`, así la importación no la duplica. Demo simulada; 3 publicaciones y 8 turnos por minuto; doble toque con `reclamarEnvio`.
- **La guía** (`guia.tsx`, reglas en `lib/panel/guia-pasos.ts`): al final de la respuesta pide pasos `<<ir /panel/…>>`, `<<señalar lugar | texto>>`, `<<tocar lugar>>` y `<<escribir lugar | texto>>` sobre elementos con
  `data-patty`; un cursor con su nombre se mueve, resalta y abre. Solo toca enlaces, pestañas, menús y lo plegado, y solo escribe en campos: nunca guarda, envía ni borra. **Quien cambie un `data-patty`, una ruta o el título de una
  pantalla pone al día `prompts/patty.md` y `patty-pantalla.ts`** (y `DENTRO_DE`, si va dentro de un menú): `tests/guia.test.ts` compara el catálogo y el código en los dos sentidos.
- **Patty flotante** (≥ 900 px; `patty-mascota.tsx`, reglas en `lib/panel/mascota.ts`): ilustración propia en SVG (`patty-dibujo.tsx`, sin fotos) que piensa, se alegra, avisa con el mismo número del menú, se duerme (5 min sin actividad o de
  noche) y respeta `prefers-reduced-motion`. **Nunca tapa un botón ni un texto**: si su lugar está ocupado se recoge en una pestaña junto al borde y, si ni así cabe, se aparta (`puestoDe`). No sale en Chats, en Revisar ni con el chat
  abierto. Se arrastra o se mueve con las flechas; la «×» la esconde y vuelve desde el menú de la cuenta (`mascota-interruptor.tsx`).

## Sitio web del corredor (`lib/sitio/publico.ts`, `app/api/sitio/<slug>/…`)
El sitio público del corredor (el de Deluxe está hecho en Lovable) usa el portal como fuente de verdad, por tres
direcciones públicas con CORS abierto (los datos son públicos) y el corredor identificado por `corredores.slug`:
- `GET casas`: casas activas con fotos, solo campos publicables (nunca notas, comisiones ni clientes), fotos originales
  en orden y `whatsapp` (wa.me a la asistente con la referencia: "me interesa la propiedad DP-01… que vi en su sitio web").
  Una casa vendida o pausada sale del sitio sola (caché de 60 s).
- `GET horarios?casa=<id>`: horas libres de la agenda real (`horariosLibres`: horario, bloqueos, visitas y traslado a
  la zona de la casa), agrupadas por día.
- `POST visita` (JSON `{casa, inicio, nombre, telefono, correo, notas, acepta, empresa}`): valida (`leerPedido`; `empresa`
  es trampa para robots y `acepta` el aviso de privacidad), frena ráfagas por conexión y por teléfono (`reclamar_alerta`
  con huellas, sin guardar IP ni número), vuelve a comprobar que la hora sigue libre, crea o encuentra el cliente,
  la visita "por confirmar" (`crearVisita`, sin escribirle al cliente), anota en la Historia que vino del sitio y le avisa
  al corredor con la plantilla. El cliente queda con origen `whatsapp` (no hay origen "sitio" en la base todavía).
- **Importación cada 10 minutos** (`lib/sitio/importar.ts`, cron `/api/cron/sitio`; solo escribe lo que cambió): lee la exportación JSON del sitio
  (`fuentesSitio()`: Deluxe → función `exportar-propiedades` de su Supabase; otras con `SITIO_FUENTES`) y crea o pone al
  día cada casa por su código del sitio (`DP-XXXXXX`, el sitio manda en esas casas: los destacados van en la descripción),
  copia las fotos al bucket propio y quita las que allá ya no están (`fotosDeCasa`: solo Storage público del mismo proyecto
  —`<ref>.supabase.co` o `<ref>.storage.supabase.co`, https, sin puerto ni `..`—; acepta la dirección transformada
  `/render/image/` y la llave `bucket/archivo`; hasta 60 por casa en su orden, 80 por vuelta, `fotos[i].fuente`; el registro
  `importar_sitio_fotos` deja solo cuentas). Las casas que el sitio trae de Encuentra24 llegan con `imagenes: []` porque en
  su base no tienen fotos, y el sitio tampoco las muestra (filtra las que no tienen): se arregla subiéndoles fotos allá; vendida allá → vendida/alquilada; oculta o desaparecida → pausada; borra las de ejemplo (`EJEMPLO-*`).
  **Lo que el corredor marca en el panel manda sobre el estado del sitio:** vendida, reservada o pausada queda anotado en `alertas`
  (`estado_portal:…`, `lib/sitio/marcas-de-estado.ts`) y la importación no la devuelve a la venta; `avisoDelSitio`
  (`lib/sitio/estado-portal.ts`) dice si allá sigue distinta. Los campos que manda el sitio están en `lib/sitio/casa-del-sitio.ts`: en
  el panel no se editan.
  Las casas hechas en el portal no se tocan, y las importadas no se devuelven al sitio en `GET casas`.
- **Modo corredor** (`lib/sitio/modo-corredor.ts`, botón en la ficha de la casa): enlace `<sitio>/share/<slug>` de la casa sin los
  datos de contacto del corredor, para pasarlo a otro corredor. Solo en casas del sitio (`DP-XXXXXX`, activas); el slug se lee de
  la exportación (caché de 5 min) y la dirección del sitio sale de `sitiosWeb()` (`SITIO_URLS`).
- **Subir fotos al sitio desde el chat de Patty** (fotos adjuntas + «sube estas fotos al sitio / a la casa de Escazú / a DP-…»,
  `pideSubirAlSitio`; tarjeta `app/panel/patty-sitio.tsx`, reglas puras `lib/panel/sitio-fotos.ts`, acciones
  `app/panel/patty-sitio-acciones.ts`): casa del sitio (DP-, activa; `proponerCasa` por código, título o zona, o buscador) →
  las fotos suben del teléfono a `fotos/<corredor>/<casa>/al-sitio/` (2400 px) → "¿Las mejoro con IA?" (una por una, permiso de
  imágenes y Energía; la mejorada va aparte, `-mejorada.jpg`, y se elige Original/Mejorada) → orden y portada → tarjeta y **solo con
  "Sí, subir al sitio"** sale un POST firmado (`lib/sitio/fotos.ts`: `x-firma` = HMAC-SHA256 del cuerpo `{codigo, fotos:[{url,
  orden}], portada_url?, ts, nonce}`, `SITIO_FOTOS_URL` / `SITIO_FOTOS_SECRETO`, valor o JSON por slug) a la función
  `recibir-fotos` del sitio, que baja las fotos solo del Storage del portal, las suma a `properties.images` (bucket
  `property-media`) y nunca borra. Resultado en el chat: las fotos como quedaron allá y "Ver la casa en el sitio" (solo del
  origen de `sitiosWeb()`). Las fotos se anotan en la casa del portal con `fuente` (normalizada con `fotosDeCasa`) y `al_sitio`,
  así la importación no las copia otra vez. Frenos: 6 preparaciones, 12 mejoras y 3 envíos por minuto; doble toque con
  `reclamarEnvio`; firma rechazada → soporte (`error_sitio_fotos`). Demo: simulado, nunca llama al sitio ni sube nada.

## Monitoreo (`lib/monitoreo/`)
Cada llamada a Claude deja una traza `llamada_claude` (modelo, ms, tokens, caché leída y escrita, motivo de parada;
nunca contenido) y tiene tiempo de espera de 90 s con 1 reintento (`lib/asistente/cliente-claude.ts`); OpenAI, 120 s y 1
reintento. El panel y el webhook tienen `maxDuration` 300 s: una llamada colgada termina en error (y aviso al corredor), no
en una función cortada sin aviso.
Errores (`registrar("error_…")`), fallas del webhook, crons fallidos, mensajes no entregados y costo de
IA del día por encima de `COSTO_DIARIO_ALERTA_USD` llegan como alerta por WhatsApp a `SOPORTE_WHATSAPP`
(plantilla de aviso), una por clave y hora como máximo (`reclamar_alerta`). En serverless, cada ruta
espera las alertas pendientes (`esperarAlertas`). Lo que falla sin cortar el flujo (Google Calendar no responde, una
visita no se sincroniza) no se traga: `reportarFalla()` (`lib/monitoreo/fallas.ts`) lo registra y avisa a soporte; si
Google no deja leer lo ocupado, además queda en `google_conexiones.ultimo_error` y el corredor lo ve en Ajustes. Prueba: `GET /api/monitoreo/prueba` con
`Authorization: Bearer $CRON_SECRET`.

## Anuncios de Encuentra24
Encuentra24 no tiene API: la asistente prepara y vigila, el corredor publica. Cada anuncio tiene una
`referencia` que va en el enlace wa.me de la descripción; el primer mensaje del cliente la trae y
`atribuirContacto` enlaza el contacto al anuncio. Un anuncio nace como `borrador` (sin `e24_id` ni `url`)
y pasa a `activo` cuando el corredor abre el anuncio ya publicado en su Chrome y toca **Leer este anuncio** en la
extensión: la página trae la referencia (en el enlace wa.me) y el servidor le pone `url`, `e24_id` y `publicado_en`.
Desde la 1.6.0 la extensión además llena el formulario de publicar con el anuncio preparado ("Llenar con Patty"); publicar lo toca el corredor. Con un anuncio que no es suyo preparado, el mismo botón trae la casa a Mis casas, pausada.

**Vencimiento** (`lib/anuncios/vigencia.ts`, puro): un anuncio dura 30 días (`DURACION_ANUNCIO_DIAS`) y se avisa 3 días antes. Al pasar a `activo` (Leer este anuncio) se pone `vence_en` = publicado + 30; si estaba `vencido` y se vuelve a leer, queda activo desde hoy + 30 con el aviso reiniciado. El cron cada hora (`avisarVencimientos`) rellena `vence_en` a los activos que no lo tienen, avisa una vez a 3 días (título y fecha armados por el código, «renuévalo y toca Ya lo renové») y pasa a `vencido` los que ya pasaron (solo activos). En Anuncios, en la página de cada uno y en la guía de publicar se ve "Vence el… / Vence en N días / Venció el…" (ámbar con ≤ 3 días) con «Ya lo renové» (30, 90 o 180 días), cambiar la fecha, pausar y quitar (`app/panel/anuncios/acciones.ts`: sesión, anuncio del corredor, fecha de 1 año atrás a 180 días adelante).

Lectura del sitio: las páginas son una app Next.js y cada anuncio viene como JSON en el payload de
React Server Components; `lib/encuentra24/parsear.ts` lee ese JSON (no clases CSS). El campo
`advertiserType` dice "Agente" o "Propietario". Paginación: `?page=N`. El sitio está detrás de
Cloudflare: hace falta un navegador real (`worker/navegador.ts`), volumen bajo y pausas.
`lib/encuentra24/busqueda.ts` recorre las zonas (`corredores.zonas_e24`, slugs de la URL) por turnos,
descarta agentes, ya vistos, fuera de rango y corredores bloqueados, y Haiku confirma dueño o corredor.
Si Encuentra24 bloquea o no trae anuncios, la búsqueda avisa a soporte (extensión) o falla el workflow. Los dueños quedan en
`leads_duenos` y el corredor los ve en el panel (Vender → Dueños directos) como embudo de captación: Encontrados, Les
escribí, Respondieron, Visité la casa, Firmaron y Publicadas ("Pasarla a Mis casas" crea la casa con los datos del
anuncio y la enlaza en `leads_duenos.propiedad_id`); si hay WhatsApp
(`WHATSAPP_ACCESS_TOKEN` y números del corredor), además le llega la lista, y si su ventana de 24 horas
está cerrada, queda en `envios_pendientes` y sale cuando escribe. Sin WhatsApp la búsqueda corre igual.
Probar la lectura sin tocar datos: `npm run duenos:prueba -- <zona> [páginas]`. El acceso a datos va por `lib/datos/repositorio.ts`
y Claude por `lib/asistente/cerebro.ts`; ambos son interfaces para poder probar con dobles.

## Instrucciones del agente
Versionadas en `prompts/`, una por tarea: clasificar, responder, agendar, analizar, anuncio,
dueño o corredor. Un cambio de tono o de instrucciones se prueba con el set de conversaciones antes de unirse.

## Datos
| Tabla | Qué guarda |
|---|---|
| corredores | Datos del corredor, números de WhatsApp, zonas, tono, escalamiento, plan y topes |
| miembros | Qué usuario de Supabase Auth ve qué corredor (Patricia y soporte) |
| propiedades | Propiedades activas: ficha, precio, zona, fotos, enlace de Encuentra24 |
| contactos | Clientes y prospectos, con origen y anuncio que los trajo; CRM: etapa, qué busca, notas y seguimiento |
| conversaciones / mensajes | Historial de WhatsApp, quién respondió, intención, borradores |
| citas | Visitas agendadas; una restricción de exclusión impide citas encimadas |
| horarios_visitas | Franjas semanales en que el corredor acepta visitas |
| bloqueos_agenda | Excepciones a la agenda (vacaciones, compromisos) |
| anuncios_e24 | Anuncios (borrador o publicados), texto preparado, vencimiento y referencia para atribuir contactos |
| leads_duenos | Búsqueda semanal: puntaje, señales, estado de contacto |
| corredores_bloqueados | Corredores conocidos que no se captan como dueños (nombre, teléfono o cuenta de Encuentra24) |
| envios_pendientes | Mensajes largos para el corredor que esperan a que abra la ventana de 24 horas |
| uso_mensual | Mensajes, llamadas a Claude y costo por corredor y mes |
| planes_dia | Plan del día generado por corredor y fecha, y si ya se entregó |
| correcciones | Correcciones del corredor a borradores: ejemplos de tono |
| uso_diario | Mensajes, llamadas, imágenes, audio y costo de IA (Claude, imágenes y transcripción) por corredor y día |
| alertas | Última vez que se mandó cada alerta de monitoreo (sin ráfagas) |
| actividades | Historia de cada cliente: llamadas, mensajes, visitas, notas, etapas, ofertas y cierre |
| conocimiento | Cerebro de la asistente: lo que el corredor le enseñó y las dudas que no supo contestar |
| extension_conexiones | Extensión de Chrome conectada a un corredor: huellas del código y del permiso, último uso |
| google_conexiones | Gmail y Google Calendar del corredor: permiso cifrado, correo, hasta dónde leyó, resumen enviado |
| correos_procesados | Correos que la asistente revisó: cliente u otro, remitente, asunto, resumen y si dejó borrador |
| plataforma | Valores de toda la plataforma: topes de gasto de IA por día y por mes (una sola fila) |
| superadmins | Correos de quienes entran a /admin (solo los lee el backend) |
| busquedas_extension / busquedas_extension_anuncios | Búsqueda de dueños en curso desde la extensión y anuncios leídos (se borran al terminar) |

## Comandos
- `npm run dev` — app local.
- `npm run typecheck`, `npm run lint` (ESLint con la config de Next; las excepciones van con su razón en
  `eslint.config.mjs` o en la línea) y `npm run build` — antes de cada push. El CI los corre en cada PR y main
  debería exigirlos (protección de rama: trabajos `app` y `db`).
- `npm run test:cobertura` — las pruebas con cobertura (la corre el CI). Tiene un piso en `vitest.config.mts`
  apenas debajo de lo medido (50 % de sentencias): si baja, el CI falla. Las **acciones del servidor** se prueban en
  `tests/acciones/` sin Next ni Supabase (`entorno.ts`: Supabase en memoria que aplica los filtros y el tope de 1.000 filas, y anota cada
  escritura; `mocks/`: redirect, sesión, backend). Cada acción nueva lleva su prueba de "con datos de otro corredor no
  hace nada" (y en `/admin`, de "sin ser superadmin, 404"). Lo menos probado: Google y mover o cancelar visitas.
- `npm test` — pruebas unitarias (vitest) de `tests/`: firma de Meta, parseo del webhook y el flujo
  de la asistente y la agenda con dobles en memoria (`tests/dobles.ts`), disponibilidad, ICS, recordatorios, plan del día, mensajes del corredor, anuncios y búsqueda de dueños
  (`tests/fixtures/e24.ts` arma páginas con la estructura real y datos ficticios).
- `npm run test:db` — crea una base desechable en un Postgres local (usa `PGHOST`, `PGPORT`, `PGUSER`),
  aplica `supabase/tests/shim_supabase.sql`, las migraciones y la semilla, y corre las pruebas SQL de
  `supabase/tests/`. Incluye la prueba de que un corredor no ve datos de otro.
- `SUPABASE_ACCESS_TOKEN=… npx tsx scripts/montar-supabase.mts <ref> [https://dominio]` — monta o pone al
  día el Supabase real por la API de administración (migraciones pendientes, semilla la primera vez, Auth,
  revisión de RLS y buckets; llaves en `.env.local`). Necesita `api.supabase.com` y `*.supabase.co` permitidos.
- `npm run demo` — crea o deja como nueva la cuenta de demo (lee `.env.local`: `SUPABASE_URL`,
  `SUPABASE_SERVICE_ROLE_KEY`, `DEMO_CORREO`).
- `npm run eval:conversaciones` — set de conversaciones (`evals/conversaciones/`): corre cada caso por la
  asistente con Claude real (base y WhatsApp simulados) y califica con código intención, escalamiento,
  agenda, avisos, cifras inventadas y fechas del modelo. Necesita `ANTHROPIC_API_KEY` y cuesta llamadas.
  Hoy son 32 casos sintéticos; se completan con conversaciones reales de Patricia.

## Forma de trabajo
Una rama por entregable, plan antes de código, pruebas de la parte nueva, set de conversaciones,
vista previa de Vercel probada con un número real, y luego unir a la rama principal. Para entrar al panel en una vista previa,
`NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` tienen que estar también en el ambiente Preview de Vercel.
Toda migración nueva va en un archivo nuevo de `supabase/migrations/`; nunca se edita una ya aplicada.
