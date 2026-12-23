import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { anunciosDe, textoDeAnuncio, type DatosAnuncios } from "../anuncios/datos";
import { direccionDe, precioDe } from "../anuncios/pantalla";
import type { Casa } from "../crm/casas";
import { monedaDe, montoExacto } from "../crm/dinero";
import { NOMBRE_ETAPA, telefonoBonito, type Etapa } from "../crm/perfil";
import { leerTipo, PERIODOS_RESULTADOS, type Resultados, type Tipo } from "../crm/resultados";
import type { Corredor } from "../datos/tipos";
import { errorSeguro } from "../monitoreo/errores";
import { casasDe } from "./casas-datos";
import { duenosDe, type DatosDuenos } from "./duenos-datos";
import { horasBuenas, type DiaConHoras } from "./horas-buenas";
import { leerPeriodo, type Periodo } from "./periodos";
import { resultadosDe } from "./resultados-datos";
import { dineroEnFrase, fraseOrigenes, frasePasos, frasePerdidos } from "./resultados-reglas";

// Lo que la persona tiene a la vista y no va en el resumen general que lee la asistente (lib/panel/patty.ts): cómo va cada casa,
// qué trae cada anuncio, a qué dueño escribirle, de dónde vienen los clientes o qué horas quedan libres. Sale de las mismas cuentas
// que arman esas pantallas, para que la asistente nunca diga un número distinto del que se está viendo.

const MAX = 25;
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const partes = (p: (string | null | undefined | false)[]) => p.filter(Boolean).join("; ");
/** "Rosa, Juan y 3 más". */
const nombres = (lista: { nombre: string }[], max = 5) => {
  const vistos = lista.slice(0, max).map((x) => x.nombre).join(", ");
  return lista.length > max ? `${vistos} y ${lista.length - max} más` : vistos;
};
const conCorte = (lineas: string[], que: string) => (lineas.length > MAX ? [...lineas.slice(0, MAX), `- Y ${lineas.length - MAX} ${que} más.`] : lineas);

function lineaDeCasa(c: Casa): string {
  return `- ${c.titulo} (${c.codigo}): ${partes([
    c.estado === "reservada" ? "reservada" : null,
    `${plural(c.publicada.dias, "día", "días")} publicada`,
    c.interesados.length ? `${plural(c.interesados.length, "interesado", "interesados")} (${nombres(c.interesados)})` : "sin interesados",
    /^\d/.test(c.visitas.texto) ? `visitas: ${c.visitas.texto}` : c.visitas.texto.toLowerCase(),
    c.mejoresOfertas.length ? `mejor oferta ${c.mejoresOfertas.map((o) => o.texto).join(" y ")}` : null,
    c.porM2.texto && `${c.porM2.texto}${c.porM2.comparacion ? `, ${c.porM2.comparacion.texto}` : ""}`,
    c.falta.length ? `le falta: ${c.falta.join(", ")}` : null,
    c.comoVa && `cómo va: ${c.comoVa.texto}`,
    c.sigue && `lo que sigue: ${c.sigue.texto}`,
  ])}.`;
}

function deCasas(casas: Casa[]): string {
  const enOferta = casas.filter((c) => c.enOferta);
  const pausadas = casas.filter((c) => c.estado === "inactiva");
  return [
    "Cómo va cada casa en oferta:",
    ...(enOferta.length ? conCorte(enOferta.map(lineaDeCasa), "casas") : ["- No hay ninguna en oferta."]),
    pausadas.length ? `Pausadas: ${nombres(pausadas.map((c) => ({ nombre: c.titulo })), 10)}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

const ESTADO_ANUNCIO: Record<string, string> = { activo: "publicado", borrador: "sin publicar", vencido: "vencido", pausado: "pausado", eliminado: "quitado" };

const lineaDeAnuncio = (a: DatosAnuncios["anuncios"][number]) =>
  `- ${a.nombre}: ${partes([
    ESTADO_ANUNCIO[a.estado] ?? a.estado,
    a.vigencia.texto,
    `${plural(a.escribieron, "cliente escribió", "clientes escribieron")} (${a.escribieron30} en los últimos 30 días)`,
    `${a.conVisita} con visita`,
    a.cerraron ? plural(a.cerraron, "cierre", "cierres") : null,
    a.diagnostico.texto,
  ])}.`;

function deAnuncios({ anuncios }: DatosAnuncios): string {
  if (!anuncios.length) return "Anuncios de Encuentra24: todavía no hay.";
  return ["Anuncios de Encuentra24:", ...conCorte(anuncios.map(lineaDeAnuncio), "anuncios")].join("\n");
}

/** El que está abierto, con su texto: sin leerlo no se puede decir cómo mejorarlo. */
async function deUnAnuncio(db: SupabaseClient, corredor: Corredor, id: string, ahora: Date): Promise<string | null> {
  const [{ anuncios, quitados }, texto] = await Promise.all([anunciosDe(db, corredor, ahora), textoDeAnuncio(db, corredor, id)]);
  const a = [...anuncios, ...quitados].find((x) => x.id === id);
  if (!a || !texto) return null;
  const { es, en, sugerencias, falta } = texto;
  const precio = a.casa && precioDe(a.casa);
  const publicado = direccionDe(a);
  return [
    "Este anuncio de Encuentra24:",
    lineaDeAnuncio(a),
    publicado ? `Se lee en ${publicado}` : "",
    a.clientes.length ? `Escribieron: ${nombres(a.clientes.map((c) => ({ nombre: `${c.nombre ?? telefonoBonito(c.telefono)} (${NOMBRE_ETAPA[c.etapa as Etapa]})` })), 10)}.` : "",
    a.casa ? `Es de la casa ${a.casa.titulo} (${a.casa.codigo}), en ${a.casa.operacion}${precio ? ` por ${precio}` : ", sin precio"}.` : "",
    es ? `Título: ${es.titulo}\nDescripción: ${es.descripcion.slice(0, 3000)}` : falta.length ? "" : "Su texto no está guardado aquí.",
    es && en ? "También tiene su texto en inglés." : "",
    sugerencias.length ? `Lo que le sugeriste al escribirlo: ${sugerencias.join(" ")}` : "",
    falta.length ? `Antes de publicarlo: ${falta.map((f) => f.texto).join(" ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function deDuenos({ embudo, llamar }: DatosDuenos): string {
  const etapas = embudo.filter((e) => e.ahora > 0).map((e) => `${e.nombre}: ${e.ahora}`);
  return [
    `Dueños directos por etapa: ${etapas.join(", ") || "todavía no hay"}.`,
    llamar.length ? "A quién conviene escribirle primero, en orden:" : "",
    ...llamar.map(({ dueno: d, motivo }) => {
      const precio = d.precio ? montoExacto(Number(d.precio), monedaDe(d.moneda)) : null;
      return `- ${partes([d.titulo ?? "Casa sin título", d.nombre_anunciante, d.lugar, precio, motivo])}.`;
    }),
  ]
    .filter(Boolean)
    .join("\n");
}

const DE_TIPO: Record<Tipo, string> = { todos: "", ventas: ", solo ventas", alquileres: ", solo alquileres" };

function deResultados({ rango, ganado, cierres, terminaron, pasos, origenes, perdidos, esfuerzo }: Resultados, tipo: Tipo, enPantalla: boolean): string {
  const { visitas } = esfuerzo;
  const llegaron = pasos[0]?.n ?? 0;
  return [
    `Resultados · ${rango.nombre}${DE_TIPO[tipo]}${enPantalla ? " (lo que se ve en pantalla)" : ""}:`,
    `- Ganado: ${dineroEnFrase(ganado.montos)} en comisiones, ${plural(cierres.filas.length, "cierre", "cierres")}.`,
    `- De ${plural(terminaron.de, "cliente que terminó", "clientes que terminaron")}, ${plural(terminaron.cerraron, "cerró", "cerraron")}.`,
    llegaron ? `- Hasta dónde llegan los que llegaron en ese tiempo: ${pasos.map((p) => `${p.nombre} ${p.n}`).join(", ")}. ${frasePasos(pasos) ?? ""}` : "- No llegó ningún cliente en ese tiempo.",
    visitas.cierres ? `- Los que cerraron hicieron ${plural(visitas.hechas, "visita", "visitas")} en ${plural(visitas.cierres, "cierre", "cierres")}.` : "",
    origenes.length
      ? `- De dónde vienen: ${origenes.map((o) => `${o.nombre} (${plural(o.llegaron, "llegó", "llegaron")}, ${plural(o.cerraron, "cerró", "cerraron")})`).join(", ")}. ${fraseOrigenes(origenes, cierres.filas) ?? ""}`
      : "",
    perdidos.motivos.length
      ? `- Por qué se perdieron: ${perdidos.motivos.map((m) => `${m.motivo ?? "sin motivo anotado"} (${m.clientes.length})`).join(", ")}. ${frasePerdidos(perdidos) ?? ""}`
      : "- No se perdió ninguno.",
  ]
    .filter(Boolean)
    .map((l) => l.trimEnd())
    .join("\n");
}

/** Con tan pocos días casi no hay de dónde sacar una conclusión: van también los del año. */
const PERIODOS_CORTOS: readonly Periodo[] = ["mes", "mes_pasado", "trimestre"];

async function losResultados(db: SupabaseClient, corredor: Corredor, filtros: URLSearchParams, ahora: Date): Promise<string> {
  const enPantalla = leerPeriodo(filtros.get("periodo") ?? undefined, PERIODOS_RESULTADOS);
  const tipo = leerTipo(filtros.get("tipo") ?? undefined);
  const periodos: Periodo[] = PERIODOS_CORTOS.includes(enPantalla) ? [enPantalla, "anio"] : [enPantalla];
  const leidos = await Promise.all(periodos.map((periodo) => resultadosDe(db, corredor, { periodo, tipo, ahora })));
  return leidos.map(({ base }, i) => deResultados(base.r, tipo, i === 0)).join("\n");
}

function deHoras(dias: DiaConHoras[]): string {
  if (!dias.length) return "Horas libres para enseñar casas: ninguna en los próximos días.";
  return ["Horas libres para enseñar casas (algunas de cada día):", ...dias.map((d) => `- ${d.dia}: ${d.horas.map((h) => h.texto).join(", ")}`)].join("\n");
}

/**
 * Lo que se está viendo en `ruta` (la dirección, con sus filtros), en texto; null si ya va en el resumen general o si no se pudo leer
 * (entonces contesta sin eso).
 */
export async function datosDePantalla(db: SupabaseClient, corredor: Corredor, ruta: string, ahora: Date): Promise<string | null> {
  try {
    const { pathname: camino, searchParams: filtros } = new URL(ruta, "https://panel.invalid");
    if (/^\/panel\/propiedades\/?$/.test(camino)) return deCasas((await casasDe(db, corredor, ahora)).casas);
    const casa = /^\/panel\/propiedades\/([0-9a-f-]{36})/i.exec(camino)?.[1];
    if (casa) {
      const c = (await casasDe(db, corredor, ahora)).casas.find((x) => x.id === casa);
      if (!c) return null;
      const sirve = c.sirve.total ? `\nLe podría servir a ${plural(c.sirve.total, "cliente que todavía no la conoce", "clientes que todavía no la conocen")}.` : "";
      return `Cómo va esta casa:\n${lineaDeCasa(c)}${sirve}`;
    }
    const anuncio = /^\/panel\/anuncios\/([0-9a-f-]{36})/i.exec(camino)?.[1];
    if (anuncio) return await deUnAnuncio(db, corredor, anuncio, ahora);
    if (camino.startsWith("/panel/anuncios")) return deAnuncios(await anunciosDe(db, corredor, ahora));
    if (camino.startsWith("/panel/duenos")) return deDuenos(await duenosDe(db, corredor, ahora));
    if (camino.startsWith("/panel/negocio")) return await losResultados(db, corredor, filtros, ahora);
    if (camino.startsWith("/panel/agenda") && !camino.startsWith("/panel/agenda/visita/")) return deHoras(await horasBuenas(corredor, { casa: null, dias: 7, porDia: 6, ahora }));
    return null;
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_patty_pantalla", corredorId: corredor.id, error: errorSeguro(e) }));
    return null;
  }
}
