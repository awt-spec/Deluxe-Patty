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
  `uso_mensual` (`registrar_imagenes`). **Imagen para redes** (`/panel/propiedades/<id>/redes`, `lib/redes/`): post
  cuadrado e historia con foto, precio, datos y la marca del corredor, armada por código con `next/og` (sin IA,
  sin cifras inventadas), y el texto para copiar.
  Esa pantalla es un **estudio** con tres pestañas (`?ver=imagen|video|texto`): Imagen (se elige la foto; "Mejorar esta
  foto con IA" usa `mejorarFotos(…, soloUrl)`), Texto editable con IA (`mejorarTextoRedes`, `cerebro.textoRedes`,
  `prompts/redes-texto.md`) y **Video**, que se arma en el navegador con canvas + MediaRecorder (`dibujo.ts`,
  `lib/redes/video.ts`) con las fotos reales: portada, fotos (zoom lento y fundido), datos y cierre con la marca; 9:16 o
  1:1, hasta 45 s; prefiere MP4 H.264 y si no cae a WebM. Tiene 3 estilos (Elegante, Moderno, Limpio; reglas puras en
  `lib/redes/estilo-video.ts`: foto por proporción —llena, paneo o completa sobre su fondo desenfocado—, transiciones,
  zonas seguras 14 %/20 %), datos con íconos y cifras de la ficha, y música opcional del corredor (archivo propio,
  mezclado en el teléfono; no se sube ni se guarda). La IA solo propone el guion (`proponerGuionVideo`,
  `prompts/redes-video.md`: orden de fotos por id y textos de hasta 60 caracteres); precio y datos los escribe el código.
  `lib/redes/cifras.ts` descarta lo que traiga cifras fuera de la ficha y repone precio, código y contacto; en la demo la
  respuesta es simulada. Las fotos para el canvas se cargan con CORS y, si no, por `redes/foto?img=` (solo fotos de esa casa).
  **"Pídeselo a …"** en las tres pestañas (`redes/chat.tsx`, `lib/redes/chat.ts`, `prompts/redes-chat.md`): el corredor pide con
  sus palabras y el modelo (`chatRedes`, `textoRedesPedido`) devuelve operaciones que el código valida y aplica, con Deshacer.
  Video: mover, portada, quitar, agregar, texto, duración de escena o total, estilo, formato y datos. Imagen: elegir, mejorar,
  quitar cosas sueltas o amueblar, siempre como variante ilustrativa y con "¿Hacerlo?" antes de gastar; `vetoImagen` niega antes
  de llamar a Claude o a OpenAI lo que cambia la casa o tapa daños. Texto: solo se aceptan las cifras que el corredor escribió
  en su pedido (`conCifrasDichas`). Hasta 6 pedidos por minuto, pedido de máximo 500 caracteres tratado como dato; en la demo
  lo entiende el código (`interpretarDemo`) sin gastar.
- **Redes sociales** (`/panel/redes`, en Más, menú "Tu negocio" y "Estrategia de redes" en cada casa con `?casa=&ver=`): la
  estratega comercial (CCO) del corredor, cuatro pestañas: Mejorar un post (crítica y 2–3 versiones; WhatsApp y hashtags los
  pone el código), Pautas (calculadora `calcularPauta`: diario × días, alcance/impresiones/mensajes como rangos estimados;
  presupuesto sugerido `presupuestoSugerido` y pasos para Instagram «Promocionar» o Ads Manager, todo del código; la IA solo
  da objetivo, público, ubicaciones y creativo; no hay API de Meta ni se paga nada), Estrategia por casa (markdown con
  `estrategiaMarkdown`, métricas `KPIS` del código, PDF con `generarPdfPatty`) y Analizar fotos (Sonnet con visión sobre hasta 12
  fotos bajadas del bucket propio, 3,5 MB c/u y 16 MB en total; puntaje, portadas 4:5 y 9:16 por proporción real, mejorar con IA,
  espacios que faltan y orden del carrusel en `lib/redes/analisis-fotos.ts`). Lógica en `lib/redes/estratega.ts`, acciones en
  `app/panel/redes/acciones.ts` (casa con `corredor_id`, 6 pedidos por minuto con `hayTurnoPorMinuto`, Energía, costo, fallas con
  `falla-ia`, demo simulada sin gasto), instrucciones `prompts/redes-estratega.md` y `redes-fotos.md`. Toda cifra fuera de la
  ficha o del texto del corredor se descarta (`cifrasDeLaCasa`). Sin tabla: lo armado se guarda en el navegador por casa
  (`lib/redes/guardado-estratega.ts`, validado).
- Ficha de propiedad en PDF con `@react-pdf/renderer` (`lib/fichas/`; A4 tipo folleto: portada, datos, galería y contacto con QR;
  piezas en `piezas-pdf.tsx` y reglas en `diseno.ts` —`reticulaGaleria`, `anchosColumnas`, `cifrasClave`—; sin marca sale
  `marcaNeutra`; el PDF de Patty usa las mismas piezas, con portada completa si pasa de 2 páginas y tablas que repiten su cabecera;
  en react-pdf, nada de `lineHeight` en `Page` porque borra el pie fijo, y todo PDF empieza con `await prepararLetras()`, `lib/fichas/letras.ts`:
  sin eso, tras un PDF con «:» o «Á» los siguientes pierden puntos, cifras y letras; el ₡ solo está en `InterExt`, el respaldo de `LETRA`): la identidad de cada corredor es
  dato (`corredores.marca`, tipo `Marca`); la de Deluxe sigue su Manual de Identidad Visual (4 colores oficiales, Playfair Display
  e Inter, logo oficial en `marcas/deluxe/`). Ejemplo: `npx tsx scripts/ficha-ejemplo.mts <salida.pdf> <fotos...>`.
- Agenda propia en Supabase: horarios, bloqueos y citas en la base; el corredor ve sus citas en el teléfono
  con el enlace ICS `/api/calendario/<token>.ics` o conectando Google.
- Google del corredor (`lib/google/`, Ajustes → Conectar Google, OAuth con `GOOGLE_CLIENT_ID`/`SECRET`; el permiso
  va cifrado con `GOOGLE_TOKEN_KEY` en `google_conexiones`). Cada 15 min (`/api/cron/google`): las visitas van a su
  Google Calendar (con el cliente invitado si tiene correo; Google le manda la invitación), lo ocupado en Google
  bloquea la agenda, los correos de clientes se anotan en el CRM y la respuesta queda como **borrador en Gmail**
  (nunca se manda sola) y a la hora del plan le llega el resumen del día por correo. Del correo solo se guarda
  remitente, asunto y una frase (`correos_procesados`).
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
  Dueños directos (`estado-extension.tsx`); el código a mano queda de respaldo.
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
  **En el panel**, Dueños directos (`app/panel/duenos/`, forma en `vistas.tsx`, estilos `duenos.css`) abre con la tarjeta de la
  extensión (`estado-extension.tsx`; reglas puras en `lib/panel/extension-hero.ts`): palabra de estado, instalada / al día /
  conectada / semanal, última búsqueda con los dueños que trajo, la próxima, Energía de Patty y UNA acción (`accionHero`:
  Instalar, Actualizar a X, Conectar, Buscar dueños ahora o Abrir Encuentra24); con una búsqueda viva muestra anillo, paso,
  tiempo, Pausar/Seguir/Detener y los últimos pasos (`useBusquedaEnVivo`, `sumarPaso`). Debajo, el embudo con conversión
  (`lib/panel/duenos.ts`: `embudoDuenos`, `accionesDueno`) y tarjetas con una acción por etapa; en Encontrados,
  "Escribirle por WhatsApp" abre wa.me con un primer mensaje amable (`mensajeParaDueno`) que manda el corredor. Cada tarjeta
  trae las fotos del anuncio (directo de Encuentra24, `referrerpolicy=no-referrer`, con respaldo al dibujo; sin fotos: "Las fotos
  llegan en la próxima búsqueda"), **Por qué creemos que es el dueño** (medidor `medidorConfianza` y razones A favor / En contra con
  `ladoDeSenal`/`razonesDueno`) y la jerarquía: **Crear mensaje con Patty** (`crearMensajesDueno`, `prompts/mensaje-dueno.md`,
  `lib/panel/mensaje-dueno.ts`: 3 textos —WhatsApp, formulario de E24, seguimiento— con solo título, zona y precio; cifras ajenas se
  cambian por la versión del código; demo sin gasto, tope de energía, 6 por minuto; editables, Copiar / Abrir WhatsApp, nunca se
  envían solos), luego **Ver en Encuentra24** y, chicos, "Ya le escribí" / "No es para mí"; plegado, "Así se vería en tu Instagram"
  (HTML sobre la foto con la marca, ilustrativo, sin canvas). `leads_duenos.senales` (jsonb, sin migración) mezcla textos sueltos
  (viejos), `{"tipo":"pro"|"contra","texto"}` (Haiku ya devuelve `a_favor`) y hasta 4 `{"tipo":"foto","url"}` (solo https de
  `*.encuentra24.com`, `lib/encuentra24/senales.ts`); se lee siempre con `leerSenales`/`textosDeSenales`. Corredores
  conocidos tiene buscador (`filtrarConocidos`). El asistente de instalación ofrece "¿Ya la tenías? Actualizarla" y muestra
  "Tienes la X → Nueva: Y". La píldora, la ficha de pausa y la etiqueta del cursor de `control.js` van como vidrio.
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
o las visitas del cliente). En la frase de entrada de los horarios se cambia por la fija; en una respuesta, con respuesta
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
(`lib/asistente/plan.ts`; `yaTocaPlan`: sale en la primera corrida a la hora elegida o después y, si ya no queda ninguna ese día, en la última); trae visitas con hora de salida (`horasDeSalida`), las de ayer sin resultado, seguimientos y clientes que no contestan, lo que espera (respuestas, chats, dudas), ofertas en negociación y ganado del mes por moneda, prospectos y dueños nuevos, cada sección solo si tiene algo; fuera de la ventana de 24 horas solo puede salir la plantilla de aviso con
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
- **En el chat de Patty** (`app/panel/patty.tsx`): clip (fotos, PDF, Word `.docx`, Excel `.xlsx`, `.txt`/`.csv`, video),
  cámara, pegar o arrastrar, hasta 10 archivos y 2,8 MB entre todos (`lib/panel/adjuntos-limites.ts`); micrófono: se graba en el teléfono, `transcribirNota` lo pasa a
  texto y queda en la caja para revisarlo antes de enviar. Word/Excel/texto se convierten a texto en el servidor
  (`lib/medios/documentos.ts`, `mammoth` y `read-excel-file`) y van a Claude como datos en `<archivo>`, nunca como
  instrucciones. El **video** no se manda: el teléfono saca 6 fotogramas repartidos (máx. 5 minutos) que viajan como
  fotos en orden.
- **En el chat con un cliente** (`app/panel/conversaciones/[id]/`): clip para mandarle **fotos y PDF** (hasta 5, pegar también
  sirve; `escribir.tsx`, reglas puras `lib/panel/adjuntos-chat.ts`, acciones `adjuntos-acciones.ts`): permiso de subida por
  archivo a `<corredor>/chats/<conversación>/` (fotos a `fotos`, achicadas a 2400 px; PDF a `fichas`, 15 MB), el servidor solo
  acepta caminos de ese chat y los manda por WhatsApp por enlace (`enviarAdjuntosComoCorredor`, el texto va de pie del primero,
  ventana de 24 h, doble toque con `reclamarEnvio`, 6 por minuto, demo no manda). Word/Excel/video no (los buckets solo aceptan
  imágenes y PDF). Las burbujas muestran "Nota de voz", la foto enviada y la tarjeta del PDF (`chat.css`).
  **Nota de voz al cliente**: con la caja vacía el botón redondo es el micrófono (`nota-voz.tsx`): se graba (hasta 5 min), se
  escucha y se manda. El WebM/Opus de Chrome se pasa a Ogg/Opus en el navegador sin recodificar (`lib/medios/ogg-opus.ts`,
  `webmAOgg`) para que llegue como nota de voz; Safari manda MP4. Viaja por la acción `enviarNotaDeVoz` (4 MB, firma del
  archivo revisada con `esNotaDeVozValida`) y se sube directo a WhatsApp (`/media`, `EnviadorWhatsApp.audio`): no se guarda
  copia; en el chat queda "Nota de voz enviada (0:12)".
- **Gasto:** la transcripción suma en `uso_diario` / `uso_mensual` (`segundos_audio`, `costo_audio_usd`,
  `registrar_audio`) y cuenta para el tope de IA (`presupuesto_ia()`). El corredor inactivo (demo) no transcribe de verdad.

## Panel del corredor (`app/panel`)
Para el teléfono y para alguien que no usa tecnología: una barra de abajo con **cinco lugares**, la asistente al centro
(Inicio, Clientes, [Patty en círculo verde, `data-patty="nav-preguntar"`, abre el chat con `abrir-patty`], Agenda, Mis casas; ya no
hay botón flotante; la barra mide `--nav-alto` y el círculo sobresale `--nav-saliente`: el contenido deja `--nav-alto` + 16 px y
las barras fijas se apoyan en `calc(var(--nav-alto) + var(--nav-saliente))`; cada pantalla trae su CSS de teléfono —`agenda-movil.css`,
`cerebro.css`, `redes.css`, `ficha.css`, `propiedades/formulario-movil.css`—; en la agenda la semana muestra 3 días y abre en hoy y el
mes muestra puntos con la lista del día debajo (`agenda/movil.tsx`, `lib/panel/movil.ts`); en la ficha del cliente y los formularios de
casa lo secundario va plegado con su resumen y la guía de Patty abre lo plegado antes de señalarlo;
en computadora, menú a la izquierda claro al estilo WhatsApp Web (`app/panel/menu-lateral.tsx`; paleta fija `PALETA_MENU` en
`lib/panel/colores-menu.ts` = variables `--m-*` de globals.css, AA probado; de la marca solo va el logo en círculo), 264 px o
riel de 72 px, "Pregúntale a Patty" en píldora verde, grupos Tu día / Tu negocio / Tu asistente, burbujas verdes de pendientes
y la cuenta abajo con Ajustes y Salir; atajos `lib/panel/atajos.ts`: g + i/c/a/m, y `/` o Ctrl/⌘+K abre Patty),
letra y botones grandes, palabras de todos los días (nada de "borrador" ni "escalada"), tema claro como
WhatsApp (letra del sistema, verde de WhatsApp para enviar). Inicio (`/panel`): arriba lo
urgente (un botón "Revisar" con lo que espera al corredor), lo que hizo la asistente en 24 horas y "Qué hacer
hoy" (visitas con hora de salida, recordatorios y clientes que no contestan), abajo todos los chats.
**Patty · IA** (`corredores.nombre_asistente`, se cambia en Ajustes): botón flotante en cada página y pantalla propia
(`/panel/patty`, desde Más), con el mismo chat al estilo WhatsApp (`ChatPatty` en `app/panel/patty.tsx`): se
pueden adjuntar hasta 4 fotos (achicadas en el navegador) o PDF, que van a Claude como imagen o documento solo en
ese mensaje (no se guardan; en el navegador queda la miniatura); `lib/panel/patty.ts` arma el contexto
(plan de hoy, visitas de 7 días, clientes, dudas y casas, y arriba la sección **Negocio** que arma el código sin IA,
`lib/panel/negocio-patty.ts`: ganado del mes y del anterior por moneda —nunca se suman—, clientes por etapa, ofertas en
negociación, visitas, casas por estado, dueños nuevos de 7 días, mensajes del mes y Energía; lo que está en cero no se
escribe) y `cerebro.conversarConCorredor` (`prompts/patty.md`) contesta con `web_fetch` y **búsqueda en internet**
(`web_search_20260209`, hasta 3 por pregunta, ubicación solo por zona horaria —un país que la búsqueda no localiza da 400—; se prende con `PATTY_BUSCAR_WEB=1` y si la API la rechaza (400) la pregunta se repite sin buscar, `busqueda_web_rechazada`; cada búsqueda suma USD 0,01 en `consumo()`): al
corredor solo le llega el texto y el código agrega "Fuentes:" (hasta 3, de las citas o resultados, `lib/asistente/fuentes-web.ts`;
en el chat se abren aparte, `esEnlaceExterno`); lo de internet nunca se presenta como dato de sus casas. Contesta sin
escribir en la base ni mandar nada, salvo dos cosas que resuelve el código: "bloquear …" y **cargar una
casa** («agrega esta casa: …», `pideCargarCasa` en `lib/panel/casa-patty.ts`): el chat sigue la misma conversación de
Agregar casa (`conversarCasa`, mismo tope y demo), pregunta lo esencial que falte, muestra la tarjeta "Así quedó. ¿Está
bien?" con "Sí, guardarla" / "Cambiar algo" y **solo guarda al confirmar** (`guardarCasaConversada`); las fotos adjuntas
se guardan en memoria en el original y, al guardar, suben a 2400 px a la casa (`app/panel/patty-casa.ts`, `pedirSubidas`
+ `registrarFotos`). La conversación y la casa en curso viven en el navegador y respetan el tope diario. Cada respuesta
se guarda en el navegador antes de guiar (la guía puede cerrar el chat o salir de `/panel/patty`); desde esa pantalla la
guía la corre el botón flotante del layout (evento `guiar-patty`) y, si el chat quedó fuera de la vista, la respuesta
sale en un globo con "Ver en el chat".
Sus respuestas se muestran ordenadas (`app/panel/patty-contenido.tsx`, lector propio `lib/panel/markdown.ts`, sin HTML):
títulos, listas, tablas, citas y **diagramas** (bloques ```mermaid dibujados en el navegador con `mermaid`, modo estricto).
Cada respuesta larga tiene Copiar y "Hacer PDF"; si el corredor pide un documento, Patty termina con `<<pdf Título>>`
y aparece la tarjeta del PDF. El PDF lo arma el servidor sin IA (`pdfDePatty`, `lib/panel/pdf-patty.tsx`,
`@react-pdf/renderer`) con la marca del corredor y los diagramas que el navegador pasa a PNG; se ve en un visor y se
descarga, y no se guarda. También en **PNG**: "Hacer imagen" (o `<<png Título>>` cuando la pide) arma en el navegador una
lámina con la marca del corredor (`laminaPng`, `html-to-image`, `marcaParaLamina`), y cada diagrama se baja en PNG. Un pedido
de imagen con sus datos (resumen, tabla, diagrama, infografía, PNG) no va a la IA de imágenes (`pideImagen`).
**Herramientas** (menú `ph-menu` por grupos —Tus casas, Redes sociales, Tu negocio— abierto en la bienvenida y detrás del botón
"Herramientas" en la conversación): además de las de abajo, **Revisar mis casas** (`revisarCasas`/`problemasDeCasa`: sin fotos o
pocas, sin precio, zona o descripción, sin cuartos, fotos sin mejorar, fuera del sitio; `TarjetaRevisar` en `patty-paneles.tsx`),
**Mejorar fotos con IA** (foto por foto con `mejorarFotoRedes`: la original no se toca) y **Dueños directos** (`duenosPatty`: los
nuevos sin escribirles, enlaces solo de Encuentra24, y "Buscar dueños ahora" → `/panel/duenos?buscar=1`, que arranca la búsqueda de
la extensión una vez y quita el parámetro). Botones que hace el código: "Subir fotos al sitio" (escribe el pedido y
abre la galería) y las **herramientas de una casa** (`lib/panel/herramientas-patty.ts`, tarjeta `app/panel/patty-herramientas.tsx`,
acciones `patty-herramientas-acciones.ts`): Fotos de una casa (originales propias, compartir o descargar), Post e Historia (la
imagen de `redes/imagen` con descarga y "Cambiar foto o texto" en el estudio), Ficha PDF (`fichaDePropiedad`, 4 por minuto) y Video
(lleva al estudio `?ver=video`). También con palabras (`pideHerramienta`: «hazme un post de la casa de Escazú»; las preguntas de
cómo se hace van a Patty) y la casa sale de `casaNombrada` (código, título o zona; si hay duda, la elige el corredor). Sin IA.
**Casa nueva con fotos y texto (portal y sitio)**: fotos sin decir para qué → tarjeta «¿Qué hago con estas fotos?» (Casa nueva,
Subirlas a una casa del sitio, Analizarlas). Casa nueva (`CasaEnCurso.conTexto`, validado en `casaGuardada`): Patty pide el texto
(pegado o contado), pregunta «Mejorarlo y ordenarlo» o «Dejarlo tal cual» y `armarCasaDesdeTexto` (`app/panel/patty-casa-sitio-acciones.ts`,
`lib/propiedades/casa-texto.ts`, `cerebro.casaDesdeTexto`, `prompts/casa-texto.md`, texto como dato) arma ficha y textos es/en (tal
cual: la descripción es el texto pegado, lo garantiza el código). Pregunta una cosa a la vez (`siguientePregunta`): lo esencial
siempre, lo que conviene (cuartos, baños, metros; una vez, «después» lo salta) y las dudas de la IA (ambiguo o contradictorio, una
vez); con lo esencial ya se puede "Ver cómo quedó". Tarjeta: "Guardar y publicar en el sitio" / "Solo en el portal" / "Cambiar
algo". Publicar (`publicarCasaEnSitio`, `lib/sitio/casa.ts`): POST firmado a `recibir-casa` (misma firma y secreto que
`recibir-fotos`, `urlFuncionCasa`) con la ficha leída de la casa guardada, los textos y hasta 12 fotos propias; la casa del portal
toma el código DP-XXXXXX del sitio y sus fotos la `fuente` de allá con `al_sitio` (la importación no la duplica ni la pausa
mientras la exportación no la lista). Demo simulada; 3 publicaciones y 8 turnos por minuto; doble toque con `reclamarEnvio`.
Favicon: `app/icon.svg` y `app/apple-icon.tsx`.
**Patty flotante** (solo computadora ≥ 900 px, `data-patty="mascota"`; `patty-mascota-carga.tsx` ni la descarga en el teléfono): ilustración propia en SVG
(`patty-dibujo.tsx`: busto de caricatura con insignia verde y casita; sin fotos) animada con CSS (`patty-mascota.css`, respeta
`prefers-reduced-motion` y se pausa con la pestaña oculta). Estados puros en `lib/panel/mascota.ts` (`estadoMascota`: pensando, contenta,
avisando con el mismo `teNecesitan` del menú —globo "N clientes te esperan" a `/panel/revisar`, se cierra y vuelve si sube el número—,
durmiendo a los 5 min sin actividad o de 21:00 a 6:00 en la zona del corredor, quieta); los eventos `patty-pensando` y `patty-panel` salen de
`patty.tsx` (se aparta mientras el chat está abierto o en `/panel/patty`). Click/Enter abre el chat (`abrirPatty`); se arrastra y se pega al borde
más cercano sin tapar el menú; posición y "escondida" en `localStorage` validados (`patty-mascota`, `mascota-almacen.ts`); la "×" la esconde y se
vuelve a mostrar en el menú de la cuenta (`mascota-interruptor.tsx`: "Mostrar a … flotando").
Patty sabe en qué pantalla está el corredor (`contextoPantalla`: en la ficha de un cliente, una visita o una casa
lee sus datos y el chat), sugiere preguntas según la pantalla, trae una guía del panel en `prompts/patty.md` y
contesta "¿dónde está…?" con enlaces `[Pantalla](/panel/...)` que se vuelven botones (solo rutas del panel).
Además **lleva al corredor de la mano** (`app/panel/guia.tsx`): al final de la respuesta pide pasos
`<<ir /panel/…>>`, `<<señalar lugar | texto>>`, `<<tocar lugar>>`, `<<escribir lugar | texto>>` sobre elementos con
`data-patty="…"` (catálogo en `prompts/patty.md`); un cursor con su nombre se mueve, resalta y abre pantallas. Solo
hace clic en enlaces y pestañas y solo escribe en campos: nunca guarda, envía ni borra.
Las pantallas principales tienen botones "Pregúntale" (`app/panel/preguntar-patty.tsx`, evento `abrir-patty`).
Agenda en calendario: día, semana, mes o lista (`?vista=`); se toca una hora libre para agendar
(`/panel/agenda/nueva`), cada visita se abre para confirmarla, moverla o cancelarla con aviso al cliente
(`/panel/agenda/visita/<id>`, `lib/panel/visitas.ts`), con color por zona y el traslado entre visitas.
**Apartar tiempo** (antes "Bloquear"; la ruta `/panel/agenda/bloquear` y las tablas no cambian, y el comando entiende "apartar…" y "bloquear…"): el día en chips (Hoy, Mañana, la semana) u otro día, mañana, tarde, noche,
horas exactas o varios días (uno por día si son horas), y abajo lo ya bloqueado con "Quitar" (también en la agenda). También por texto, entendido por el código
(`lib/agenda/bloquear.ts`, `lib/agenda/apartar.ts`): "bloquear mañana en la tarde" por WhatsApp del corredor o en el
chat de Patty (sin llamar al modelo; es lo único que Patty escribe en la base). La asistente lo pregunta seguido:
**con sus palabras** ("Cuéntame cuándo no puedes"): el código primero (`codigoLoEntiende`) y, si no alcanza, Haiku
(`entenderApartado`, `prompts/apartar.md`) devuelve operaciones que `revisarOperaciones` (`lib/agenda/apartar-ia.ts`) valida y
formatea; la pantalla siempre muestra "Esto entendí" (con choques con visitas) y Deshacer, Patty enlaza la propuesta sin guardar y
WhatsApp guarda directo solo sin dudas ni choques; demo sin gasto y 6 pedidos por minuto;
tarjeta diaria "¿Tienes algún compromiso mañana?" en Inicio y Agenda (`app/panel/agenda/pregunta-bloqueo.tsx`, una
vez al día por navegador) y una línea al final del plan del día. Revisar (`/panel/revisar`, `lib/panel/pendientes.ts`) muestra uno a la
vez lo que dijo el cliente y la respuesta propuesta, editable, con Enviar, Prefiero escribirle yo y No enviar (o
"Escribirle por WhatsApp" y "Ya lo atendí" si pidió hablar con el corredor) y pasa al siguiente. Lo de
poco uso (Dueños, Anuncios, Probar la asistente, Ajustes, Salir) está detrás de "Más" (`/panel/mas`). Íconos dibujados en `app/panel/iconos.tsx`
(nada de emojis en la navegación); sobre Chats, el número de clientes que esperan. Entrada con correo y contraseña o por enlace
mágico de Supabase Auth (`/entrar`, sin crear usuarios desde ahí: el acceso lo da `/admin` → Accesos o `scripts/dar-acceso.mts`), con la
marca del corredor (`lib/panel/marca.ts`): la de `?c=<slug>` o la del único corredor si hay uno solo; el
logo se sirve en `/marca/<slug>/logo`. Después de pedir el enlace, pantalla "Revisa tu correo" y otro
enlace solo pasado un minuto. Con `DEMO_CORREO` aparece además "Ver la demo" (`lib/panel/demo.ts`): entra
sin correo a un corredor **inactivo** con datos ficticios (`lib/panel/demo-datos.ts`: `npm run demo` y el
cron nocturno `/api/cron/demo`, que la deja como nueva cada día), con
una banda que lo dice; la demo no abre si ese usuario fuera miembro de un corredor activo. Un corredor
inactivo nunca manda nada por WhatsApp (`dependenciasPara`, envíos simulados), no presta su marca a la
entrada y en él no se suben ni mejoran fotos. Sin `WHATSAPP_ACCESS_TOKEN` el panel funciona igual y lo
que tenga que salir por WhatsApp falla con su mensaje. `proxy.ts` renueva la sesión; con la sesión vencida manda a `/entrar?aviso=sesion&volver=<ruta del panel>` (a una acción del servidor le contesta 401 con `x-action-redirect`; `esRutaInterna` solo acepta `/panel/...`). **Un toque, un envío:** todo botón que escribe o envía es `BotonEnviar` (`useFormStatus`, se apaga mientras trabaja) y
el servidor es la garantía: lo que le escribe a un cliente o crea algo (Enviar del chat, Agendar, Mover la visita) lleva un
campo oculto `envio` (código nuevo en cada pantalla, `nuevoEnvio`) que la acción reclama con `reclamar_alerta`
(`lib/panel/una-vez.ts`, clave con una huella de lo pedido, nunca el texto; se suelta si falla); confirmar o cambiar una
visita no pasa a un estado igual (`cambiarEstadoCita` con `.neq`), y un segundo Enviar/No enviar en Revisar, un cierre
igual o mover a la misma hora responden como hechos, no como error. `?aviso=` se quita de la dirección al mostrarse
(`AvisoDeUnaVez`), así "Atrás" no repite avisos viejos. El cierre de la ficha usa `anotarCierre` (devuelve el motivo
sin redirigir: lo escrito se queda); entrar o salir de Cerró (`cambiosDeEtapa`) borra el cierre anterior ("Cierre
anulado" en la Historia) y el nuevo lleva la fecha de hoy; "Cambiar el cierre" no vuelve a fechar. La oferta usa el
criterio del cierre (`validarOfertaCon`). Fechas de lo guardado se muestran en la zona del corredor (`fechaCortaEn`).
Los formularios largos conservan lo escrito (`ConservarBorrador`, `sessionStorage`) y no envían sin conexión; el estado leído del navegador se valida (`lib/panel/almacen.ts`); la pantalla de error nunca muestra el mensaje técnico. Las páginas leen con la sesión del corredor (`lib/panel/sesion.ts`, RLS). Las acciones
(`app/panel/acciones.ts`) primero comprueban con esa sesión que el mensaje o la conversación son suyos y
luego actúan con el backend (`lib/panel/acciones.ts`): aprobar, corregir o descartar borradores (con su
acción de cita), tomar y devolver control, escribir como el corredor. Cada corrección se guarda en
`correcciones` y las 8 últimas entran como ejemplos de tono en `responder`.
El corredor carga sus datos desde el panel, sin SQL. Una casa nueva se agrega **conversando**
(`app/panel/propiedades/nueva`): cuenta la casa con sus palabras, Claude llena la ficha
(`cerebro.fichaConversada`, `prompts/propiedad.md`), el código (`lib/propiedades/conversar.ts`) pregunta
lo esencial que falte (venta o alquiler, tipo, zona, precio), muestra el resumen, guarda al confirmar y
pide las fotos; el formulario completo queda en `?formulario=1`. En la casa: ficha PDF, anuncio, fotos,
"Ya se vendió" o "Pausarla". Horario (`app/panel/agenda/horario`): Mañana (8–12) y Tarde (1–5) por día,
"¿Un día no puedes?" y, plegado, horas exactas y bloqueos por rango. Corredores conocidos en
`app/panel/duenos/corredores`. Se guardan con su sesión (RLS); los formularios se
leen y validan en `lib/panel/formularios.ts`. Las fotos suben directo del teléfono al bucket `fotos`
(`<corredor>/<propiedad>/originales/…`) con un permiso de subida por archivo (`createSignedUploadUrl`),
achicadas a 2400 px, para no pasar por el límite de tamaño de las funciones de Vercel.
CRM (`app/panel/clientes`, `lib/crm/perfil.ts`): cada cliente tiene etapa (nuevo, interesado, visita,
negociando, cerrado, perdido), lo que busca (`contactos.busca`), notas y seguimiento con fecha. La
asistente llena `busca` con lo que el cliente dice (sale de la misma clasificación de Haiku, sin otra
llamada) y la etapa solo avanza sola (nuevo → interesado → visita al agendar), nunca retrocede ni toca un
cliente cerrado o perdido. Arriba, cifras del embudo (activos, compras en juego, cerrados del mes, a quién llamar); en el teléfono, lista por
etapa; en computadora, tablero donde cada cliente se arrastra de etapa (`app/panel/clientes/tablero.tsx`; al soltar en Cerró pide precio, moneda y comisión con `cerrarDesdeTablero`). Se puede
agregar un cliente a mano y, al perderlo, anotar el motivo (`motivo_perdida`). Cada cliente tiene **Historia**
(`actividades`, `lib/crm/actividades.ts`): lo que anota el corredor (Lo llamé, Le escribí…), cambios de etapa,
ofertas, visitas, correos y los días de WhatsApp; anotar algo reinicia el "sin movimiento" (`ultima_actividad_at`).
"Lo que está en juego": casa que le interesa y oferta (con oferta pasa a Negociando); al cerrar, casa, precio y
comisión (`corredores.comision_pct`, 5% por defecto, en ventas; en alquileres se estima un mes de renta). La oferta y el
cierre llevan su moneda (`oferta_moneda`, `cierre_moneda`: dólares o colones) y **dólares y colones nunca se suman**
(`lib/crm/dinero.ts`; `leerCifra` lee los montos y lo que no se entiende no guarda nada; `validarCierre` y `lib/crm/cierre.ts`: la comisión acepta % («5», «4,5 %», hasta 20 sin símbolo ni miles) o monto, y un monto menor al 0,5 % del precio se rechaza; un precio final menor al 20 % del de lista o de $1.000 / ₡500.000 en venta no se guarda y se explica lo entendido; «1,180» es ambiguo y se pide sin coma; "ganado" por mes en la zona del corredor, `lib/crm/ganado.ts`). Las cifras usan ese dinero real (en negociación, ganado del mes). **Montos contables** (`lib/crm/contable.ts`, `app/panel/tabla-contable.tsx`): `montoContable` con signo (+ / −) y 2 decimales; "Cerró" es una liquidación (`liquidacionCierre`: precio de lista, descuento, precio final, comisión, IVA 13 % estimado y total a facturar; moneda distinta se omite, nunca se mezcla) con "Cambiar el cierre" (`guardarCierre` sobre un cliente ya cerrado corrige y anota "Cierre corregido" en la Historia); en Cómo va el negocio, tabla "en cifras exactas" por moneda. Clientes se ve por Todos, Compras o Alquileres (`?tipo=`; los alquileres avisan antes). Dos clientes que son la
misma persona se unen desde la ficha (`unir_contactos`, una sola transacción en la base; se avisa si coinciden
nombre o correo) y las zonas se eligen de una lista (`ZONAS_CONOCIDAS`, `normalizarZona`). Zonas
(`lib/agenda/zonas.ts`): cada una con cantón, distrito y nivel; traslado de ciudad hasta 20 km y de carretera después; una
casa lejana se ofrece en la última hora de cada franja. `resolverZona` (`lib/sitio/ubicacion.ts`, la usa la importación
del sitio): el barrio dentro de su distrito gana; contradicción, nombre ambiguo o zona genérica → **ubicación por
confirmar**, que vive en `conocimiento` (tema `Ubicación <código>: …`: pendiente, activa —la `respuesta` manda sobre el
sitio— o archivada) y se contesta en Mis casas y en la ficha (`confirmarUbicacion`). En Mis casas las pausadas van
siempre al final, en "Pausadas (N)" (`lib/panel/orden-casas.ts`). La ficha del cliente (`app/panel/clientes/[id]/vista.tsx`)
abre con **Qué sigue**, una recomendación armada por código (`que-sigue.ts`). "Cómo va el negocio"
(`app/panel/negocio`, desde Más y Clientes): lo ganado mes a mes, hasta dónde llegan los clientes, de dónde vienen,
por qué se pierden y las casas conseguidas con dueños.
Al marcar una visita como hecha queda un recordatorio para mañana; Inicio pide cómo salieron las visitas
pasadas y avisa de casas nuevas que le sirven a algún cliente, y la ficha de cada casa lista a esos clientes. **Match proactivo** (`lib/crm/propuestas.ts` puro, `lib/panel/propuestas.ts`, `app/panel/propuestas*.ts(x)`): la tarjeta "Casas para tus clientes" (3 en Inicio, hasta 20 en `/panel/revisar`) cruza casas activas de los últimos 14 días con clientes no cerrados ni perdidos con `busca` donde `encaja`; el mensaje (`mensajePropuesta`) sale solo de la ficha (primer nombre, título, zona, operación, precio con su moneda, cuartos, baños, código), sin IA, y es editable. **Enviar** (solo con la ventana de 24 h abierta, comprobada en el servidor) manda el texto y hasta 4 fotos originales **sin tomar el chat** (`tomarControl: false` en `escribirComoCorredor`/`enviarAdjuntosComoCorredor`: Patty sigue contestando), 6 por minuto, `reclamarEnvio`, demo simulada; **Abrir WhatsApp** (wa.me en E.164 con el texto) anota al tocarlo; **No es para este cliente** descarta. Cada propuesta deja "Le propuse <título> (<código>)" en la Historia. La memoria vive en `alertas` sin migración (`propuesta:<corredor>:<contacto>:<casa>` y `propuesta_no:…`, escritas sin vencimiento; se leen 30 días; `/admin` las oculta); si no se pueden leer, no se propone nada. Nada sale solo. La ficha muestra las
casas que le encajan; el inicio, "Para hoy" (seguimientos que vencen y clientes que no contestan hace 3
días). El corredor edita esos campos con su sesión (permiso por columna; el teléfono no).
**Teléfono, pulido final** (<900 px): Inicio "Hoy" (`app/panel/(inicio)/`) va en este orden: clientes que esperan, visitas de hoy, llamadas, 1 casa para clientes y 3 chats, con lo secundario plegado.
`app/panel/teclado-movil.tsx` esconde la barra de abajo mientras se escribe y la banda de la demo se achica; la ficha del cliente tiene una sola barra; Agendar nueva trae chips de duración y
"Agendar" fijo; en redes, "Pídeselo a …" va plegado; Ajustes se pliega y solo guarda cuando hay cambios; Patty abre con saludo, 4 atajos y "Más herramientas"; Dueños abre con los dueños y la
extensión en una línea. Texto mínimo de 14 px (13,5 en la barra), objetivos táctiles de 44 px y colores AA. Las fotos chicas (Mis casas, propuestas, casas del cliente, tarjetas de Patty) usan
`miniatura()` (`lib/fotos/miniatura.ts`: Storage público de Supabase → `render/image` con ancho y calidad 70; cualquier otra dirección queda igual) con `<Miniatura>` (`app/panel/miniatura.tsx`,
vuelve a la original si falla); nunca donde se descarga, comparte o manda la original. El chat flotante de Patty se carga al primer `abrir-patty`/`guiar-patty` (`patty-carga.tsx`, que repite ese
pedido ya cargado); `abrirPatty` vive en `abrir-patty.ts` y `@supabase/supabase-js` se importa solo al subir fotos al sitio.

Cerebro de IA (`app/panel/cerebro`, nombre en `NOMBRE_CEREBRO`; tablero de la asistente con "N de 7 listos" → `/panel/empezar`
y tres secciones `?ver=necesita|sabe|contesta`, más `mapa`; los viejos `dudas|errores|fuentes` llevan a su lugar con `vistaCerebro`.
Lo que necesita de ti: preguntas, "¿Dónde queda esta casa?" y lo que falta. Lo que sabe: "Enséñale algo" y grupos plegables por
fuente. Cómo contesta: tono, temas que le pasa, si contesta sola, correcciones —las 8 en uso marcadas— y "Probarla"; reglas puras
en `resumen.ts`, `listaPreparacion`): lo que el corredor le enseña (`conocimiento`,
tema y respuesta) entra en `responder` como datos suyos; lo que la asistente no supo (`avisar_corredor`)
queda como duda pendiente (`registrarDuda`, sin repetirse) y al responderla pasa a lo que sabe. Tiene un
mapa interactivo (grafo en SVG con simulación de fuerzas propia, `app/panel/cerebro/mapa.tsx`): la asistente
al centro y cada fuente con sus elementos; se arrastra, se acerca, se filtra por fuente y cada fuente se abre. Muestra
también las correcciones del corredor (antes y después) y de dónde aprende (casas, lo enseñado,
correcciones, horario, tono y temas que van al corredor).
**Guías paso a paso** (`app/panel/pasos/`, reglas en `lib/panel/pasos.ts`, clases `pap-*`): un paso por pantalla, recuerdan el paso
en el navegador, avanzan solas cuando los datos lo dicen y respetan el "Atrás". Puesta en marcha (`/panel/empezar`,
`lib/panel/puesta.ts`: 6 pasos con las reglas de `listaPreparacion`; tarjeta en Inicio y entrada en Más mientras falten los 5
obligatorios, Google es opcional); `/panel/empezar/sola` (aprobadas, corregidas y descartadas de 30 días y el interruptor;
`guardarAjustes` acepta `solo` y `volver` de una lista fija); `/panel/agenda/calendario` (ICS por aparato);
`/panel/anuncios/<id>/publicar` (copiar, publicar, leer con la extensión; pasa a Listo sola cuando deja de ser borrador) y
`/panel/propiedades/<id>/redes/subir`. En el chat con un cliente la barra de abajo se oculta y la asistente queda en la cabecera.
"Probar la asistente" (`app/panel/probar`, desde Chats): el corredor le escribe como si fuera un cliente y
`lib/simulador/simulador.ts` corre `procesarMensaje` real con un repositorio que solo lee propiedades,
agenda y correcciones; la conversación, las citas de prueba, los avisos, las calificaciones y la nota viven en el estado del
navegador (`lib/simulador/estado.ts`) y se guardan en `localStorage` por corredor durante 24 h (`lib/simulador/guardado.ts`). Nada se escribe en mensajes, citas ni conversaciones, nada sale por
WhatsApp y no suma al tope; solo se registra el costo de Claude.
Cada respuesta de la prueba se **califica** (pulgares): "No me gustó" → `calificarRespuesta` (`app/panel/probar/calificar.ts`,
reglas en `lib/simulador/calificar.ts`, `queGuardar`): la versión del corredor va a `correcciones` (con un `mensaje_id` propio de
esa respuesta de prueba), un dato a `conocimiento` (`ensenarAlCerebro`) o, sin texto, queda como duda (`registrarDuda`);
"debió pasármelo" solo lleva a Ajustes. El resumen (bien / por mejorar, nota de 1 a 5) vive en el navegador.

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

**Vencimiento** (`lib/anuncios/vigencia.ts`, puro): un anuncio dura 30 días (`DURACION_ANUNCIO_DIAS`) y se avisa 3 días antes. Al pasar a `activo` (Leer este anuncio) se pone `vence_en` = publicado + 30; si estaba `vencido` y se vuelve a leer, queda activo desde hoy + 30 con el aviso reiniciado. El cron cada hora (`avisarVencimientos`) rellena `vence_en` a los activos que no lo tienen, avisa una vez a 3 días (título y fecha armados por el código, «renuévalo y toca Ya lo renové») y pasa a `vencido` los que ya pasaron (solo activos). En Anuncios y en la guía de publicar se ve "Vence el… / Vence en N días / Venció el…" (ámbar con ≤ 3 días) con «Ya lo renové» y «Cambiar la fecha» (`app/panel/anuncios/acciones.ts`: sesión, anuncio activo o vencido del corredor, fecha de 1 año atrás a 120 días adelante).

Lectura del sitio: las páginas son una app Next.js y cada anuncio viene como JSON en el payload de
React Server Components; `lib/encuentra24/parsear.ts` lee ese JSON (no clases CSS). El campo
`advertiserType` dice "Agente" o "Propietario". Paginación: `?page=N`. El sitio está detrás de
Cloudflare: hace falta un navegador real (`worker/navegador.ts`), volumen bajo y pausas.
`lib/encuentra24/busqueda.ts` recorre las zonas (`corredores.zonas_e24`, slugs de la URL) por turnos,
descarta agentes, ya vistos, fuera de rango y corredores bloqueados, y Haiku confirma dueño o corredor.
Si Encuentra24 bloquea o no trae anuncios, la búsqueda avisa a soporte (extensión) o falla el workflow. Los dueños quedan en
`leads_duenos` y el corredor los ve en el panel (Más → Dueños directos) como embudo de captación: Encontrados, Les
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
  `tests/acciones/` sin Next ni Supabase (`entorno.ts`: Supabase en memoria que aplica los filtros y anota cada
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
vista previa de Vercel probada con un número real, y luego unir a la rama principal.
Toda migración nueva va en un archivo nuevo de `supabase/migrations/`; nunca se edita una ya aplicada.
