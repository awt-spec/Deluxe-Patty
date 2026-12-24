import type { Cerebro } from "../asistente/cerebro";
import { procesarMensaje } from "../asistente/procesar";
import { mensajeFallaIA, type CausaFallaIA } from "../asistente/falla-ia";
import { seDijo } from "../asistente/texto-seguro";
import type { Repositorio } from "../datos/repositorio";
import type { Corredor, EstadoCita, Propiedad } from "../datos/tipos";
import type { EnviadorWhatsApp } from "../whatsapp/enviar";
import { textoDeInteractivo } from "../whatsapp/interactivo";
import { MAX_MENSAJES_SIMULACION, MAX_TEXTO_SIMULACION, type CitaSimulada, type EstadoSimulacion, type MensajeSimulado, type TurnoSimulado } from "./estado";
import { queUso } from "./uso";

// "Probar la asistente": el corredor le escribe a su asistente como si fuera un cliente. Corre el flujo
// real (Claude, propiedades, horario, correcciones), pero la conversación, las citas y los avisos de la
// prueba viven solo en el estado de la simulación, que guarda el navegador y se manda en cada turno.
// Nada se escribe en mensajes, citas ni conversaciones, nada sale por WhatsApp y no suma al tope de
// mensajes; solo se registra el costo de Claude.

export {
  ESTADO_INICIAL,
  MAX_MENSAJES_SIMULACION,
  MAX_TEXTO_SIMULACION,
  type CitaSimulada,
  type EstadoSimulacion,
  type TurnoSimulado,
} from "./estado";

const PNID = "SIMULADOR";
const CLIENTE = "+50600000000";
const CORREDOR_SIMULADO = "+50600000001";
const CONVERSACION = "simulacion";
const CONTACTO = "cliente-de-prueba";

/**
 * Con quién se prueba cuando no es un cliente nuevo: lo que la asistente ya sabe de él. Se lee en cada turno con la sesión del
 * corredor (`datos.ts`) y no pasa por el navegador. El teléfono de la prueba sigue siendo el de mentira.
 */
export interface ClienteDePrueba {
  nombre: string | null;
  /** Lo último que hablaron, de lo más viejo a lo más nuevo. */
  historial: MensajeSimulado[];
  /** Sus visitas de aquí en adelante, agendadas o confirmadas. */
  citas: Omit<CitaSimulada, "id">[];
}

/** El estado viene del navegador: se valida y se recorta antes de usarlo. */
export function estadoValido(x: unknown): EstadoSimulacion {
  const e = (x ?? {}) as Partial<EstadoSimulacion>;
  const texto = (v: unknown) => String(v ?? "").slice(0, 4000);
  const estados: EstadoCita[] = ["agendada", "confirmada", "cancelada", "realizada", "no_asistio"];
  return {
    mensajes: (Array.isArray(e.mensajes) ? e.mensajes : []).slice(-MAX_MENSAJES_SIMULACION).map((m) => ({
      direccion: m?.direccion === "saliente" ? "saliente" : "entrante",
      autor: m?.direccion === "saliente" ? "asistente" : "cliente",
      contenido: texto(m?.contenido),
      ...(m?.direccion === "saliente" && (m.borrador === "pendiente" || m.borrador === "descartado") ? { borrador: m.borrador } : {}),
    })),
    citas: (Array.isArray(e.citas) ? e.citas : [])
      .slice(-10)
      .filter((c) => c && !Number.isNaN(Date.parse(c.inicio)) && !Number.isNaN(Date.parse(c.fin)))
      .map((c, i) => ({
        id: `sim-cita-${i + 1}`,
        inicio: new Date(c.inicio).toISOString(),
        fin: new Date(c.fin).toISOString(),
        estado: estados.includes(c.estado) ? c.estado : "agendada",
        propiedad_id: typeof c.propiedad_id === "string" ? c.propiedad_id : null,
      })),
    escalada: e.escalada === true,
  };
}

const activa = (c: { estado: EstadoCita }) => c.estado === "agendada" || c.estado === "confirmada";

/** Lo que se le dio a la asistente para contestar este turno. */
interface Leido {
  casas: Propiedad[];
  sabe: { tema: string; respuesta: string }[];
}

function repoSimulado(p: { real: Repositorio; corredor: Corredor; estado: EstadoSimulacion; turno: TurnoSimulado; cliente: ClienteDePrueba | null; leido: Leido }): Repositorio {
  const { real, corredor, estado, turno, cliente, leido } = p;
  const previos = cliente?.historial ?? [];
  const casas = async (corredorId: string) => (leido.casas = await real.propiedadesActivas(corredorId));
  const simulado: Partial<Repositorio> = {
    corredorPorPhoneNumberId: async () => corredor,
    contacto: async () => ({ id: CONTACTO, corredor_id: corredor.id, telefono: CLIENTE, nombre: cliente ? cliente.nombre : "Cliente de prueba" }),
    conversacionActiva: async () => ({
      id: CONVERSACION,
      corredor_id: corredor.id,
      contacto_id: CONTACTO,
      estado: estado.escalada ? "escalada" : "abierta",
      control: "asistente",
    }),
    guardarMensaje: async (m) => {
      const pendiente = m.estado_borrador === "pendiente";
      estado.mensajes.push({ direccion: m.direccion, autor: m.autor, contenido: m.contenido ?? "", ...(pendiente ? { borrador: "pendiente" } : {}) });
      if (pendiente) turno.porRevisar = m.contenido ?? "";
      return `sim-${previos.length + estado.mensajes.length}`;
    },
    // Una respuesta por revisar reemplaza a la anterior. Las de verdad (en el historial del cliente) no se tocan.
    resolverBorrador: async (_c, id, cambios) => {
      const m = estado.mensajes[Number(id.slice("sim-".length)) - 1 - previos.length];
      if (m && cambios.estado_borrador === "descartado") m.borrador = "descartado";
      return !!m;
    },
    actualizarMensaje: async (_c, _id, cambios) => {
      if (cambios.intencion !== undefined) turno.intencion = cambios.intencion ?? null;
    },
    actualizarConversacion: async (_c, _id, cambios) => {
      if (cambios.estado === "escalada") estado.escalada = true;
    },
    historial: async (_c, _conv, limite) =>
      [...previos, ...estado.mensajes]
        .map((m, i) => ({
          id: `sim-${i + 1}`,
          direccion: m.direccion,
          autor: m.autor,
          contenido: m.contenido,
          estado_borrador: m.borrador ?? null,
          created_at: "",
        }))
        .slice(-limite),
    atribuirContacto: async () => false,
    // La prueba no toca el CRM de nadie.
    actualizarPerfilCliente: async () => {},
    // Solo el costo de Claude es real; los mensajes de prueba no cuentan contra el tope de WhatsApp.
    registrarUso: async (corredorId, d) => {
      if (d.llamadasClaude) {
        await real.registrarUso(corredorId, {
          llamadasClaude: d.llamadasClaude,
          tokensEntrada: d.tokensEntrada,
          tokensSalida: d.tokensSalida,
          costoClaudeUsd: d.costoClaudeUsd,
        });
      }
      return { mes: "", mensajes_total: 0, aviso_tope_enviado_at: "simulacion" };
    },
    marcarAvisoTope: async () => false,
    // Los topes de gasto son los reales: las pruebas también gastan.
    presupuestoIA: (corredorId) => real.presupuestoIA(corredorId),
    registrarImagenes: async () => {},
    // El freno por muchos mensajes en una hora es para clientes insistentes; aquí frenan los topes de gasto.
    entrantesDesde: async () => 0,
    propiedadesActivas: casas,
    correccionesRecientes: (corredorId, limite) => real.correccionesRecientes(corredorId, limite),
    conocimientoActivo: async (corredorId, limite) => (leido.sabe = await real.conocimientoActivo(corredorId, limite)),
    // Los avisos "una vez por chat" (topes, archivos que no lee) se muestran siempre en la prueba; no tocan `alertas`.
    reclamarAlerta: async () => true,
    // En la prueba, lo que la asistente no sabe se muestra como aviso; no se anota en su cerebro.
    registrarDuda: async () => {},
    // La agenda real ocupa los horarios; las citas de la prueba también, para que la conversación sea coherente. Las visitas del
    // cliente con quien se prueba salen de `estado.citas`: así, si las cancela aquí, esa hora queda libre aquí.
    datosAgenda: async (corredorId, desde, hasta) => {
      const [datos, enOferta] = await Promise.all([real.datosAgenda(corredorId, desde, hasta), casas(corredorId)]);
      const zonas = new Map(enOferta.map((c) => [c.id, c.zona ?? c.canton ?? null]));
      const suya = (c: { inicio: Date; fin: Date }) => cliente?.citas.some((x) => Date.parse(x.inicio) === c.inicio.getTime() && Date.parse(x.fin) === c.fin.getTime());
      const propias = estado.citas
        .filter(activa)
        .map((c) => ({ inicio: new Date(c.inicio), fin: new Date(c.fin), zona: c.propiedad_id ? (zonas.get(c.propiedad_id) ?? null) : null }));
      return { ...datos, citas: [...datos.citas.filter((c) => !suya(c)), ...propias] };
    },
    citasProximasContacto: async (corredorId, _contacto, desde) => {
      const titulos = new Map((await casas(corredorId)).map((c) => [c.id, c.titulo]));
      return estado.citas
        .filter((c) => activa(c) && new Date(c.inicio) >= desde)
        .map((c) => ({
          id: c.id,
          inicio: new Date(c.inicio),
          fin: new Date(c.fin),
          estado: c.estado,
          propiedad_titulo: c.propiedad_id ? (titulos.get(c.propiedad_id) ?? null) : null,
        }));
    },
    crearCita: async (cita) => {
      const choca = estado.citas.some((c) => activa(c) && new Date(c.inicio) < cita.fin && cita.inicio < new Date(c.fin));
      if (choca) return null;
      const id = `sim-cita-${estado.citas.length + 1}`;
      estado.citas.push({
        id,
        inicio: cita.inicio.toISOString(),
        fin: cita.fin.toISOString(),
        estado: "agendada",
        propiedad_id: cita.propiedad_id,
      });
      return id;
    },
    cambiarEstadoCita: async (_c, id, nuevo) => {
      const c = estado.citas.find((x) => x.id === id && activa(x));
      if (c) c.estado = nuevo;
      return !!c;
    },
  };
  // Cualquier otra operación del repositorio sería un error del simulador: se corta en vez de tocar la base.
  return new Proxy(simulado as Repositorio, {
    get(destino, nombre: string) {
      const f = destino[nombre as keyof Repositorio];
      if (f) return f;
      return () => Promise.reject(new Error(`simulador: ${nombre} no está permitido`));
    },
  });
}

export async function simularTurno(p: {
  real: Repositorio;
  cerebro: Cerebro;
  corredor: Corredor;
  estado: EstadoSimulacion;
  texto: string;
  /** El cliente tocó un horario de la lista: su id. */
  opcion?: string | null;
  cliente?: ClienteDePrueba | null;
  ahora: Date;
  /** Registro real para las fallas de configuración de la IA (alerta a soporte); el resto queda en la prueba. */
  alertar?: (evento: string, datos: Record<string, unknown>) => void;
}): Promise<{ turno: TurnoSimulado; estado: EstadoSimulacion }> {
  const estado = structuredClone(p.estado);
  const cliente = p.cliente ?? null;
  if (cliente && estado.mensajes.length === 0) estado.citas = cliente.citas.map((c, i) => ({ ...c, id: `sim-cita-${i + 1}` }));
  const antes = [...(cliente?.historial ?? []), ...estado.mensajes].filter((m) => seDijo({ estado_borrador: m.borrador ?? null })).map((m) => m.contenido);
  const turno: TurnoSimulado = { respuestas: [], porRevisar: null, fotos: [], opciones: [], avisos: [], intencion: null, resultado: "", accionAgenda: null, uso: null, error: false };
  const corredor: Corredor = {
    ...p.corredor,
    whatsapp_phone_number_id: PNID,
    whatsapp_corredor: CORREDOR_SIMULADO,
    // En la prueba se ve lo que la asistente diría, aunque en vivo esté en piloto en sombra.
    respuesta_automatica: true,
    // Y también en la demo: aquí nada sale por WhatsApp, y sin esto se callaba al pasarle un chat al corredor.
    activo: true,
  };
  let n = 0;
  const whatsapp: EnviadorWhatsApp = {
    texto: async (_p, para, cuerpo) => {
      if (para === CLIENTE) turno.respuestas.push(cuerpo);
      return `sim.${++n}`;
    },
    interactivo: async (_p, para, mensaje) => {
      if (para === CLIENTE) {
        turno.respuestas.push(textoDeInteractivo(mensaje));
        const filas = mensaje.tipo === "lista" ? mensaje.secciones.flatMap((s) => s.filas) : mensaje.botones.map((b) => ({ ...b, descripcion: undefined }));
        turno.opciones.push(...filas.map((f) => ({ id: f.id, titulo: f.titulo, detalle: f.descripcion ?? null })));
      }
      return `sim.${++n}`;
    },
    imagen: async (_p, para, url, pie) => {
      if (para === CLIENTE) turno.fotos.push({ url, pie });
      return `sim.${++n}`;
    },
    documento: async () => `sim.${++n}`,
    plantilla: async (_p, para, _nombre, parametros) => {
      if (para === CORREDOR_SIMULADO) turno.avisos.push(parametros.join(" "));
      return `sim.${++n}`;
    },
  };
  const leido: Leido = { casas: [], sabe: [] };
  const texto = p.texto.slice(0, MAX_TEXTO_SIMULACION);
  const r = await procesarMensaje(
    {
      repo: repoSimulado({ real: p.real, corredor, estado, turno, cliente, leido }),
      cerebro: p.cerebro,
      whatsapp,
      plantillaAviso: "simulacion",
      plantillaRecordatorio: "simulacion",
      ahora: () => p.ahora,
      registrar: (evento, datos) => {
        if (evento.startsWith("error_")) turno.error = true;
        if (evento === "error_asistente" && typeof datos.causa === "string") {
          turno.motivoError = mensajeFallaIA(datos.causa as CausaFallaIA, p.corredor.nombre_asistente);
        }
        // Lo que no se arregla reintentando (llave, saldo, modelo) le llega a soporte también desde la prueba.
        if (evento === "error_ia_config") p.alertar?.(evento, datos);
      },
    },
    {
      phoneNumberId: PNID,
      waMessageId: `sim.entrante.${Date.now()}.${Math.random()}`,
      telefono: CLIENTE,
      nombrePerfil: cliente ? null : "Cliente de prueba",
      tipo: "texto",
      texto,
      ...(p.opcion ? { respuesta: { id: p.opcion, titulo: texto } } : {}),
      timestamp: p.ahora,
    },
  );
  turno.resultado = r.tipo;
  turno.accionAgenda = "accion" in r && r.tipo === "agenda" ? r.accion : null;
  const dicho = [...turno.respuestas, turno.porRevisar ?? ""].join("\n").trim();
  if (dicho && !turno.error) {
    turno.uso = queUso({ respuesta: dicho, pregunta: texto, antes, casas: leido.casas, sabe: leido.sabe, accionAgenda: turno.accionAgenda, teLoPaso: r.tipo === "escalado" });
  }
  return { turno, estado };
}
