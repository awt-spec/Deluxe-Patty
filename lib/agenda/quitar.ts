import type { Dependencias } from "../asistente/contexto";
import type { Repositorio } from "../datos/repositorio";
import type { Corredor } from "../datos/tipos";
import { errorSeguro } from "../monitoreo/errores";
import { cabeEnLoPedido, empacarPropuesta, operacionDeLectura, resumenGuardado } from "./apartar-ia";
import { describirQuitar, type Lectura, type PedidoQuitar } from "./bloquear";
import { conPunto, rangoBloqueo } from "./formato";
import { aUtc, fechaIso, fechaLocal, minutosLocales } from "./tiempo";

// "Borra el bloqueo del viernes", "al final sí puedo mañana": quitar tiempo apartado, y contestar lo que el código no
// tiene claro («el otro viernes», «tengo médico mañana»). Todo sin IA. Solo se quita lo que cabe entero en lo que pidió:
// quitar de más abre un rato en que el corredor no puede, y ahí le cae una visita. Por WhatsApp se quita de una vez y se
// le cuenta qué era; en el chat de Patty queda como propuesta y se confirma en Apartar tiempo.

interface Rato {
  id: string;
  inicio: Date;
  fin: Date;
  motivo: string | null;
}

type Quitar = Extract<Lectura, { accion: "quitar" }>;
type Duda = Extract<Lectura, { accion: "duda" }>;

/** Más que esto de un solo mensaje se quita en el panel, viéndolo. */
const MAX_DE_UNA_VEZ = 10;
const MAX_EN_LISTA = 6;
/** Sin día («quita lo que aparté») se le muestran los próximos. */
const DIAS_SIN_FECHA = 90;

const PALABRAS_SUELTAS = new Set(["una", "con", "del", "los", "las", "para", "por"]);
const palabras = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 2 && !PALABRAS_SUELTAS.has(p));

interface Encontrado {
  /** Lo que calza con lo que pidió. */
  ratos: Rato[];
  /** Lo que toca ese día pero dura más: no se quita. */
  largos: Rato[];
  /** Por qué no se quita sin preguntar; null si está claro. */
  falta: "dia" | "cual" | "nombre" | "muchos" | "nada" | null;
}

async function buscar(leer: NonNullable<Repositorio["bloqueosEntre"]>, corredor: Corredor, p: PedidoQuitar, ahora: Date): Promise<Encontrado> {
  const zona = corredor.zona_horaria;
  const vigentes = async (desde: Date, hasta: Date) => (await leer(corredor.id, desde, hasta)).filter((b) => b.fin > ahora);
  if (!p.quitarDesde || !p.quitarHasta) {
    const ratos = await vigentes(ahora, new Date(ahora.getTime() + DIAS_SIN_FECHA * 86_400_000));
    return { ratos, largos: [], falta: ratos.length ? "dia" : "nada" };
  }
  const inicio = aUtc(p.quitarDesde, p.tramo?.desde ?? 0, zona);
  const fin = aUtc(p.quitarHasta, p.tramo?.hasta ?? 24 * 60, zona);
  const tocan = await vigentes(inicio, fin);
  const suyo = (b: Rato) => cabeEnLoPedido(b, { inicio, fin, puntual: p.puntual }, ahora);
  const ratos = tocan.filter(suyo);
  const largos = tocan.filter((b) => !suyo(b));
  if (!ratos.length) return { ratos, largos, falta: "nada" };
  if (p.nombre) {
    // «Ya no tengo dentista mañana»: si lo apartado ese día dice otra cosa, o no dice nada, puede no ser eso.
    const nombre = palabras(p.nombre);
    const suyos = ratos.filter((b) => nombre.some((n) => palabras(b.motivo ?? "").includes(n)));
    if (suyos.length) return { ratos: suyos, largos, falta: suyos.length > MAX_DE_UNA_VEZ ? "muchos" : null };
    if (!p.tramo || ratos.length > 1) return { ratos, largos, falta: "nombre" };
  }
  if (p.uno && ratos.length > 1) return { ratos, largos, falta: "cual" };
  return { ratos, largos, falta: ratos.length > MAX_DE_UNA_VEZ ? "muchos" : null };
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Los textos, armados por el código: `v` es la viñeta (• en WhatsApp, - en el chat del panel). */
function textos(corredor: Corredor, v: "•" | "-") {
  const zona = corredor.zona_horaria;
  const lista = (ratos: Rato[]) =>
    [
      ...ratos.slice(0, MAX_EN_LISTA).map((b) => `${v} ${cap(rangoBloqueo({ inicio: b.inicio.toISOString(), fin: b.fin.toISOString() }, zona))}${b.motivo ? ` (${b.motivo})` : ""}`),
      ...(ratos.length > MAX_EN_LISTA ? [`${v} Y ${ratos.length - MAX_EN_LISTA} más`] : []),
    ].join("\n");
  /** Ese rato como lo entiende el código: "el viernes 25 de diciembre, de 2 p. m. a 4 p. m.". */
  const dicho = (b: Rato) => {
    const [desde, hasta] = [fechaLocal(b.inicio, zona), fechaLocal(new Date(b.fin.getTime() - 1), zona)];
    const [ini, fin] = [minutosLocales(b.inicio, zona), minutosLocales(b.fin, zona) || 24 * 60];
    const conHoras = fechaIso(desde) === fechaIso(hasta) && (ini > 0 || fin < 24 * 60);
    return describirQuitar({ quitarDesde: desde, quitarHasta: hasta, tramo: conHoras ? { desde: ini, hasta: fin } : null, tramoParte: null, puntual: false });
  };
  /** La frase exacta para quitar uno de esos; mejor uno con horas, que «lo del viernes» son todos los del viernes. */
  const frase = (ratos: Rato[]) => {
    const dichos = ratos.map(dicho);
    return `«quita lo ${(dichos.find((d) => d.includes(", de ")) ?? dichos[0]).replace(/^el /, "del ")}»`;
  };
  return { lista, dicho, frase };
}
type Textos = ReturnType<typeof textos>;

/** Lo que toca ese día sin caber en lo que pidió: se queda, y se le dice cómo quitarlo. */
const sigueApartado = (largos: Rato[], t: Textos) =>
  largos.length ? `Esto no es justo lo que me dijiste y sigue apartado:\n${t.lista(largos)}\n\nPara quitarlo escríbeme ${t.frase(largos)}.` : null;

/** Lo que se contesta cuando no se quita nada: qué hay ahí y cómo decírselo para que quede claro. */
function porQueNo(p: PedidoQuitar, e: Encontrado, t: Textos, panel: string): string {
  if (e.falta === "nada") {
    if (e.largos.length) return `No quité nada. ${sigueApartado(e.largos, t)}`;
    return `${conPunto(`No tienes nada apartado${p.quitarDesde ? ` ${describirQuitar(p)}` : " en los próximos meses"}`)} Las visitas se cancelan en la Agenda.`;
  }
  if (e.falta === "muchos") return `Son ${e.ratos.length} ratos: para no quitar de más, revísalos ${panel}.`;
  const porque =
    e.falta === "dia"
      ? "¿Cuál quito? Esto es lo que tienes apartado:"
      : e.falta === "cual"
        ? `${conPunto(`Tienes varios ratos apartados ${describirQuitar(p)}`)} ¿Cuál quito?`
        : `No veo «${p.nombre}» en lo que tienes apartado ${describirQuitar(p)}:`;
  return `${porque}\n${t.lista(e.ratos)}\n\nNo quité nada todavía. Dímelo así: ${t.frase(e.ratos)}.`;
}

const pregunta = (d: Duda) => {
  const e = d.ejemplos.map((x) => `«${x}»`);
  return `${d.pregunta} ${e.length ? `Escríbemelo así: ${e.length > 1 ? `${e.slice(0, -1).join(", ")} o ${e.at(-1)}` : e[0]}.` : "Escríbemelo de nuevo con el día."}`;
};

/** Por WhatsApp: quita lo que está claro y cuenta qué era; lo demás se pregunta sin tocar nada. */
export async function contestarPorWhatsApp(
  repo: Pick<Repositorio, "bloqueosEntre" | "quitarBloqueos">,
  corredor: Corredor,
  leida: Quitar | Duda,
  ahora: Date,
): Promise<{ texto: string; quitado: boolean }> {
  if (leida.accion === "duda") return { texto: pregunta(leida), quitado: false };
  const PANEL = "en el panel, en Agenda → Apartar tiempo";
  if (!repo.bloqueosEntre || !repo.quitarBloqueos) return { texto: `Para quitar tiempo apartado entra a Apartar tiempo, ${PANEL}.`, quitado: false };
  const t = textos(corredor, "•");
  try {
    const e = await buscar(repo.bloqueosEntre, corredor, leida.pedido, ahora);
    if (e.falta) return { texto: porQueNo(leida.pedido, e, t, PANEL), quitado: false };
    await repo.quitarBloqueos(corredor.id, e.ratos.map((b) => b.id));
    const volver = e.ratos.length === 1 ? `«apartar ${t.dicho(e.ratos[0])}»` : "«apartar» con el día";
    const partes = [
      `Listo. ${resumenGuardado(0, e.ratos.length)}\n${t.lista(e.ratos)}`,
      sigueApartado(e.largos, t),
      `${e.largos.length ? "" : "Ya se pueden agendar visitas ahí. "}Si me equivoqué, escríbeme ${volver}.`,
    ];
    return { texto: partes.filter(Boolean).join("\n\n"), quitado: true };
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_quitar_whatsapp", corredorId: corredor.id, error: errorSeguro(e) }));
    return { texto: `No pude quitarlo ahora. Inténtalo de nuevo o hazlo ${PANEL}.`, quitado: false };
  }
}

/** En el chat de Patty: nunca quita. Muestra qué sería y lleva a Apartar tiempo, donde se confirma. */
export async function contestarConPatty(
  repo: Pick<Repositorio, "bloqueosEntre">,
  corredor: Corredor,
  leida: Quitar | Duda,
  texto: string,
  ahora: Date,
): Promise<{ ok: true; texto: string } | { ok: false; motivo: string }> {
  const enlace = `/panel/agenda/bloquear?p=${empacarPropuesta(texto, [operacionDeLectura(leida)])}`;
  if (leida.accion === "duda") return { ok: true, texto: `${pregunta(leida)}\n\n[Contestar en Apartar tiempo](${enlace})` };
  if (!repo.bloqueosEntre) return { ok: true, texto: "Para quitar tiempo apartado entra a [Apartar tiempo](/panel/agenda/bloquear)." };
  const t = textos(corredor, "-");
  try {
    const e = await buscar(repo.bloqueosEntre, corredor, leida.pedido, ahora);
    if (e.falta) return { ok: true, texto: porQueNo(leida.pedido, e, t, "en [Apartar tiempo](/panel/agenda/bloquear)").replace(/en la Agenda\./, "en la [Agenda](/panel/agenda).") };
    return {
      ok: true,
      texto: [`Esto es lo que quitaría:\n\n${t.lista(e.ratos)}`, sigueApartado(e.largos, t), `Todavía no lo quité. Revísalo y confírmalo aquí:\n\n[Revisar y quitar](${enlace})`].filter(Boolean).join("\n\n"),
    };
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_patty_quitar", corredorId: corredor.id, error: errorSeguro(e) }));
    return { ok: false, motivo: "No pude leer lo que tienes apartado. Inténtalo de nuevo o hazlo en Apartar tiempo." };
  }
}

/**
 * Para el camino con IA por WhatsApp («el martes dentista y quita lo del viernes»). whatsapp-apartar.ts primero aparta y
 * después quita todo lo que toque el rango; así «mañana ya puedo, menos de 2 a 4» se quedaba sin el rato de 2 a 4. Aquí se
 * le entrega para quitar solo lo que cabe entero y no es de este mismo mensaje, y al final se cuenta lo que quedó igual.
 */
export function quitandoSoloLoQueCabe(
  deps: Pick<Dependencias, "repo" | "cerebro">,
  corredor: Corredor,
  ahora: Date,
): { deps: Pick<Dependencias, "repo" | "cerebro">; quedaron: () => string | null } {
  const { repo, cerebro } = deps;
  const { bloqueosEntre: leer, quitarBloqueos: borrar } = repo;
  const entender = cerebro.entenderApartado;
  if (!leer || !borrar || !entender) return { deps, quedaron: () => null };
  const largos = new Map<string, Rato>();
  const nuevos = new Set<string>();
  const clave = (inicio: Date, fin: Date) => `${inicio.getTime()}-${fin.getTime()}`;
  /** Ratos nuevos que ya estaban dentro de otro: solo hace falta crearlos si ese otro se quita. */
  const cubiertos: { inicio: Date; fin: Date; motivo: string | null; por: string[] }[] = [];
  let tambienQuita = false;
  return {
    deps: {
      cerebro: {
        ...cerebro,
        entenderApartado: async (...x) => {
          const r = await entender(...x);
          tambienQuita = r.operaciones.some((o) => o?.tipo === "quitar");
          return r;
        },
      },
      repo: {
        ...repo,
        datosAgenda: async (...x) => {
          const datos = await repo.datosAgenda(...x);
          // «Ya estaba apartado» no vale si lo que lo cubre se va: eso lo resuelve crearBloqueo.
          return tambienQuita ? { ...datos, bloqueos: [] } : datos;
        },
        crearBloqueo: async (corredorId, inicio, fin, motivo) => {
          const por = tambienQuita ? (await leer(corredorId, inicio, fin)).filter((b) => b.inicio <= inicio && b.fin >= fin).map((b) => b.id) : [];
          if (por.length) return void cubiertos.push({ inicio, fin, motivo, por });
          await repo.crearBloqueo(corredorId, inicio, fin, motivo);
          nuevos.add(clave(inicio, fin));
        },
        bloqueosEntre: async (corredorId, desde, hasta) => {
          const tocan = (await leer(corredorId, desde, hasta)).filter((b) => b.fin > ahora && !nuevos.has(clave(b.inicio, b.fin)));
          const cabe = (b: Rato) => cabeEnLoPedido(b, { inicio: desde, fin: hasta }, ahora);
          for (const b of tocan) if (!cabe(b)) largos.set(b.id, b);
          return tocan.filter(cabe);
        },
        quitarBloqueos: async (corredorId, ids) => {
          // Antes de quitar, para que ese rato no quede libre ni un momento.
          for (const c of cubiertos) if (c.por.every((id) => ids.includes(id))) await repo.crearBloqueo(corredorId, c.inicio, c.fin, c.motivo);
          await borrar(corredorId, ids);
        },
      },
    },
    quedaron: () => sigueApartado([...largos.values()], textos(corredor, "•")),
  };
}
