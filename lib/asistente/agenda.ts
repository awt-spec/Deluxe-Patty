import { dosOpcionesPorZona, horariosLibres, visitaCercana, type Intervalo, type ParametrosAgenda } from "../agenda/disponibilidad";
import { conPunto, etiquetaCorta, etiquetaHorario } from "../agenda/formato";
import { crearIdVisita, leerIdVisita } from "../agenda/id-visita";
import type { Cita, DatosAgenda, Mensaje, Propiedad } from "../datos/tipos";
import { fichaPropiedades, type ContextoAgenda } from "./cerebro";
import { datosSinRespaldo, seDijo } from "./texto-seguro";
import { TOPE_REDACTAR_MS, tiempoParaLlamada } from "./plazo";
import type { Contexto } from "./contexto";
import type { Consumo } from "./costo";
import { armarAviso, type PartesAviso } from "../whatsapp/formato";
import { LIMITES_INTERACTIVO, cortar, type MensajeLista } from "../whatsapp/interactivo";

const DIA = 24 * 60 * 60_000;
/** Cuántos horarios libres se le muestran al modelo para elegir. */
const MAX_LIBRES = 60;

export type ResultadoAgenda =
  | { tipo: "propuesto" | "agendado" | "cancelado" | "asistencia_confirmada" | "respondido"; borrador: boolean }
  | { tipo: "escalar"; aviso: string };

export interface EntradaAgenda {
  contactoId: string;
  nombreCliente: string;
  historial: Mensaje[];
  texto: string;
}

/**
 * Coordina una visita: Sonnet decide la acción, el código valida contra la agenda real y arma las
 * fechas. El modelo nunca escribe una fecha que llegue al cliente.
 */
const INTRO_HORARIOS = "Con gusto, tengo estos espacios:";

export async function flujoAgenda(
  ctx: Contexto,
  entrada: EntradaAgenda,
  alConsumir: (c: Consumo) => void,
): Promise<ResultadoAgenda> {
  const { deps, corredor } = ctx;
  const { repo } = deps;
  const zona = corredor.zona_horaria;
  const ahora = deps.ahora?.() ?? new Date();
  const etiqueta = (d: Date) => etiquetaHorario(d, zona);
  // Avisos al corredor: el nombre en la primera línea y el teléfono en la suya (sin nombre guardado: "Un cliente").
  const cliente = entrada.nombreCliente && entrada.nombreCliente !== ctx.telefonoCliente ? entrada.nombreCliente : "Un cliente";
  const aviso = (p: Omit<PartesAviso, "telefono">) => armarAviso({ ...p, telefono: ctx.telefonoCliente });
  const sinHorarios = () =>
    aviso({
      titulo: `${cliente} quiere agendar una visita y no hay horarios libres`,
      porQue: "la agenda no tiene horas libres en los próximos días",
      queHacer: "abre espacio en tu horario o escríbele para coordinar",
    });

  const hasta = new Date(ahora.getTime() + (corredor.horizonte_agenda_dias + 1) * DIA);
  const [datos, citasCliente, propiedades] = await Promise.all([
    repo.datosAgenda(corredor.id, ahora, hasta),
    repo.citasProximasContacto(corredor.id, entrada.contactoId, ahora),
    repo.propiedadesActivas(corredor.id),
  ]);
  // La zona de la casa que quiere ver (si se nota en la conversación) define el traslado desde y hacia
  // las otras visitas del día; así no se agendan dos visitas seguidas en lados opuestos del Valle Central.
  const dicho = entrada.historial.filter(seDijo);
  const probable = propiedadMencionada(propiedades, [...dicho.slice(-6).map((m) => m.contenido ?? ""), entrada.texto]);
  const parametros = (zonaVisita: string | null) => armarParametros(corredor, datos, ahora, zonaVisita);
  let zonaVisita = zonaDe(probable);
  let libres = horariosLibres(parametros(zonaVisita)).slice(0, MAX_LIBRES);
  const dosOpciones = (l: Intervalo[]) => dosOpcionesPorZona(l, datos.citas, zonaVisita, zona);

  if (libres.length === 0 && citasCliente.length === 0) {
    return { tipo: "escalar", aviso: sinHorarios() };
  }

  const idsLibres = new Map(libres.map((l, i) => [`H${i + 1}`, l]));
  const idsCitas = new Map(citasCliente.map((c, i) => [`C${i + 1}`, c]));
  const contexto: ContextoAgenda = {
    libres: [...idsLibres].map(([id, l]) => {
      const junto = visitaCercana(l, datos.citas, zonaVisita, zona);
      return { id, etiqueta: etiqueta(l.inicio) + (junto ? ` (ese día ya hay otra visita cerca, en ${junto})` : "") };
    }),
    citasCliente: [...idsCitas].map(([id, c]) => ({ id, etiqueta: etiqueta(c.inicio), propiedad: c.propiedad_titulo })),
  };

  const op = tiempoParaLlamada(deps.plazo, (deps.ahora?.() ?? new Date()).getTime(), TOPE_REDACTAR_MS);
  const d = await deps.cerebro.agendar(corredor, propiedades, contexto, entrada.historial, entrada.texto, op);
  // Lo que respalda una fecha o un monto del texto del modelo: las fichas, la conversación y las visitas que el cliente
  // ya tiene (armadas por el código). Los horarios libres no: esos solo se ofrecen en la lista que arma el código.
  const fuentes = [
    fichaPropiedades(propiedades),
    entrada.texto,
    ...dicho.map((m) => m.contenido),
    ...contexto.citasCliente.map((c) => c.etiqueta),
  ];
  alConsumir(d.consumo);

  const propiedad = d.propiedadCodigo ? (propiedades.find((p) => p.codigo === d.propiedadCodigo) ?? null) : null;
  // Si al final es otra casa (otra zona), los horarios se recalculan con su traslado y solo valen los
  // que siguen libres.
  if (propiedad && zonaDe(propiedad) !== zonaVisita) {
    zonaVisita = zonaDe(propiedad);
    const validos = new Set(horariosLibres(parametros(zonaVisita)).map((l) => l.inicio.getTime()));
    for (const [id, l] of idsLibres) if (!validos.has(l.inicio.getTime())) idsLibres.delete(id);
    libres = libres.filter((l) => validos.has(l.inicio.getTime()));
  }
  const cita = d.citaId ? (idsCitas.get(d.citaId) ?? null) : null;

  // La casa de las opciones es la que se sabe (o se nota) en la conversación: con ella se calcularon los traslados.
  const proponer = (intro: string, opciones: Intervalo[]) =>
    proponerHorarios(ctx, { intro, opciones, casa: propiedad ?? probable, reemplaza: cita, sinHorarios });
  let resultado: ResultadoAgenda;
  switch (d.accion) {
    case "proponer": {
      const elegidas = d.horarios.map((id) => idsLibres.get(id)).filter((x): x is Intervalo => !!x);
      const opciones = elegidas.length >= 2 ? elegidas.slice(0, 2) : dosOpciones(libres);
      // Los horarios los pone el código debajo de la frase de entrada. Si el modelo metió una fecha, hora o monto en esa
      // frase, se usa la fija: así nunca queda una hora suya junto a las de la agenda.
      const intro = d.mensaje && datosSinRespaldo(d.mensaje, fuentes).length === 0 ? d.mensaje : INTRO_HORARIOS;
      resultado = await proponer(intro, opciones);
      break;
    }

    case "confirmar": {
      const horario = idsLibres.get(d.horarios[0] ?? "");
      if (!horario) {
        resultado = await proponer("Ese horario no lo tengo libre. Le propongo estos:", dosOpciones(libres));
        break;
      }
      resultado = await agendar(ctx, { horario, propiedad, reemplaza: cita, cliente, ahora, contactoId: entrada.contactoId });
      if (resultado.tipo === "escalar") {
        // El horario se ocupó entre el cálculo y la inserción: se proponen otros.
        const otros = libres.filter((l) => l.inicio.getTime() !== horario.inicio.getTime());
        resultado = await proponer("Ese espacio se acaba de ocupar. Le propongo estos:", dosOpciones(otros));
      }
      break;
    }

    case "cancelar": {
      if (!cita) {
        resultado = {
          tipo: "escalar",
          aviso: aviso({ titulo: `${cliente} quiere cancelar una visita`, porQue: "no se identificó cuál", mensaje: entrada.texto, queHacer: "escríbele para confirmar cuál cancela" }),
        };
        break;
      }
      const texto = `${conPunto(`Listo, cancelé su visita del ${etiqueta(cita.inicio)}`)} Si gusta, buscamos otro día.`;
      if (!corredor.respuesta_automatica) {
        resultado = { tipo: "cancelado", borrador: await ctx.responderCliente(texto, "agendar_visita", { tipo: "cancelar_cita", cita_id: cita.id }) };
        break;
      }
      await repo.cambiarEstadoCita(corredor.id, cita.id, "cancelada");
      await ctx.responderCliente(texto, "agendar_visita");
      await ctx.avisarCorredor(
        aviso({ titulo: `Visita cancelada: ${cliente}`, detalles: [`Era: ${etiqueta(cita.inicio)}`, cita.propiedad_titulo && `Casa: ${cita.propiedad_titulo}`] }),
      );
      resultado = { tipo: "cancelado", borrador: false };
      break;
    }

    case "confirmar_asistencia": {
      if (!cita) {
        resultado = {
          tipo: "escalar",
          aviso: aviso({ titulo: `${cliente} escribió sobre una visita`, porQue: "no se identificó cuál", mensaje: entrada.texto, queHacer: "escríbele para aclararlo" }),
        };
        break;
      }
      const texto = conPunto(`¡Perfecto! Te esperamos el ${etiqueta(cita.inicio)}`);
      if (!corredor.respuesta_automatica) {
        resultado = {
          tipo: "asistencia_confirmada",
          borrador: await ctx.responderCliente(texto, "agendar_visita", { tipo: "confirmar_asistencia", cita_id: cita.id }),
        };
        break;
      }
      await repo.cambiarEstadoCita(corredor.id, cita.id, "confirmada");
      await ctx.responderCliente(texto, "agendar_visita");
      resultado = { tipo: "asistencia_confirmada", borrador: false };
      break;
    }

    case "responder": {
      if (!d.mensaje) {
        resultado = {
          tipo: "escalar",
          aviso: aviso({ titulo: `${cliente} escribió sobre una visita`, porQue: `${corredor.nombre_asistente || "la asistente"} no supo qué responder`, mensaje: entrada.texto, queHacer: "escríbele tú" }),
        };
        break;
      }
      resultado = { tipo: "respondido", borrador: await ctx.responderRevisado(d.mensaje, "agendar_visita", fuentes) };
      break;
    }
  }

  if (d.avisarCorredor && resultado.tipo !== "escalar") {
    await ctx.avisarCorredor(aviso({ titulo: `${cliente} preguntó algo que hay que confirmar`, detalles: [`Duda: ${d.avisarCorredor}`], mensaje: entrada.texto }));
  }
  return resultado;
}

function zonaDe(p: Propiedad | null): string | null {
  return p ? (p.zona ?? p.canton ?? null) : null;
}

function armarParametros(corredor: Contexto["corredor"], datos: DatosAgenda, ahora: Date, zonaVisita: string | null): ParametrosAgenda {
  return {
    ahora,
    zona: corredor.zona_horaria,
    horarios: datos.horarios,
    bloqueos: datos.bloqueos,
    citas: datos.citas,
    duracionMin: corredor.duracion_visita_min,
    margenMin: corredor.margen_visitas_min,
    anticipacionHoras: corredor.anticipacion_min_horas,
    horizonteDias: corredor.horizonte_agenda_dias,
    zonaVisita,
    zonaBase: corredor.zona_base ?? null,
  };
}

/** La lista de horarios que se le manda al cliente (hasta 10 filas), o null si no hay entre 1 y 10 opciones. */
export function listaDeHorarios(p: {
  intro: string;
  opciones: Intervalo[];
  casa: Pick<Propiedad, "id" | "titulo" | "zona" | "canton"> | null;
  reemplazaCitaId?: string | null;
  zona: string;
  /** El texto plano de siempre (con "1. … 2. …"): es lo que se guarda y lo que se manda de respaldo. */
  textoPlano: string;
}): MensajeLista | null {
  if (p.opciones.length === 0 || p.opciones.length > LIMITES_INTERACTIVO.filas) return null;
  const donde = p.casa ? cortar([p.casa.titulo, p.casa.zona ?? p.casa.canton].filter(Boolean).join(" · "), LIMITES_INTERACTIVO.descripcionFila) : "";
  return {
    tipo: "lista",
    cuerpo: `${p.intro}\n\n${p.opciones.length > 1 ? "Toque «Ver horarios» y elija el que le quede mejor." : "Toque «Ver horarios» para confirmarlo."}`,
    boton: "Ver horarios",
    secciones: [
      {
        filas: p.opciones.map((o) => ({
          id: crearIdVisita({ propiedadId: p.casa?.id ?? null, inicio: o.inicio, reemplazaCitaId: p.reemplazaCitaId }),
          titulo: etiquetaCorta(o.inicio, p.zona),
          ...(donde ? { descripcion: donde } : {}),
        })),
      },
    ],
    textoAlterno: p.textoPlano,
  };
}

/**
 * Propone horarios al cliente. Con la respuesta automática prendida y de 1 a 10 opciones va como lista de WhatsApp; en
 * piloto en sombra (o sin lista posible) es el texto numerado de siempre, que es lo que el corredor aprueba.
 */
async function proponerHorarios(
  ctx: Contexto,
  p: { intro: string; opciones: Intervalo[]; casa: Propiedad | null; reemplaza: Cita | null; sinHorarios: () => string },
): Promise<ResultadoAgenda> {
  if (p.opciones.length === 0) return { tipo: "escalar", aviso: p.sinHorarios() };
  const zona = ctx.corredor.zona_horaria;
  const lista = p.opciones.map((o, i) => `${i + 1}. ${capitalizar(etiquetaHorario(o.inicio, zona))}`).join("\n");
  const pregunta = p.opciones.length > 1 ? "¿Cuál le queda mejor?" : "¿Le queda bien?";
  const textoPlano = `${p.intro}\n\n${lista}\n\n${pregunta}`;
  const mensaje = listaDeHorarios({ intro: p.intro, opciones: p.opciones, casa: p.casa, reemplazaCitaId: p.reemplaza?.id, zona, textoPlano });
  const borrador = mensaje ? await ctx.responderInteractivo(mensaje, "agendar_visita") : await ctx.responderCliente(textoPlano, "agendar_visita");
  return { tipo: "propuesto", borrador };
}

/**
 * El cliente tocó una fila de la lista de horarios ("vis:…"). Se comprueba que la casa (si trae) sea de este corredor y
 * esté activa o reservada, y que el horario siga libre en la agenda real; entonces se agenda por el mismo camino que
 * usa el modelo (`agendar`: confirmación armada por el código, aviso al corredor y, en piloto en sombra, borrador con la
 * acción de crear la cita). Si ya no está libre se piden otros horarios (otra lista). null: el id no sirve (mal formado,
 * casa de otro corredor o ya no disponible, visita a reemplazar que no es del cliente) y sigue el flujo normal con el texto.
 */
export async function elegirHorarioDeLista(
  ctx: Contexto,
  entrada: { contactoId: string; nombreCliente: string },
  idFila: string,
): Promise<ResultadoAgenda | null> {
  const visita = leerIdVisita(idFila);
  if (!visita) return null;
  const { deps, corredor } = ctx;
  const zona = corredor.zona_horaria;
  const ahora = deps.ahora?.() ?? new Date();
  const hasta = new Date(ahora.getTime() + (corredor.horizonte_agenda_dias + 1) * DIA);
  const [datos, citasCliente, propiedades] = await Promise.all([
    deps.repo.datosAgenda(corredor.id, ahora, hasta),
    deps.repo.citasProximasContacto(corredor.id, entrada.contactoId, ahora),
    deps.repo.propiedadesActivas(corredor.id),
  ]);
  const casa = visita.propiedadId ? (propiedades.find((p) => p.id === visita.propiedadId) ?? null) : null;
  if (visita.propiedadId && !casa) return null;
  const reemplaza = visita.reemplazaCitaId ? (citasCliente.find((c) => c.id === visita.reemplazaCitaId) ?? null) : null;
  if (visita.reemplazaCitaId && !reemplaza) return null;

  const cliente = entrada.nombreCliente && entrada.nombreCliente !== ctx.telefonoCliente ? entrada.nombreCliente : "Un cliente";
  const sinHorarios = () =>
    armarAviso({
      titulo: `${cliente} quiere agendar una visita y no hay horarios libres`,
      porQue: "la agenda no tiene horas libres en los próximos días",
      queHacer: "abre espacio en tu horario o escríbele para coordinar",
      telefono: ctx.telefonoCliente,
    });

  const zonaVisita = zonaDe(casa);
  const libres = horariosLibres(armarParametros(corredor, datos, ahora, zonaVisita));
  const horario = libres.find((l) => l.inicio.getTime() === visita.inicio.getTime());
  const otros = libres.filter((l) => l.inicio.getTime() !== visita.inicio.getTime()).slice(0, MAX_LIBRES);
  const reproponer = (intro: string) =>
    proponerHorarios(ctx, { intro, opciones: dosOpcionesPorZona(otros, datos.citas, zonaVisita, zona), casa, reemplaza, sinHorarios });

  // Un segundo toque (o una lista vieja) sobre una hora que el cliente ya tiene agendada: no es un choque. Si esa visita
  // es de OTRA casa (tocó la misma hora en la lista de otra casa), no se le confirma nada: se le dice cuál visita tiene
  // a esa hora y se le proponen otros horarios para esta casa. La cita trae el título de su casa, no el id (sin título
  // no se sabe: se toma como la misma).
  const yaSuya = citasCliente.find((c) => c.inicio.getTime() === visita.inicio.getTime());
  if (yaSuya) {
    const otraCasa = yaSuya.propiedad_titulo;
    if (casa && otraCasa && otraCasa !== casa.titulo) {
      const tiene = conPunto(`A esa hora ya tiene su visita para ver ${otraCasa}, el ${etiquetaHorario(yaSuya.inicio, zona)}`);
      return reproponer(`${tiene} Para ver ${casa.titulo} le propongo estos:`);
    }
    const borrador = await ctx.responderCliente(conPunto(`Su visita ya quedó agendada para el ${etiquetaHorario(yaSuya.inicio, zona)}`), "agendar_visita");
    return { tipo: "respondido", borrador };
  }

  if (!horario) return reproponer("Ese espacio ya no está libre. Le propongo estos:");
  const r = await agendar(ctx, { horario, propiedad: casa, reemplaza, cliente, ahora, contactoId: entrada.contactoId });
  // Se ocupó entre el cálculo y la inserción: se proponen otros.
  return r.tipo === "escalar" ? reproponer("Ese espacio se acaba de ocupar. Le propongo estos:") : r;
}

/**
 * El cliente tocó "Quiero verla" en una propuesta de casa: se le proponen horarios para ESA casa, igual que si la hubiera
 * pedido escribiendo (traslado por zona, lista de WhatsApp o texto en piloto en sombra). null: la casa no es de este
 * corredor o ya no está activa ni reservada (sigue el flujo normal).
 */
export async function proponerVisitaDeCasa(
  ctx: Contexto,
  entrada: { contactoId: string; nombreCliente: string },
  casaId: string,
): Promise<ResultadoAgenda | null> {
  const { deps, corredor } = ctx;
  const ahora = deps.ahora?.() ?? new Date();
  const hasta = new Date(ahora.getTime() + (corredor.horizonte_agenda_dias + 1) * DIA);
  const [datos, propiedades] = await Promise.all([deps.repo.datosAgenda(corredor.id, ahora, hasta), deps.repo.propiedadesActivas(corredor.id)]);
  const casa = propiedades.find((p) => p.id === casaId) ?? null;
  if (!casa) return null;
  const cliente = entrada.nombreCliente && entrada.nombreCliente !== ctx.telefonoCliente ? entrada.nombreCliente : "Un cliente";
  const sinHorarios = () =>
    armarAviso({
      titulo: `${cliente} quiere ver ${casa.titulo} y no hay horarios libres`,
      porQue: "la agenda no tiene horas libres en los próximos días",
      queHacer: "abre espacio en tu horario o escríbele para coordinar",
      telefono: ctx.telefonoCliente,
    });
  const zonaVisita = zonaDe(casa);
  const libres = horariosLibres(armarParametros(corredor, datos, ahora, zonaVisita)).slice(0, MAX_LIBRES);
  return proponerHorarios(ctx, {
    intro: `Con gusto, coordinemos para ver ${casa.titulo}. Tengo estos espacios:`,
    opciones: dosOpcionesPorZona(libres, datos.citas, zonaVisita, corredor.zona_horaria),
    casa,
    reemplaza: null,
    sinHorarios,
  });
}

async function agendar(
  ctx: Contexto,
  p: {
    horario: Intervalo;
    propiedad: Propiedad | null;
    reemplaza: Cita | null;
    cliente: string;
    ahora: Date;
    contactoId: string;
  },
): Promise<ResultadoAgenda> {
  const { corredor, deps } = ctx;
  const etiqueta = etiquetaHorario(p.horario.inicio, corredor.zona_horaria);
  const recordatorio = p.horario.inicio.getTime() - p.ahora.getTime() > 1.5 * DIA ? " Un día antes le mando un recordatorio." : "";
  const texto =
    `${conPunto(`Listo, quedó agendada su visita${p.propiedad ? ` para ver ${p.propiedad.titulo}` : ""} el ${etiqueta}`)} ` +
    `${corredor.nombre_contacto} le estará esperando.${recordatorio}`;

  if (!corredor.respuesta_automatica) {
    const borrador = await ctx.responderCliente(texto, "agendar_visita", {
      tipo: "crear_cita",
      inicio: p.horario.inicio.toISOString(),
      fin: p.horario.fin.toISOString(),
      propiedad_id: p.propiedad?.id ?? null,
      reemplaza_cita_id: p.reemplaza?.id ?? null,
    });
    return { tipo: "agendado", borrador };
  }

  const id = await deps.repo.crearCita({
    corredor_id: corredor.id,
    contacto_id: p.contactoId,
    conversacion_id: ctx.conversacion.id,
    propiedad_id: p.propiedad?.id ?? null,
    inicio: p.horario.inicio,
    fin: p.horario.fin,
  });
  if (id === null) return { tipo: "escalar", aviso: "horario ocupado" };
  if (p.reemplaza) await deps.repo.cambiarEstadoCita(corredor.id, p.reemplaza.id, "cancelada");

  await ctx.responderCliente(texto, "agendar_visita");
  const antes = p.reemplaza
    ? ` (antes: ${etiquetaHorario(p.reemplaza.inicio, corredor.zona_horaria)})`
    : "";
  await ctx.avisarCorredor(
    armarAviso({
      titulo: `${p.reemplaza ? "Visita reprogramada" : "Nueva visita"}: ${p.cliente}`,
      detalles: [`Cuándo: ${etiqueta}${antes}`, p.propiedad?.titulo && `Casa: ${p.propiedad.titulo}`],
      telefono: ctx.telefonoCliente,
    }),
  );
  return { tipo: "agendado", borrador: false };
}

/** La casa de la que se habla en los últimos mensajes (por código, título o zona), si es una sola. */
export function propiedadMencionada(propiedades: Propiedad[], textos: string[]): Propiedad | null {
  const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const texto = norm(textos.join(" \n "));
  const porCodigo = propiedades.filter((p) => p.codigo && texto.includes(norm(p.codigo)));
  if (porCodigo.length === 1) return porCodigo[0];
  const porTitulo = propiedades.filter((p) => p.titulo && texto.includes(norm(p.titulo)));
  if (porTitulo.length === 1) return porTitulo[0];
  const porZona = propiedades.filter((p) => p.zona && texto.includes(norm(p.zona)));
  return porZona.length === 1 ? porZona[0] : null;
}

function capitalizar(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
