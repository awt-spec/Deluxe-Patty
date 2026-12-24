import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apartar } from "../agenda/apartar";
import { imagenParaPatty, pideImagen } from "./imagenes-patty";
import { pideApartarLibre } from "../agenda/apartar-ia";
import { leerPedido, pideBloqueo, type PedidoBloqueo } from "../agenda/bloquear";
import { apartarConPatty } from "../agenda/patty-apartar";
import { contestarConPatty } from "../agenda/quitar";
import { etiquetaHorario, lineaAhora } from "../agenda/formato";
import { fechaIso, fechaLocal } from "../agenda/tiempo";
import { fichaPropiedades, RechazoModelo, type Adjunto } from "../asistente/cerebro";
import { respuestaPattyDemo } from "../asistente/cerebro-demo";
import { dentroDelTope, motivoSinPresupuesto } from "../asistente/limites";
import { mensajeFallaIA, registrarFallaIA } from "../asistente/falla-ia";
import { armarPlan, datosDelPlan } from "../asistente/plan";
import type { Dependencias } from "../asistente/procesar";
import { monedaDe, montoExacto } from "../crm/dinero";
import { NOMBRE_ETAPA, resumenBusca, telefonoBonito, type Busca, type Etapa } from "../crm/perfil";
import type { Corredor, PresupuestoIA } from "../datos/tipos";
import { todas } from "../datos/todas";
import { plural } from "../formato";
import { energiaDePresupuesto } from "../ia/energia";
import { inicioDeMes, resumirNegocio, seccionNegocio, type EntradaNegocio, type FilaClienteNegocio } from "./negocio-patty";
import { errorSeguro } from "../monitoreo/errores";
import { PREFIJO_UBICACION } from "../sitio/ubicacion";
import { atencionDe } from "./atencion";
import { carteraDe } from "./cartera";
import { textoPaso } from "./paso";
import { datosDePantalla } from "./patty-datos-pantalla";
import { quienesEsperan } from "./patty-hoy";
import { pantallaDe } from "./patty-pantalla";

// Chat del corredor con su asistente (Patty) desde cualquier página del panel. Patty contesta con un
// resumen del negocio que arma el código (plan de hoy, clientes, visitas y casas): no escribe en la base,
// no manda mensajes ni agenda. La conversación vive en el navegador; aquí solo se cuenta el costo.

export interface TurnoPatty {
  autor: "corredor" | "asistente";
  texto: string;
}

const uno = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);
const quienEs = (p: { nombre: string | null; telefono: string } | null) => (p ? (p.nombre ?? telefonoBonito(p.telefono)) : "un cliente");

/** Lo que trajo una consulta. Si falló, se corta: con la lista vacía Patty contestaría «no has ganado nada» o «no tienes clientes». */
function leido<T>({ data, error }: { data: T; error: { code: string } | null }): T {
  if (error) throw Object.assign(new Error("lectura"), { code: error.code });
  return data;
}

/** El plan del día no trae a los que escribieron y nadie les ha contestado; los avisos sí. Si no se pueden leer, contesta sin eso. */
async function losQueEsperan(db: SupabaseClient, corredor: Corredor, ahora: Date): Promise<string | null> {
  try {
    return quienesEsperan(await atencionDe(db, corredor, ahora));
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_patty_esperan", corredorId: corredor.id, error: errorSeguro(e) }));
    return null;
  }
}

/** Lo que Patty sabe del negocio en este momento, en texto. */
export async function contextoPatty(
  deps: Dependencias,
  db: SupabaseClient,
  corredor: Corredor,
  ahora = new Date(),
  /** El presupuesto de IA ya leído (para la Energía de la sección Negocio). */
  presupuesto?: PresupuestoIA,
): Promise<string> {
  const zona = corredor.zona_horaria;
  const hoy = fechaIso(fechaLocal(ahora, zona));
  const en7 = new Date(ahora.getTime() + 7 * 24 * 60 * 60_000);
  const hace7 = new Date(ahora.getTime() - 7 * 24 * 60 * 60_000);
  const [plan, propiedades, clientes, citas, dudas, negocio, esperan] = await Promise.all([
    datosDelPlan(deps, corredor, ahora),
    deps.repo.propiedadesActivas(corredor.id),
    db
      .from("contactos")
      .select("id, nombre, telefono, etapa, etapa_at, busca, seguimiento_fecha, seguimiento_nota, motivo_perdida, updated_at, oferta_monto, oferta_moneda, cierre_precio, cierre_comision, cierre_moneda, cierre_at, ultima_actividad_at")
      .eq("corredor_id", corredor.id)
      .eq("es_corredor", false)
      .order("updated_at", { ascending: false })
      .limit(80)
      .then(leido),
    db
      .from("citas")
      .select("inicio, estado, contactos(nombre, telefono), propiedades(titulo, zona)")
      .eq("corredor_id", corredor.id)
      .in("estado", ["agendada", "confirmada"])
      .gte("inicio", ahora.toISOString())
      .lt("inicio", en7.toISOString())
      .order("inicio")
      .limit(40)
      .then(leido),
    db.from("conocimiento").select("tema").eq("corredor_id", corredor.id).eq("estado", "pendiente").limit(20).then(leido),
    entradaNegocio(db, corredor, ahora, hace7),
    losQueEsperan(db, corredor, ahora),
  ]);
  // Lo último que pasó con cada cliente (para no sugerir llamar a quien ya llamó hoy).
  const actividades = await db
    .from("actividades")
    .select("contacto_id, tipo, texto, created_at")
    .eq("corredor_id", corredor.id)
    .order("created_at", { ascending: false })
    .limit(200)
    .then(leido);
  const ultimas = new Map<string, string[]>();
  for (const a of (actividades ?? []) as { contacto_id: string; tipo: string; texto: string; created_at: string }[]) {
    const l = ultimas.get(a.contacto_id) ?? [];
    if (l.length < 2) l.push(`${a.texto} (${etiquetaHorario(new Date(a.created_at), zona).split(",")[0]})`);
    ultimas.set(a.contacto_id, l);
  }

  const lineasClientes = ((clientes ?? []) as {
    id: string;
    oferta_monto: number | null;
    oferta_moneda: string | null;
    cierre_moneda: string | null;
    cierre_precio: number | null;
    cierre_comision: number | null;
    nombre: string | null;
    telefono: string;
    etapa: Etapa;
    etapa_at: string;
    busca: Busca;
    seguimiento_fecha: string | null;
    seguimiento_nota: string | null;
    motivo_perdida: string | null;
  }[]).map((c) => {
    const dias = Math.floor((ahora.getTime() - Date.parse(c.etapa_at)) / 86_400_000);
    return [
      `- ${quienEs(c)}: ${NOMBRE_ETAPA[c.etapa]} (${dias < 1 ? "desde hoy" : `hace ${plural(dias, "día", "días")}`})`,
      resumenBusca(c.busca ?? {}) ? `busca ${resumenBusca(c.busca)}` : null,
      c.seguimiento_fecha ? `recordatorio ${c.seguimiento_fecha <= hoy ? "para hoy o vencido" : c.seguimiento_fecha}: ${c.seguimiento_nota ?? "escribirle"}` : null,
      c.motivo_perdida ? `se perdió: ${c.motivo_perdida}` : null,
      c.oferta_monto ? `ofreció ${montoExacto(Number(c.oferta_monto), monedaDe(c.oferta_moneda))}` : null,
      c.cierre_precio
        ? `cerró en ${montoExacto(Number(c.cierre_precio), monedaDe(c.cierre_moneda))} (${c.cierre_comision === null ? "sin comisión anotada" : `comisión ${montoExacto(Number(c.cierre_comision), monedaDe(c.cierre_moneda))}`})`
        : null,
      ultimas.get(c.id)?.length ? `lo último: ${ultimas.get(c.id)!.join("; ")}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  });

  const lineasCitas = ((citas ?? []) as unknown as {
    inicio: string;
    estado: string;
    contactos: { nombre: string | null; telefono: string } | null;
    propiedades: { titulo: string; zona: string | null } | null;
  }[]).map((c) => {
    const cl = uno(c.contactos);
    const casa = uno(c.propiedades);
    return `- ${etiquetaHorario(new Date(c.inicio), zona)}: ${quienEs(cl)}${casa ? `, ${casa.titulo}${casa.zona ? ` (${casa.zona})` : ""}` : ""}${c.estado === "confirmada" ? ", confirmada" : ", por confirmar"}`;
  });

  // Cifras del negocio armadas por el código: lo ganado, el embudo, las ofertas, las visitas y las casas.
  const seccion = seccionNegocio(
    resumirNegocio(
      { ...negocio, visitasProximas: lineasCitas.length, energia: presupuesto ? energiaDePresupuesto(presupuesto) : null },
      ahora,
      zona,
    ),
  );

  const temasDudas = ((dudas ?? []) as { tema: string }[]).map((d) => d.tema);
  const porUbicar = temasDudas.filter((t) => t.startsWith(PREFIJO_UBICACION)).slice(0, 10);
  return [
    lineaAhora(ahora, zona),
    corredor.zona_base ? `${corredor.nombre_contacto} sale cada día desde ${corredor.zona_base}.` : null,
    seccion,
    `Plan de hoy:\n${armarPlan(corredor, plan, ahora)}`,
    esperan,
    `Visitas de los próximos 7 días:\n${lineasCitas.join("\n") || "- ninguna"}`,
    `Clientes (los más recientes primero):\n${lineasClientes.join("\n") || "- todavía no hay"}`,
    `Preguntas de clientes que la asistente no supo contestar: ${temasDudas.filter((t) => !t.startsWith(PREFIJO_UBICACION)).slice(0, 10).join("; ") || "ninguna"}`,
    // Casas del sitio cuya zona no quedó clara: Patty puede preguntarle dónde quedan (se contesta en Mis casas).
    porUbicar.length
      ? `Casas con la ubicación por confirmar (pregúntale dónde quedan; lo contesta en [Mis casas](/panel/propiedades) con "¿Dónde queda esta casa?"):\n${porUbicar.map((t) => `- ${t}`).join("\n")}`
      : null,
    `Comisión de ${corredor.nombre_contacto}: en venta, ${corredor.comision_pct ?? 5}% del precio; en alquiler, un mes de renta. Dólares y colones no se suman entre sí.`,
    `Casas activas:\n${fichaPropiedades(propiedades)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Las filas que necesita la sección Negocio, todas filtradas por el corredor. */
async function entradaNegocio(
  db: SupabaseClient,
  corredor: Corredor,
  ahora: Date,
  hace7: Date,
): Promise<Omit<EntradaNegocio, "visitasProximas" | "energia">> {
  const [clientes, casas, hechas, duenos, uso] = await Promise.all([
    todas<FilaClienteNegocio>("lectura de clientes", (a, b) =>
      db
        .from("contactos")
        .select("etapa, etapa_at, busca, propiedad_interes_id, oferta_monto, oferta_moneda, cierre_at, cierre_comision, cierre_moneda")
        .eq("corredor_id", corredor.id)
        .eq("es_corredor", false)
        .order("id")
        .range(a, b),
    ),
    todas<EntradaNegocio["casas"][number]>("lectura de casas", (a, b) => db.from("propiedades").select("id, estado, operacion").eq("corredor_id", corredor.id).order("id").range(a, b)),
    db
      .from("citas")
      .select("id")
      .eq("corredor_id", corredor.id)
      .eq("estado", "realizada")
      .gte("inicio", hace7.toISOString())
      .lt("inicio", ahora.toISOString())
      .limit(200)
      .then(leido),
    db.from("leads_duenos").select("id").eq("corredor_id", corredor.id).eq("es_dueno", true).gte("created_at", hace7.toISOString()).limit(500).then(leido),
    db.from("uso_mensual").select("mensajes_entrantes").eq("corredor_id", corredor.id).eq("mes", inicioDeMes(ahora, corredor.zona_horaria)).maybeSingle().then(leido),
  ]);
  const mensajes = Number((uso as { mensajes_entrantes?: number } | null)?.mensajes_entrantes);
  return {
    clientes,
    casas,
    visitasHechas: (hechas ?? []).length,
    duenosNuevos: (duenos ?? []).length,
    mensajesMes: Number.isFinite(mensajes) ? mensajes : null,
  };
}

/** Mensajes del chat que se le dan. Dentro del chat se le pide resumirlo o contestarlo: hacen falta más que en la ficha. */
const MENSAJES = { chat: 40, ficha: 10 };

/** Lo próximo que toca con él, con las palabras de Inicio y de la lista de Clientes. Si no se puede leer, contesta sin eso. */
async function loQueSigue(db: SupabaseClient, corredor: Corredor, clienteId: string, ahora: Date): Promise<string | null> {
  try {
    const { clientes } = await carteraDe(db, corredor, ahora);
    const paso = textoPaso(clientes.find((c) => c.id === clienteId)?.paso ?? null, ahora, corredor.zona_horaria);
    return paso && `Lo que sigue con este cliente: ${paso.texto}${paso.detalle ? ` (${paso.detalle})` : ""}.`;
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_patty_paso", corredorId: corredor.id, error: errorSeguro(e) }));
    return null;
  }
}

/** Lo que se sabe de un cliente. `chat`: la conversación que está abierta; sin ella se lee la última que tuvo. */
async function contextoCliente(db: SupabaseClient, corredor: Corredor, id: string, chat: string | null, ahora: Date): Promise<(string | null)[]> {
  const zona = corredor.zona_horaria;
  const [c, citas, ultima, sigue] = await Promise.all([
    db.from("contactos").select("nombre, telefono, email, origen, etapa, busca, notas, seguimiento_fecha, seguimiento_nota, motivo_perdida, created_at").eq("corredor_id", corredor.id).eq("id", id).maybeSingle().then(leido),
    db.from("citas").select("inicio, estado, propiedades(titulo)").eq("corredor_id", corredor.id).eq("contacto_id", id).order("inicio", { ascending: false }).limit(5).then(leido),
    chat ? null : db.from("conversaciones").select("id").eq("corredor_id", corredor.id).eq("contacto_id", id).order("updated_at", { ascending: false }).limit(1).maybeSingle().then(leido),
    loQueSigue(db, corredor, id, ahora),
  ]);
  if (!c) return [];
  const lineas = [
    `Cliente: ${c.nombre ?? telefonoBonito(c.telefono)}. Etapa: ${NOMBRE_ETAPA[c.etapa as Etapa]}. Llegó por ${c.origen}.`,
    sigue,
    `Busca: ${resumenBusca((c.busca ?? {}) as Busca) || "todavía no lo dijo"}.`,
    c.seguimiento_fecha ? `Recordatorio ${c.seguimiento_fecha}: ${c.seguimiento_nota ?? "escribirle"}.` : "Sin recordatorio.",
    c.notas ? `Notas del corredor: ${String(c.notas).slice(0, 800)}` : "Sin notas.",
    c.motivo_perdida ? `Se perdió: ${c.motivo_perdida}.` : null,
    `Visitas: ${(citas ?? [])
      .map((v) => {
        const casa = uno(v.propiedades as unknown as { titulo: string } | null);
        return `${etiquetaHorario(new Date(v.inicio as string), zona)} (${v.estado}${casa ? `, ${casa.titulo}` : ""})`;
      })
      .join("; ") || "ninguna"}.`,
  ];
  const conversacion = chat ?? (ultima?.id as string | undefined);
  if (!conversacion) return lineas;
  const msjs = await db
    .from("mensajes")
    .select("autor, contenido, estado_borrador")
    .eq("corredor_id", corredor.id)
    .eq("conversacion_id", conversacion)
    // neq() dejaría afuera los mensajes sin estado (todos los del cliente).
    .or("estado_borrador.is.null,estado_borrador.neq.descartado")
    .order("created_at", { ascending: false })
    .limit(chat ? MENSAJES.chat : MENSAJES.ficha)
    .then(leido);
  const quien = (m: { autor: string; estado_borrador: string | null }) =>
    m.autor === "cliente" ? "Cliente" : m.autor === "corredor" ? corredor.nombre_contacto : m.estado_borrador === "pendiente" ? "Asistente (propuesta sin enviar)" : "Asistente";
  const dichos = ((msjs ?? []) as { autor: string; contenido: string | null; estado_borrador: string | null }[]).reverse().map((m) => `${quien(m)}: ${(m.contenido ?? "(archivo)").slice(0, 300)}`);
  return dichos.length ? [...lineas, `Últimos mensajes del chat de WhatsApp:\n${dichos.join("\n")}`] : lineas;
}

/** Qué pantalla está viendo el corredor y lo que tiene a la vista en ella: un cliente, su chat, una visita, una casa o la lista. */
export async function contextoPantalla(db: SupabaseClient, corredor: Corredor, ruta: string, ahora = new Date()): Promise<string> {
  const camino = ruta.split(/[?#]/)[0]!;
  const id = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/.exec(camino)?.[1];
  const zona = corredor.zona_horaria;
  // Con la dirección puede llevarlo a lo que está adentro («/panel/anuncios/<id>/publicar»). Llega del navegador: va solo si es una del panel.
  const direccion = /^\/panel[\w\-/]*$/.test(camino) ? ` (${camino})` : "";
  const lineas: (string | null)[] = [`Pantalla: ${pantallaDe(camino).nombre}${direccion}.`];
  if (id && camino.startsWith("/panel/clientes/")) {
    lineas.push(...(await contextoCliente(db, corredor, id, null, ahora)));
  } else if (id && camino.startsWith("/panel/conversaciones/")) {
    const abierta = await db.from("conversaciones").select("contacto_id").eq("corredor_id", corredor.id).eq("id", id).maybeSingle().then(leido);
    if (abierta?.contacto_id) lineas.push(...(await contextoCliente(db, corredor, abierta.contacto_id as string, id, ahora)));
  } else if (id && camino.startsWith("/panel/agenda/visita/")) {
    const v = await db.from("citas").select("inicio, estado, contactos(nombre, telefono, busca), propiedades(titulo, zona)").eq("corredor_id", corredor.id).eq("id", id).maybeSingle().then(leido);
    if (v) {
      const cl = uno(v.contactos as never) as { nombre: string | null; telefono: string; busca: Busca } | null;
      const casa = uno(v.propiedades as never) as { titulo: string; zona: string | null } | null;
      lineas.push(`Visita: ${etiquetaHorario(new Date(v.inicio as string), zona)}, ${v.estado}, con ${quienEs(cl)}${casa ? `, para ver ${casa.titulo}${casa.zona ? ` en ${casa.zona}` : ""}` : ""}. El cliente busca: ${resumenBusca(cl?.busca ?? {}) || "no lo dijo"}.`);
    }
    lineas.push(await datosDePantalla(db, corredor, ruta, ahora));
  } else {
    if (id && camino.startsWith("/panel/propiedades/")) {
      const p = await db
        .from("propiedades")
        .select("codigo, titulo, estado, operacion, tipo, precio, moneda, zona, habitaciones, banos, descripcion")
        .eq("corredor_id", corredor.id)
        .eq("id", id)
        .maybeSingle()
        .then(leido);
      if (p) lineas.push(`Casa: ${JSON.stringify(p).slice(0, 1500)}`);
    }
    lineas.push(await datosDePantalla(db, corredor, ruta, ahora));
  }
  return lineas.filter(Boolean).join("\n");
}

/** Los ratos apartados que son justo los de este pedido; null si no se pudieron leer (lo apartado vale igual, sin «Deshacer»). */
async function apartadosDe(deps: Dependencias, corredorId: string, p: PedidoBloqueo): Promise<string[] | null> {
  try {
    const ratos = await deps.repo.bloqueosEntre?.(corredorId, p.inicio, p.fin);
    return ratos ? ratos.filter((b) => b.inicio.getTime() === p.inicio.getTime() && b.fin.getTime() === p.fin.getTime()).map((b) => b.id) : null;
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_patty_deshacer", corredorId, error: errorSeguro(e) }));
    return null;
  }
}

/** `deshacer`: los ratos que apartó este mensaje (`bloqueos_agenda.id`), para quitarlos con un toque. */
export type RespuestaPatty = { ok: true; texto: string; cambio?: boolean; deshacer?: string[] } | { ok: false; motivo: string };

/**
 * De dónde habla el corredor. El panel usa los valores por defecto. El panel lateral de la extensión de Chrome pasa
 * `pantalla: false` (no hay pantalla del panel ni guía en pantalla), `imagenes: false` (solo texto) y, en la demo,
 * `simular: true`: contesta el código con los mismos datos, sin llamar a ninguna IA ni sumar gasto.
 */
export interface OpcionesPatty {
  pantalla?: boolean;
  imagenes?: boolean;
  simular?: boolean;
}

/** Lo que va en <pantalla_actual> cuando el corredor escribe desde el panel lateral de la extensión. */
export const PANTALLA_EXTENSION =
  "Pantalla: panel lateral de la extensión de Chrome (solo texto). Aquí no hay guía en pantalla: no pidas pasos <<…>>, " +
  "ni PDF ni PNG; si hace falta, enlaza la pantalla del panel con [Nombre](/panel/...).";

export async function hablarConPatty(
  deps: Dependencias,
  db: SupabaseClient,
  corredor: Corredor,
  historial: TurnoPatty[],
  mensaje: string,
  ruta = "/panel",
  adjuntos: Adjunto[] = [],
  opciones: OpcionesPatty = {},
): Promise<RespuestaPatty> {
  const limpio = mensaje.trim().slice(0, 4000) || (adjuntos.length ? "Revisa lo que te adjunto y dime qué ves o qué me recomiendas." : "");
  if (!limpio) return { ok: false, motivo: "Escribe algo para Patty." };
  const nombre = (corredor.nombre_asistente ?? "").trim() || "Patty";
  // "Hazme una imagen de…" o, con una foto adjunta, "amuebla esta sala": la hace OpenAI, sin el modelo de texto.
  const pedidoImagen = pideImagen(limpio, adjuntos);
  if (pedidoImagen && opciones.imagenes === false) {
    return { ok: true, texto: `Las imágenes las hago en el chat del panel: ábrelo en [${nombre}](/panel/patty) y pídemela ahí.` };
  }
  if (pedidoImagen) return imagenParaPatty(deps, corredor, pedidoImagen, limpio);
  // "Apartar (o bloquear) mañana en la tarde": lo entiende y lo guarda el código (las fechas nunca las pone el modelo).
  // Si el código no lo entiende entero ("el martes tengo dentista de 2 a 4 y el viernes no trabajo"), lo entiende la IA y
  // Patty responde con lo que entendió y un botón a Apartar tiempo, donde se confirma (apartarConPatty).
  if ((pideBloqueo(limpio) || pideApartarLibre(limpio)) && adjuntos.length === 0) {
    const ahora = new Date();
    const leida = leerPedido(limpio, ahora, corredor.zona_horaria);
    // Quitar («borra el bloqueo del viernes») y las dudas del código: sin IA, y nada cambia hasta confirmarlo en la pantalla.
    if (leida && leida.accion !== "apartar") return contestarConPatty(deps.repo, corredor, leida, limpio, ahora);
    const pedido = leida?.pedido;
    // En la demo simulada no se llama a la IA: se le explica dónde hacerlo.
    if (!pedido && opciones.simular) {
      return { ok: true, texto: "En la demostración aparto el tiempo solo si me lo dices simple (por ejemplo, «apartar mañana en la tarde»). También puedes hacerlo en [Apartar tiempo](/panel/agenda/bloquear)." };
    }
    if (!pedido) return apartarConPatty(deps, db, corredor, limpio);
    try {
      const antes = await apartadosDe(deps, corredor.id, pedido);
      const r = await apartar(deps.repo, corredor.id, pedido);
      const nuevos = r.ok && antes ? (await apartadosDe(deps, corredor.id, pedido))?.filter((id) => !antes.includes(id)) : [];
      return {
        ok: true,
        texto: r.ok ? r.texto.replace(/en la Agenda\.$/, "en la [Agenda](/panel/agenda).").replace(/ahí\.$/, "ahí. Lo ves en la [Agenda](/panel/agenda).") : r.texto,
        cambio: r.ok,
        ...(nuevos?.length ? { deshacer: nuevos } : {}),
      };
    } catch (e) {
      console.error(JSON.stringify({ evento: "error_patty_bloqueo", corredorId: corredor.id, error: errorSeguro(e) }));
      return { ok: false, motivo: "No pude apartar ese tiempo. Inténtalo de nuevo o hazlo en la Agenda." };
    }
  }
  const presupuesto = await deps.repo.presupuestoIA(corredor.id);
  // La demo simulada contesta el código con los datos (sin IA ni gasto): el tope no la frena.
  if (opciones.simular) {
    try {
      return { ok: true, texto: respuestaPattyDemo(await contextoPatty(deps, db, corredor, new Date(), presupuesto), limpio) };
    } catch (e) {
      console.error(JSON.stringify({ evento: "error_patty_demo", corredorId: corredor.id, error: errorSeguro(e) }));
      return { ok: false, motivo: "No pude leer tus datos ahora. Inténtalo de nuevo en un rato." };
    }
  }
  if (!dentroDelTope(presupuesto)) return { ok: false, motivo: motivoSinPresupuesto(presupuesto, corredor.nombre_asistente) };
  const registrarCosto = (c: { tokensEntrada: number; tokensSalida: number; costoUsd: number }) =>
    deps.repo.registrarUso(corredor.id, { llamadasClaude: 1, tokensEntrada: c.tokensEntrada, tokensSalida: c.tokensSalida, costoClaudeUsd: c.costoUsd });
  try {
    const [negocio, pantalla] = await Promise.all([
      contextoPatty(deps, db, corredor, new Date(), presupuesto),
      opciones.pantalla === false ? Promise.resolve(PANTALLA_EXTENSION) : contextoPantalla(db, corredor, ruta),
    ]);
    const contexto = `<pantalla_actual>\n${pantalla}\n</pantalla_actual>\n\n${negocio}`;
    const r = await deps.cerebro.conversarConCorredor(corredor, contexto, historial.slice(-12), limpio, adjuntos);
    await registrarCosto(r.consumo);
    return { ok: true, texto: r.texto };
  } catch (e) {
    if (e instanceof RechazoModelo) await registrarCosto(e.consumo);
    // La causa (llave, saldo, modelo, red) decide qué se le dice al corredor; lo de configuración se alerta a soporte.
    const causa = registrarFallaIA(deps.registrar, { corredorId: corredor.id, donde: "patty" }, e);
    console.error(JSON.stringify({ evento: "error_patty", corredorId: corredor.id, causa, error: errorSeguro(e) }));
    return { ok: false, motivo: mensajeFallaIA(causa, corredor.nombre_asistente) };
  }
}
