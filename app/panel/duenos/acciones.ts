"use server";

import { revalidatePath } from "next/cache";
import { RechazoModelo } from "@/lib/asistente/cerebro";
import { dependenciasPara } from "@/lib/asistente/dependencias";
import { mensajeFallaIA, registrarFallaIA } from "@/lib/asistente/falla-ia";
import { SIN_PRESUPUESTO, hayPresupuestoHoy } from "@/lib/asistente/limites";
import { precio as formatoPrecio } from "@/lib/formato";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { casaDesdeDueno } from "@/lib/panel/dueno-casa";
import { MAX_NOTAS_DUENO, conCaida, esEtapaDueno, etapaDeCaida, nombreEtapa, notaDeDescarte, quitarNota, sinCaida, sumarNota } from "@/lib/panel/duenos";
import { normalizarTelefono, siguienteCodigo } from "@/lib/panel/formularios";
import {
  PEDIDOS_MENSAJE_POR_MINUTO,
  datosParaMensaje,
  mensajesDeCodigo,
  revisarMensajes,
  type MensajeDueno,
} from "@/lib/panel/mensaje-dueno";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { LIMITES, textoLibre } from "@/lib/panel/texto-libre";
import { hayTurnoPorMinuto } from "@/lib/panel/turno-ia";
import { reclamarEnvio } from "@/lib/panel/una-vez";
import { bloqueoPara, yaConocido, type Bloqueado } from "@/lib/encuentra24/conocidos";
import { crearAlmacenExtension } from "@/lib/encuentra24/datos";
import { nuevoCodigo } from "@/lib/encuentra24/extension";
import { createAdminClient } from "@/lib/supabase/admin";

export type EstadoCodigo = { codigo?: string; error?: string };

/** Código de un solo uso para conectar la extensión de Chrome al corredor que se está viendo. */
export async function pedirCodigoExtension(_previo: EstadoCodigo): Promise<EstadoCodigo> {
  // El corredor sale de la sesión (RLS): solo puede pedir código para los suyos.
  const { corredor } = await sesionConCorredor();
  if (corredor.activo === false) return { error: "En la demo no se conecta la extensión." };
  try {
    return { codigo: await nuevoCodigo(crearAlmacenExtension(createAdminClient()), corredor.id) };
  } catch {
    return { error: "No se pudo crear el código. Vuelve a intentarlo." };
  }
}

/** Desconecta todas las extensiones del corredor (por ejemplo, si cambió de computadora). */
export async function desconectarExtension(): Promise<Resultado> {
  const { corredor } = await sesionConCorredor();
  try {
    await crearAlmacenExtension(createAdminClient()).revocarTodas(corredor.id, new Date());
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_desconectar_extension", corredorId: corredor.id, error: errorSeguro(e) }));
    return mal("No se pudo desconectar. Vuelve a intentarlo.");
  }
  revalidatePath("/panel/duenos");
  return bien("Listo: la extensión quedó desconectada.");
}

export type ResultadoMensajes =
  | { ok: true; mensajes: MensajeDueno[]; demo: boolean; aviso: string | null }
  | { ok: false; motivo: string };

/**
 * "Crear mensaje con Patty": tres primeros mensajes para un dueño (WhatsApp, formulario de Encuentra24 y para
 * escribirle otra vez). No guarda ni envía nada: los textos vuelven al navegador y los manda el corredor. Solo con un
 * dueño suyo (corredor_id de la sesión), dentro del tope de gasto y hasta 6 por minuto; en la demo, armados por código.
 * A la IA solo van título, zona y precio del anuncio (nunca la descripción) y nada de eso va a los registros.
 */
export async function crearMensajesDueno(leadId: unknown): Promise<ResultadoMensajes> {
  const { supabase, corredor } = await sesionConCorredor();
  if (typeof leadId !== "string" || !/^[0-9a-f-]{36}$/i.test(leadId)) return { ok: false, motivo: "No encontré ese dueño." };
  const { data: lead } = await supabase
    .from("leads_duenos")
    .select("id, titulo, zona, precio, moneda, nombre_anunciante")
    .eq("corredor_id", corredor.id)
    .eq("id", leadId)
    .maybeSingle();
  if (!lead) return { ok: false, motivo: "No encontré ese dueño." };
  const datos = datosParaMensaje(
    {
      titulo: lead.titulo as string | null,
      zona: lead.zona as string | null,
      precio: lead.precio ? formatoPrecio(Number(lead.precio), lead.moneda as string | null) : null,
      nombre_anunciante: lead.nombre_anunciante as string | null,
    },
    corredor,
  );
  const asistente = corredor.nombre_asistente || "Patty";

  // La demo no gasta IA: los mensajes los arma el código y se dice.
  if (corredor.activo === false) {
    return { ok: true, mensajes: mensajesDeCodigo(datos), demo: true, aviso: "Ejemplo de la demostración: estos mensajes los armó el sistema, no la IA." };
  }
  if (!(await hayTurnoPorMinuto("mensaje_dueno", corredor.id, PEDIDOS_MENSAJE_POR_MINUTO))) {
    return { ok: false, motivo: "Vas muy rápido: espera un minuto y vuelve a pedírmelo." };
  }
  const deps = dependenciasPara(corredor);
  if (!(await hayPresupuestoHoy(deps.repo, corredor))) return { ok: false, motivo: SIN_PRESUPUESTO };
  if (!deps.cerebro.mensajesDueno) return { ok: true, mensajes: mensajesDeCodigo(datos), demo: false, aviso: null };
  try {
    const r = await deps.cerebro.mensajesDueno(corredor, datos);
    // Ya se pagó: suma aunque algo se descarte.
    await deps.repo.registrarUso(corredor.id, {
      llamadasClaude: 1,
      tokensEntrada: r.consumo.tokensEntrada,
      tokensSalida: r.consumo.tokensSalida,
      costoClaudeUsd: r.consumo.costoUsd,
    });
    const revisado = revisarMensajes(r.mensajes, datos);
    return {
      ok: true,
      mensajes: revisado.mensajes,
      demo: false,
      aviso: revisado.cambiados
        ? `${revisado.cambiados === 1 ? "Un mensaje traía" : `${revisado.cambiados} mensajes traían`} algo que no está en el anuncio: lo cambié por uno sencillo.`
        : null,
    };
  } catch (e) {
    // Una respuesta rechazada también se cobró: suma al gasto (los topes frenan con lo registrado).
    if (e instanceof RechazoModelo) {
      await deps.repo
        .registrarUso(corredor.id, { llamadasClaude: 1, tokensEntrada: e.consumo.tokensEntrada, tokensSalida: e.consumo.tokensSalida, costoClaudeUsd: e.consumo.costoUsd })
        .catch((err: unknown) => console.error(JSON.stringify({ evento: "error_registrar_uso", donde: "mensaje_dueno", corredorId: corredor.id, error: errorSeguro(err) })));
    }
    const causa = registrarFallaIA(deps.registrar, { corredorId: corredor.id, donde: "mensaje_dueno" }, e);
    console.error(JSON.stringify({ evento: "error_mensaje_dueno", corredorId: corredor.id, causa, error: errorSeguro(e) }));
    return { ok: false, motivo: mensajeFallaIA(causa, asistente) };
  }
}

// --- Las etapas de cada dueño ------------------------------------------------------------------------------------
// Todo se guarda con la sesión del corredor (RLS) y solo si el dueño sigue en la etapa que mostraba la pantalla: lo que se hizo
// en otra pestaña o en el teléfono no se pisa. Lo que se puede deshacer lleva en `deshacer` lo que `deshacerDueno` necesita.

const ES_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const NO_ENCONTRE = "No encontré ese dueño.";
const NO_GUARDE = "No se pudo guardar. Vuelve a intentarlo.";
const texto = (f: FormData, k: string) => String(f.get(k) ?? "");

interface Lead {
  id: string;
  url: string;
  titulo: string | null;
  zona: string | null;
  precio: number | string | null;
  moneda: string | null;
  habitaciones: number | null;
  m2_construccion: number | string | null;
  descripcion: string | null;
  nombre_anunciante: string | null;
  anunciante_e24_id: string | null;
  telefono: string | null;
  notas: string | null;
  es_dueno: boolean;
  senales: unknown;
  estado_contacto: string;
  estado_at: string;
  propiedad_id: string | null;
}
const COLUMNAS_LEAD =
  "id, url, titulo, zona, precio, moneda, habitaciones, m2_construccion, descripcion, nombre_anunciante, anunciante_e24_id, telefono, notas, es_dueno, senales, estado_contacto, estado_at, propiedad_id";

type Sesion = Awaited<ReturnType<typeof sesionConCorredor>>;
const quien = (l: Lead) => l.nombre_anunciante?.trim() || "Este dueño";
const anunciante = (l: Lead) => ({ nombre: l.nombre_anunciante, cuenta: l.anunciante_e24_id, telefono: l.telefono });
const rutaCasa = (id: string) => `/panel/propiedades/${id}`;

function anotarError(evento: string, corredorId: string, error: { code?: string } | null) {
  console.error(JSON.stringify({ evento, corredorId, codigo: error?.code ?? null }));
}

async function leerLead({ supabase, corredor }: Sesion, id: string): Promise<{ lead: Lead | null; motivo: string }> {
  if (!ES_ID.test(id)) return { lead: null, motivo: NO_ENCONTRE };
  const { data, error } = await supabase.from("leads_duenos").select(COLUMNAS_LEAD).eq("corredor_id", corredor.id).eq("id", id).maybeSingle();
  if (error) anotarError("error_leer_dueno", corredor.id, error);
  return { lead: data as Lead | null, motivo: error ? "No se pudo leer. Vuelve a intentarlo." : NO_ENCONTRE };
}

/** Lo que escribió en su anuncio, para leerlo al abrir su ficha: la lista no lo trae porque pesa hasta 4.000 letras por dueño. */
export async function textoDelDueno(leadId: unknown): Promise<{ ok: true; texto: string | null } | { ok: false; motivo: string }> {
  const { lead, motivo } = await leerLead(await sesionConCorredor(), String(leadId));
  return lead ? { ok: true, texto: lead.descripcion?.trim() || null } : { ok: false, motivo };
}

/** Guarda si el dueño sigue en la etapa leída. Null si quedó; si no, qué decir (con la etapa en que va de verdad). */
async function guardarLead(s: Sesion, lead: Lead, valores: Record<string, unknown>, alCambiar = "Actualicé la lista."): Promise<Resultado | null> {
  const { data, error } = await s.supabase
    .from("leads_duenos")
    .update(valores)
    .eq("corredor_id", s.corredor.id)
    .eq("id", lead.id)
    .eq("estado_contacto", lead.estado_contacto)
    .select("id");
  if (error) {
    anotarError("error_guardar_dueno", s.corredor.id, error);
    return mal(NO_GUARDE);
  }
  if (data?.length) return null;
  const { lead: actual, motivo } = await leerLead(s, lead.id);
  refrescar();
  return mal(actual ? `${yaVa(actual)}. ${alCambiar}` : motivo);
}

const yaVa = (l: Lead) => `${quien(l)} ya ${l.estado_contacto === "descartado" ? "está" : "va"} en «${nombreEtapa(l.estado_contacto)}»`;

/** La lista, el menú y el Inicio cuentan dueños. */
function refrescar(casa?: string | null) {
  revalidatePath("/panel/duenos");
  revalidatePath("/panel");
  if (casa) {
    revalidatePath("/panel/propiedades");
    revalidatePath(rutaCasa(casa));
  }
}

/** Lo que hace falta para dejar al dueño como estaba. `a`: la etapa en que quedó ahora. */
const paraDeshacer = (l: Lead, a: string, extra: Record<string, string> = {}): Record<string, string> => ({
  lead: l.id,
  desde: a,
  estado: l.estado_contacto,
  estado_at: l.estado_at,
  dueno: l.es_dueno ? "si" : "no",
  caida: etapaDeCaida(l.senales) ?? "",
  ...extra,
});

/** `lead`, `estado` (a dónde va), `desde` (la etapa que mostraba la pantalla). También trae de vuelta a un descartado. */
export async function moverDueno(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const { lead, motivo } = await leerLead(s, texto(f, "lead"));
  if (!lead) return mal(motivo);
  const estado = texto(f, "estado");
  if (!esEtapaDueno(estado)) return mal("Elige una etapa de la lista.");
  if (lead.estado_contacto === estado) {
    refrescar();
    return bien(`${quien(lead)} ya estaba en «${nombreEtapa(estado)}».`);
  }
  if (lead.estado_contacto !== texto(f, "desde")) {
    refrescar();
    return mal(`${yaVa(lead)}. Actualicé la lista.`);
  }
  if (estado === "publicada" && !lead.propiedad_id && !esSeguro(f)) {
    return mal("Su casa todavía no está en Mis casas: con «Pasarla a Mis casas» queda creada y enlazada.", undefined, { seguir: "Marcarla igual" });
  }
  const vuelve = lead.estado_contacto === "descartado";
  const fallo = await guardarLead(s, lead, {
    estado_contacto: estado,
    estado_at: new Date().toISOString(),
    ...(vuelve ? { es_dueno: true, senales: sinCaida(lead.senales) } : {}),
  });
  if (fallo) return fallo;
  refrescar(lead.propiedad_id);
  const conocido = vuelve && !lead.es_dueno && yaConocido(anunciante(lead), await leerConocidos(s));
  return bien(`${quien(lead)} ${vuelve ? "volvió" : "pasó"} a «${nombreEtapa(estado)}».${conocido ? " Sigue en Corredores conocidos: quítalo también de ahí." : ""}`, {
    deshacer: paraDeshacer(lead, estado),
  });
}

/** «Ya no me interesa»: `lead`, `desde` y, si lo dice, `motivo` (queda en las notas). */
export async function descartarDueno(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const { lead, motivo } = await leerLead(s, texto(f, "lead"));
  if (!lead) return mal(motivo);
  if (lead.estado_contacto === "descartado") {
    refrescar();
    return bien(`${quien(lead)} ya estaba en «Descartados».`);
  }
  if (lead.estado_contacto !== texto(f, "desde") || !esEtapaDueno(lead.estado_contacto)) {
    refrescar();
    return mal(`${yaVa(lead)}. Actualicé la lista.`);
  }
  const porque = textoLibre(f.get("motivo"), LIMITES.motivo, "El motivo");
  if (!porque.ok) return mal(porque.motivo, "motivo");
  const linea = porque.valor ? notaDeDescarte(porque.valor.replace(/\s+/g, " "), new Date(), s.corredor.zona_horaria) : null;
  const notas = linea ? sumarNota(lead.notas, linea) : lead.notas;
  if (linea && !notas) return mal("Las notas de este dueño ya están llenas: borra algo ahí o descártalo sin motivo.", "motivo");
  if (lead.propiedad_id && !esSeguro(f)) return mal("Su casa ya está en Mis casas y ahí se queda: solo sale de esta lista.", undefined, { seguir: "Quitarlo de la lista" });

  const fallo = await guardarLead(s, lead, {
    estado_contacto: "descartado",
    estado_at: new Date().toISOString(),
    senales: conCaida(lead.senales, lead.estado_contacto),
    notas,
  });
  if (fallo) return fallo;
  refrescar(lead.propiedad_id);
  return bien(`${quien(lead)} salió de tu lista de dueños.`, { deshacer: paraDeshacer(lead, "descartado", linea ? { nota: linea } : {}) });
}

async function leerConocidos({ supabase, corredor }: Sesion): Promise<Bloqueado[]> {
  const { data, error } = await supabase.from("corredores_bloqueados").select("nombre, telefono, anunciante_e24_id").eq("corredor_id", corredor.id);
  if (error) anotarError("error_leer_conocidos", corredor.id, error);
  return (data ?? []) as Bloqueado[];
}

/** «Es corredor»: `lead` y `desde`. Lo quita de los dueños y guarda con qué reconocerlo la próxima vez, si hay con qué. */
export async function esCorredor(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const { lead, motivo } = await leerLead(s, texto(f, "lead"));
  if (!lead) return mal(motivo);
  if (lead.estado_contacto !== texto(f, "desde")) {
    refrescar();
    return mal(`${yaVa(lead)}. Actualicé la lista.`);
  }
  const { fila, aviso } = bloqueoPara(anunciante(lead), await leerConocidos(s));
  let bloqueo: string | null = null;
  if (fila) {
    const { data, error } = await s.supabase.from("corredores_bloqueados").insert({ ...fila, corredor_id: s.corredor.id }).select("id").single();
    // Repetido: lo agregó otra pestaña hace un momento, así que ya está bloqueado.
    if (error && error.code !== "23505") {
      anotarError("error_bloquear_corredor", s.corredor.id, error);
      return mal(NO_GUARDE);
    }
    bloqueo = (data?.id as string | undefined) ?? null;
  }
  const fallo = await guardarLead(s, lead, { es_dueno: false, estado_contacto: "descartado", estado_at: new Date().toISOString(), senales: sinCaida(lead.senales) });
  if (fallo) {
    if (bloqueo) await quitarBloqueo(s, bloqueo);
    return fallo;
  }
  refrescar();
  revalidatePath("/panel/duenos/corredores");
  return bien(aviso, { deshacer: paraDeshacer(lead, "descartado", bloqueo ? { bloqueo } : {}) });
}

async function quitarBloqueo({ supabase, corredor }: Sesion, id: string) {
  const { error } = await supabase.from("corredores_bloqueados").delete().eq("corredor_id", corredor.id).eq("id", id);
  if (error) anotarError("error_quitar_bloqueo", corredor.id, error);
  revalidatePath("/panel/duenos/corredores");
}

/** El «Deshacer» de mover, descartar, «Es corredor» y pasar a Mis casas: devuelve la etapa, su fecha y lo que cada uno agregó. */
export async function deshacerDueno(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const { lead, motivo } = await leerLead(s, texto(f, "lead"));
  if (!lead) return mal(motivo);
  const estado = texto(f, "estado");
  const cuando = texto(f, "estado_at");
  if ((!esEtapaDueno(estado) && estado !== "descartado") || Number.isNaN(Date.parse(cuando))) return mal("No se pudo deshacer.");
  if (lead.estado_contacto !== texto(f, "desde")) {
    refrescar();
    return mal(`${yaVa(lead)}: no lo cambié.`);
  }
  const casa = texto(f, "casa");
  if (casa) {
    const queda = casa === lead.propiedad_id ? await borrarCasaSinTocar(s, casa) : "Esa casa ya no es la de este dueño: no la borré.";
    if (queda) return mal(queda);
  }
  const caida = texto(f, "caida");
  const nota = texto(f, "nota");
  const fallo = await guardarLead(
    s,
    lead,
    {
      estado_contacto: estado,
      estado_at: cuando,
      es_dueno: texto(f, "dueno") !== "no",
      senales: esEtapaDueno(caida) ? conCaida(lead.senales, caida) : sinCaida(lead.senales),
      ...(nota ? { notas: quitarNota(lead.notas, nota) } : {}),
      ...(casa ? { propiedad_id: null } : {}),
    },
    "No lo cambié.",
  );
  if (fallo) return fallo;
  const bloqueo = texto(f, "bloqueo");
  if (ES_ID.test(bloqueo)) await quitarBloqueo(s, bloqueo);
  refrescar(casa || lead.propiedad_id);
  return bien(`Listo: ${quien(lead)} está otra vez en «${nombreEtapa(estado)}».`, casa ? { ir: `/panel/duenos?etapa=${estado}` } : {});
}

/** La ficha del dueño: `lead` y los que vengan de `telefono`, `nombre` y `notas` (vacío borra; el que no viene no se toca). */
export async function guardarDueno(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const { lead, motivo } = await leerLead(s, texto(f, "lead"));
  if (!lead) return mal(motivo);

  const valores: { telefono?: string | null; nombre_anunciante?: string | null; notas?: string | null } = {};
  if (f.has("telefono")) {
    const escrito = texto(f, "telefono").trim();
    const telefono = normalizarTelefono(escrito);
    if (escrito && !telefono) return mal("Escribe los 8 dígitos o, si es de otro país, con su código: +1 305 555 0199.", "telefono");
    valores.telefono = telefono;
  }
  if (f.has("nombre")) {
    const nombre = textoLibre(f.get("nombre"), LIMITES.nombre, "El nombre");
    if (!nombre.ok) return mal(nombre.motivo, "nombre");
    valores.nombre_anunciante = nombre.valor;
  }
  if (f.has("notas")) {
    const notas = textoLibre(f.get("notas"), MAX_NOTAS_DUENO, "Las notas");
    if (!notas.ok) return mal(notas.motivo, "notas");
    valores.notas = notas.valor;
  }
  const cambian = (Object.keys(valores) as (keyof typeof valores)[]).filter((k) => valores[k] !== lead[k]);
  if (cambian.length === 0) return bien("Ya estaba guardado.");
  if (valores.telefono && cambian.includes("telefono") && !esSeguro(f)) {
    const conocido = (await leerConocidos(s)).find((b) => b.telefono === valores.telefono);
    if (conocido) return mal(`Ese teléfono está en tus Corredores conocidos${conocido.nombre ? ` (${conocido.nombre})` : ""}.`, "telefono", { seguir: "Guardarlo igual" });
  }

  const { data, error } = await s.supabase.from("leads_duenos").update(valores).eq("corredor_id", s.corredor.id).eq("id", lead.id).select("id");
  if (error || !data?.length) {
    anotarError("error_guardar_dueno", s.corredor.id, error);
    return mal(NO_GUARDE);
  }
  refrescar(lead.propiedad_id);
  const campo = { telefono: "telefono", nombre_anunciante: "nombre", notas: "notas" } as const;
  const que = { telefono: "el teléfono", nombre_anunciante: "el nombre", notas: "las notas" } as const;
  return bien(`Guardé ${cambian.length === 1 ? que[cambian[0]!] : "los datos"} de ${quien({ ...lead, ...valores })}.`, {
    deshacer: { lead: lead.id, seguro: "si", ...Object.fromEntries(cambian.map((k) => [campo[k], lead[k] ?? ""])) },
  });
}

// --- Del dueño a Mis casas -------------------------------------------------------------------------------------

/**
 * Un dueño firmó (`lead`): su casa pasa a Mis casas, pausada, y el dueño queda en «Publicadas» enlazado a ella. Una sola casa aunque
 * se toque en dos pestañas: el turno frena a la segunda y, si las dos pasaran, solo se enlaza la primera y la otra se borra.
 */
export async function pasarAMisCasas(f: FormData): Promise<Resultado> {
  const s = await sesionConCorredor();
  const { lead, motivo } = await leerLead(s, texto(f, "lead"));
  if (!lead) return mal(motivo);
  if (lead.propiedad_id) return yaEnMisCasas(s, lead, lead.propiedad_id);
  if (lead.estado_contacto === "descartado") return mal("Este dueño está descartado: devuélvelo primero a su etapa.");

  const turno = await reclamarEnvio(createAdminClient(), "dueno_a_casa", s.corredor.id, lead.id);
  if (!turno.primero) {
    const { lead: ahora } = await leerLead(s, lead.id);
    return ahora?.propiedad_id ? yaEnMisCasas(s, ahora, ahora.propiedad_id) : mal("Ya la estoy pasando desde otra pantalla. Espera un momento y vuelve a tocar.");
  }
  try {
    const casa = await crearCasa(s, lead);
    if (!casa) return mal("No se pudo crear la casa. Vuelve a intentarlo.");
    const { data, error } = await s.supabase
      .from("leads_duenos")
      .update({ estado_contacto: "publicada", estado_at: new Date().toISOString(), propiedad_id: casa })
      .eq("corredor_id", s.corredor.id)
      .eq("id", lead.id)
      .is("propiedad_id", null)
      .select("id");
    if (error) anotarError("error_enlazar_casa", s.corredor.id, error);
    if (!data?.length) {
      await borrarCasa(s.corredor.id, casa);
      const { lead: ahora } = await leerLead(s, lead.id);
      return ahora?.propiedad_id ? yaEnMisCasas(s, ahora, ahora.propiedad_id) : mal("No se pudo crear la casa. Vuelve a intentarlo.");
    }
    refrescar(casa);
    return bien("Quedó en Mis casas, pausada. Completa y publícala: no copié la descripción que escribió el dueño.", {
      ir: rutaCasa(casa),
      deshacer: paraDeshacer(lead, "publicada", { casa }),
    });
  } finally {
    // Ya enlazada, la protege el enlace; si falló, se puede volver a tocar.
    await turno.soltar();
  }
}

/** Se abre la que ya hay, y si el dueño seguía en una etapa de antes queda en «Publicadas». */
async function yaEnMisCasas(s: Sesion, lead: Lead, casa: string): Promise<Resultado> {
  const atrasado = esEtapaDueno(lead.estado_contacto) && lead.estado_contacto !== "publicada";
  // Aunque la etapa no se pueda guardar (ya queda anotado), se abre la casa: es lo que pidió.
  const avanzo = atrasado && !(await guardarLead(s, lead, { estado_contacto: "publicada", estado_at: new Date().toISOString() }));
  refrescar(casa);
  return bien("Esta casa ya está en Mis casas.", { ir: rutaCasa(casa), ...(avanzo ? { deshacer: paraDeshacer(lead, "publicada") } : {}) });
}

async function crearCasa({ supabase, corredor }: Sesion, lead: Lead): Promise<string | null> {
  for (let intento = 0; intento < 3; intento++) {
    const { data: codigos } = await supabase.from("propiedades").select("codigo").eq("corredor_id", corredor.id);
    const { data, error } = await supabase
      .from("propiedades")
      .insert({ ...casaDesdeDueno(lead), corredor_id: corredor.id, codigo: siguienteCodigo((codigos ?? []).map((c) => c.codigo as string)) })
      .select("id")
      .single();
    if (data) return data.id as string;
    // El código lo tomó otra casa mientras tanto: se prueba con el que sigue.
    if (error?.code !== "23505") {
      anotarError("error_crear_casa", corredor.id, error);
      return null;
    }
  }
  return null;
}

/** La sesión no puede borrar casas: lo hace el backend, con el corredor y la casa que se acaba de comprobar. */
async function borrarCasa(corredorId: string, casa: string, sinCambiosDesde?: string): Promise<boolean> {
  const borrar = createAdminClient().from("propiedades").delete().eq("corredor_id", corredorId).eq("id", casa);
  const { data, error } = await (sinCambiosDesde ? borrar.eq("updated_at", sinCambiosDesde) : borrar).select("id");
  if (error) anotarError("error_borrar_casa", corredorId, error);
  return !!data?.length;
}

/** Deshacer borra la casa solo si está como nació. Null si la borró; si no, qué decir. */
async function borrarCasaSinTocar({ supabase, corredor }: Sesion, casa: string): Promise<string | null> {
  const YA_CAMBIO = "Ya le cambiaste algo a esa casa: no la borré. Si no la quieres, déjala pausada.";
  const [{ data }, anuncios, visitas] = await Promise.all([
    supabase.from("propiedades").select("estado, fotos, created_at, updated_at").eq("corredor_id", corredor.id).eq("id", casa).maybeSingle(),
    ...["anuncios_e24", "citas"].map((tabla) => supabase.from(tabla).select("id").eq("corredor_id", corredor.id).eq("propiedad_id", casa).limit(1)),
  ]);
  const usada = [anuncios, visitas].some((r) => r!.error || r!.data?.length);
  if (!data || usada || data.estado !== "inactiva" || (data.fotos as unknown[] | null)?.length || data.created_at !== data.updated_at) return YA_CAMBIO;
  return (await borrarCasa(corredor.id, casa, data.updated_at as string)) ? null : YA_CAMBIO;
}
