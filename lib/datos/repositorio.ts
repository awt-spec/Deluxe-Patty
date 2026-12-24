import { telefonoE164 } from "../whatsapp/telefono";
import { ocupadoEnGoogle } from "../google/calendario";
import { errorSeguro } from "../monitoreo/errores";
import { reportarFalla } from "../monitoreo/fallas";
import { conexionDe } from "../google/conexion";
import { telefonoBonito, type Busca, type Etapa } from "../crm/perfil";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PresupuestoIA,
  AnuncioPorVencer,
  AnuncioSinVencimiento,
  BorradorPendiente,
  ConversacionConContacto,
  Correccion,
  Cita,
  CitaCalendario,
  CitaParaRecordar,
  Contacto,
  DatosAgenda,
  DatosPlan,
  EstadoCita,
  NuevaCita,
  Conversacion,
  Corredor,
  Mensaje,
  NuevoMensaje,
  Propiedad,
  Foto,
  PropiedadConFotos,
  UsoDelta,
  UsoMensual,
  Conocimiento,
} from "./tipos";
import { ErrorDatos } from "../monitoreo/errores";
import type { TipoActividad } from "../crm/actividades";
import { comoSeCerro } from "../anuncios/casa-cerrada";
import { ofertasEnPie, type ClienteQueOfrece } from "../panel/negocio-patty";
import { llegadasPorEnlace, quienEscribio } from "../anuncios/llegadas";
import type { AnuncioReporte } from "../anuncios/reporte";
import { losSinContestar } from "./sin-contestar";
import { todas } from "./todas";

// Acceso a datos del backend. Corre con service_role (sin RLS): cada consulta filtra por corredor_id.
export interface Repositorio {
  corredorPorPhoneNumberId(phoneNumberId: string): Promise<Corredor | null>;
  contacto(corredorId: string, telefono: string, nombrePerfil: string | null): Promise<Contacto>;
  conversacionActiva(corredorId: string, contactoId: string): Promise<Conversacion>;
  /** Devuelve null si el wa_message_id ya estaba guardado (Meta reintentó el webhook). */
  guardarMensaje(mensaje: NuevoMensaje): Promise<string | null>;
  actualizarMensaje(
    corredorId: string,
    id: string,
    /** `created_at`: al enviar un borrador aprobado, la hora del envío (la que ve el corredor en el chat). */
    cambios: Partial<Pick<NuevoMensaje, "wa_message_id" | "estado_entrega" | "intencion" | "contenido">> & { created_at?: string },
  ): Promise<void>;
  actualizarConversacion(
    corredorId: string,
    id: string,
    cambios: Partial<{
      estado: Conversacion["estado"];
      control: Conversacion["control"];
      ultimo_mensaje_cliente_at: string;
    }>,
  ): Promise<void>;
  historial(corredorId: string, conversacionId: string, limite: number): Promise<Mensaje[]>;
  propiedadesActivas(corredorId: string): Promise<Propiedad[]>;
  registrarUso(corredorId: string, delta: UsoDelta): Promise<UsoMensual>;
  /** Gasto de IA (Claude + imágenes) de hoy y del mes, con los topes que le tocan al corredor. */
  presupuestoIA(corredorId: string): Promise<PresupuestoIA>;
  /** Suma imágenes generadas o editadas con OpenAI y su costo (día y mes). */
  registrarImagenes(corredorId: string, cantidad: number, costoUsd: number): Promise<void>;
  /** Suma segundos de audio transcritos (OpenAI) y su costo (día y mes). */
  registrarAudio(corredorId: string, segundos: number, costoUsd: number): Promise<void>;
  /** Mensajes del cliente en una conversación desde un momento (para frenar ráfagas). */
  entrantesDesde(corredorId: string, conversacionId: string, desde: Date): Promise<number>;
  /** Marca el aviso de tope del mes. true solo para la llamada que lo marcó (evita avisos dobles). */
  marcarAvisoTope(corredorId: string, mes: string): Promise<boolean>;
  /**
   * Pone el estado de entrega que avisa Meta sin retroceder nunca (enviado < entregado < leído; "fallido" solo si no
   * llegó). true si encontró el mensaje en un estado que lo admite (o ya en ese mismo estado).
   */
  actualizarEstadoEntrega(corredorId: string, waMessageId: string, estado: NonNullable<NuevoMensaje["estado_entrega"]>): Promise<boolean>;
  /** Mensaje saliente por su wamid, con el contacto de su conversación (para avisar qué no le llegó a quién). */
  mensajePorWaId?(corredorId: string, waMessageId: string): Promise<MensajeEnviado | null>;
  /** Conversaciones abiertas cuyo último mensaje es del cliente y quedó sin respuesta entre `desde` y `hasta`. */
  sinRespuesta?(corredorId: string, desde: Date, hasta: Date): Promise<{ conversacion_id: string; nombre: string | null; telefono: string }[]>;

  // Agenda
  datosAgenda(corredorId: string, desde: Date, hasta: Date): Promise<DatosAgenda>;
  /** Aparta un rato de la agenda (la asistente no ofrece esas horas). */
  crearBloqueo(corredorId: string, inicio: Date, fin: Date, motivo: string | null): Promise<void>;
  /** Tiempo apartado (solo el de la base, no lo ocupado en Google) que toca ese rango, con su id. */
  bloqueosEntre?(corredorId: string, desde: Date, hasta: Date): Promise<{ id: string; inicio: Date; fin: Date; motivo: string | null }[]>;
  /** Quita tiempo apartado del corredor ("quita lo del viernes"). */
  quitarBloqueos?(corredorId: string, ids: string[]): Promise<void>;
  citasProximasContacto(corredorId: string, contactoId: string, desde: Date): Promise<Cita[]>;
  /** Devuelve null si el horario ya está tomado (restricción citas_sin_choques). */
  crearCita(cita: NuevaCita): Promise<string | null>;
  /** Cambia el estado solo si la cita está activa. true si cambió. */
  cambiarEstadoCita(corredorId: string, citaId: string, estado: EstadoCita): Promise<boolean>;
  citasParaRecordar(desde: Date, hasta: Date): Promise<CitaParaRecordar[]>;
  /** Marca el recordatorio. true solo para la llamada que lo marcó (evita recordatorios dobles). */
  marcarRecordatorio(corredorId: string, citaId: string): Promise<boolean>;
  /** Quita la marca del recordatorio (el envío falló por algo pasajero): la próxima corrida lo vuelve a intentar. */
  desmarcarRecordatorio?(corredorId: string, citaId: string): Promise<void>;
  calendarioPorToken(token: string, desde: Date): Promise<{ nombre: string; citas: CitaCalendario[] } | null>;

  // Asistente Base
  /** Contacto del propio corredor (es_corredor = true), para su conversación con la asistente. */
  contactoCorredor(corredorId: string, telefono: string): Promise<Contacto>;
  /** Último mensaje que el contacto le escribió a la asistente (ventana de 24 horas). */
  ultimoMensajeDe(corredorId: string, contactoId: string): Promise<Date | null>;
  corredoresActivos(): Promise<Corredor[]>;
  /** Plan del día: citas de hoy, de ayer sin resultado y de mañana, prospectos de las 24 horas previas a `ahora`, pendientes, seguimientos, clientes que no contestan, dinero y dueños. */
  datosPlan(
    corredorId: string,
    ahora: Date,
    hoy: { desde: Date; hasta: Date },
    manana: { desde: Date; hasta: Date },
    /** El día local de ayer (con la zona del corredor). Sin él, las 24 horas antes de `hoy.desde`. */
    ayerLocal?: { desde: Date; hasta: Date },
  ): Promise<DatosPlan>;
  /** Guarda el plan del día. false si ya había uno para esa fecha. */
  guardarPlan(corredorId: string, fecha: string, contenido: string): Promise<boolean>;
  /** Plan del día generado y todavía no entregado. */
  planPendiente(corredorId: string, fecha: string): Promise<string | null>;
  marcarPlanEnviado(corredorId: string, fecha: string): Promise<void>;

  // Anuncios de Encuentra24
  /** Enlaza un contacto sin origen al anuncio con esa referencia. true si lo enlazó. */
  atribuirContacto(corredorId: string, contactoId: string, referencia: string): Promise<boolean>;
  /** CRM: lo que busca el cliente y su etapa, según lo que dijo en el chat. */
  actualizarPerfilCliente(corredorId: string, contactoId: string, cambios: { busca?: Busca; etapa?: Etapa; soloDesde?: Etapa[] }): Promise<void>;
  propiedadPorCodigo(corredorId: string, codigo: string): Promise<PropiedadConFotos | null>;
  /** Crea o reescribe el borrador de anuncio de la propiedad; devuelve su referencia. */
  guardarBorradorAnuncio(
    corredorId: string,
    propiedadId: string,
    titulo: string,
    texto: Record<string, unknown>,
  ): Promise<string>;
  /** Anuncios no eliminados, con contactos atribuidos desde `desde` y en total. */
  reporteAnuncios(corredorId: string, desde: Date): Promise<AnuncioReporte[]>;
  /** Anuncios activos que vencen entre las dos fechas (YYYY-MM-DD) y aún no tienen aviso, menos los de casas ya vendidas o alquiladas. */
  anunciosPorVencer(corredorId: string, desde: string, hasta: string): Promise<AnuncioPorVencer[]>;
  /** Marca el aviso de vencimiento; devuelve los ids que esta llamada marcó. */
  marcarAvisoVencimiento(corredorId: string, ids: string[]): Promise<string[]>;
  /** Anuncios activos con fecha de publicación pero sin fecha de vencimiento (para ponérsela). */
  anunciosSinVencimiento(corredorId: string): Promise<AnuncioSinVencimiento[]>;
  /** Pone la fecha de vencimiento solo si sigue vacía. */
  fijarVencimiento(corredorId: string, anuncioId: string, venceEn: string): Promise<void>;
  /** Pasa a vencido los anuncios activos cuya fecha ya quedó antes de `hoy`; devuelve cuántos. */
  marcarVencidos(corredorId: string, hoy: string): Promise<number>;

  // Envíos que esperan a que el corredor abra la ventana de 24 horas
  guardarEnvioPendiente(corredorId: string, tipo: "lista_duenos", contenido: string): Promise<void>;
  enviosPendientes(corredorId: string): Promise<{ id: string; contenido: string }[]>;
  /** true solo para la llamada que lo marcó (evita entregarlo dos veces). */
  marcarEnvioEntregado(corredorId: string, id: string): Promise<boolean>;

  // Fotos
  /** Sube un archivo a un bucket público ("fotos" o "fichas") y devuelve su URL. */
  subirArchivo(corredorId: string, bucket: "fotos" | "fichas", ruta: string, datos: Buffer, tipo: string): Promise<string>;
  guardarFotos(corredorId: string, propiedadId: string, fotos: Foto[]): Promise<void>;
  /**
   * Relee las fotos de la propiedad y guarda el resultado de `aplicar` sobre ellas. Para lo que tarda
   * (IA): así no se pisan fotos que el corredor subió, ordenó o quitó mientras tanto.
   */
  fusionarFotos(corredorId: string, propiedadId: string, aplicar: (fotos: Foto[]) => Foto[]): Promise<void>;
  registrarFotosMejoradas(corredorId: string, cantidad: number): Promise<void>;

  // Panel: piloto en sombra y toma de control
  borrador(corredorId: string, mensajeId: string): Promise<BorradorPendiente | null>;
  /**
   * Cambia un borrador que sigue pendiente (o, con `desde`, en ese estado). true solo si lo cambió:
   * dos toques seguidos no lo envían dos veces.
   */
  resolverBorrador(
    corredorId: string,
    mensajeId: string,
    cambios: Partial<Pick<NuevoMensaje, "estado_borrador" | "contenido" | "wa_message_id" | "estado_entrega" | "accion">>,
    desde?: NonNullable<NuevoMensaje["estado_borrador"]>,
  ): Promise<boolean>;
  guardarCorreccion(corredorId: string, mensajeId: string, original: string, corregido: string): Promise<void>;
  correccionesRecientes(corredorId: string, limite: number): Promise<Correccion[]>;
  /** Segundo cerebro: lo que el corredor le enseñó a la asistente. */
  conocimientoActivo(corredorId: string, limite: number): Promise<Conocimiento[]>;
  /**
   * Algo que la asistente no supo contestar: queda para que el corredor lo responda una vez.
   * conversacionId null: la duda no viene de un chat real (por ejemplo, de "Probar la asistente").
   */
  registrarDuda(corredorId: string, tema: string, conversacionId: string | null): Promise<void>;
  conversacionConContacto(corredorId: string, conversacionId: string): Promise<ConversacionConContacto | null>;

  // Seguimiento de visitas (lib/agenda/seguimiento-visitas.ts): "¿Cómo te fue en la visita…?" y su respuesta.
  /** Visitas agendadas o confirmadas del corredor que terminaron entre `desde` y `hasta`, la más reciente primero. */
  citasTerminadas(corredorId: string, desde: Date, hasta: Date): Promise<CitaTerminada[]>;
  /** `reclamar_alerta`: true si la clave no existía o su ventana ya pasó (atómico en la base). */
  reclamarAlerta(clave: string, minutos: number): Promise<boolean>;
  /** Cuándo se reclamó cada clave; solo vienen las que existen. */
  alertasReclamadas(claves: string[]): Promise<Map<string, Date>>;
  /** Anota en la Historia del cliente (`actividades`); la base reinicia `ultima_actividad_at`. */
  anotarActividad(corredorId: string, contactoId: string, tipo: TipoActividad, texto: string, autor: "corredor" | "asistente"): Promise<void>;
  /** Le pone recordatorio al cliente solo si no tenía otro. true si lo puso. */
  ponerSeguimiento(corredorId: string, contactoId: string, fecha: string, nota: string): Promise<boolean>;
}

/** Mensaje enviado con su contacto (avisos de "no le llegó"). */
export interface MensajeEnviado {
  id: string;
  conversacion_id: string;
  contenido: string | null;
  telefono: string;
  nombre: string | null;
  es_corredor: boolean;
}

/** Visita que ya terminó y sigue sin resultado (agendada o confirmada). */
export interface CitaTerminada {
  id: string;
  contacto_id: string;
  inicio: Date;
  fin: Date;
  cliente: string | null;
  propiedad: string | null;
}

const UNICA_VIOLADA = "23505";
const EXCLUSION_VIOLADA = "23P01";
const CITA_ACTIVA = ["agendada", "confirmada"];

// Las relaciones embebidas de PostgREST llegan como objeto (muchos a uno).
/** El celular del corredor en E.164 aunque se haya guardado como "7000-0000": si no, Meta rechaza cada aviso. */
function conCelularNormalizado(c: Corredor): Corredor {
  return c.whatsapp_corredor ? { ...c, whatsapp_corredor: telefonoE164(c.whatsapp_corredor) } : c;
}

type Embebido<T> = T | T[] | null;
function uno<T>(v: Embebido<T>): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

function verificar(error: { message: string; code?: string } | null, que: string): void {
  if (error) throw new ErrorDatos(que, error.code, error.message);
}

export const COLUMNAS_CORREDOR =
  "id, slug, nombre, nombre_contacto, whatsapp_numero, whatsapp_phone_number_id, whatsapp_corredor, zona_horaria, tono, reglas_escalamiento, tope_mensajes_mes, aviso_mensajes_mes, respuesta_automatica, duracion_visita_min, margen_visitas_min, anticipacion_min_horas, horizonte_agenda_dias, hora_plan_dia, marca, activo, zona_base, nombre_asistente, comision_pct, tope_ia_dia_usd, tope_ia_mes_usd, imagenes_activas";

type EstadoEntrega = NonNullable<NuevoMensaje["estado_entrega"]>;

/** Desde qué estados se puede pasar a cada uno (incluido el mismo, que no cambia nada). Nunca hacia atrás. */
export const ESTADOS_PREVIOS: Record<EstadoEntrega, (EstadoEntrega | null)[]> = {
  enviado: [null, "enviado"],
  entregado: [null, "enviado", "entregado", "fallido"],
  leido: [null, "enviado", "entregado", "leido", "fallido"],
  fallido: [null, "enviado", "fallido"],
};

/** Filtro de PostgREST para `.or()`: "estado_entrega.is.null,estado_entrega.in.(enviado,entregado)". */
export function filtroEstadoAnterior(estado: EstadoEntrega): string {
  const previos = ESTADOS_PREVIOS[estado];
  const conValor = previos.filter((e): e is EstadoEntrega => e !== null);
  return [previos.includes(null) ? "estado_entrega.is.null" : null, conValor.length ? `estado_entrega.in.(${conValor.join(",")})` : null]
    .filter(Boolean)
    .join(",");
}

export function crearRepositorioSupabase(db: SupabaseClient): Repositorio {
  return {
    async corredorPorPhoneNumberId(phoneNumberId) {
      const { data, error } = await db
        .from("corredores")
        .select(COLUMNAS_CORREDOR)
        .eq("whatsapp_phone_number_id", phoneNumberId)
        .eq("activo", true)
        .maybeSingle();
      verificar(error, "corredorPorPhoneNumberId");
      return data ? conCelularNormalizado(data as Corredor) : null;
    },

    async contacto(corredorId, telefono, nombrePerfil) {
      const { error } = await db
        .from("contactos")
        .upsert(
          { corredor_id: corredorId, telefono, nombre: nombrePerfil, origen: "whatsapp" },
          { onConflict: "corredor_id,telefono", ignoreDuplicates: true },
        );
      verificar(error, "contacto (insertar)");
      const { data, error: e2 } = await db
        .from("contactos")
        .select("id, corredor_id, telefono, nombre, etapa, busca")
        .eq("corredor_id", corredorId)
        .eq("telefono", telefono)
        .single();
      verificar(e2, "contacto (leer)");
      return data as Contacto;
    },

    async conversacionActiva(corredorId, contactoId) {
      const buscar = async () => {
        const { data, error } = await db
          .from("conversaciones")
          .select("id, corredor_id, contacto_id, estado, control")
          .eq("corredor_id", corredorId)
          .eq("contacto_id", contactoId)
          .neq("estado", "cerrada")
          .maybeSingle();
        verificar(error, "conversacionActiva (leer)");
        return data as Conversacion | null;
      };
      const existente = await buscar();
      if (existente) return existente;
      // Archivado y volvió a escribir: se reabre su chat y lo atiende la asistente, como uno nuevo. Crear otro le partiría la historia en dos.
      const { data: archivada, error: errorArchivada } = await db
        .from("conversaciones")
        .select("id")
        .eq("corredor_id", corredorId)
        .eq("contacto_id", contactoId)
        .eq("estado", "cerrada")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      verificar(errorArchivada, "conversacionActiva (archivada)");
      const abrir = archivada
        ? db.from("conversaciones").update({ estado: "abierta", control: "asistente" }).eq("corredor_id", corredorId).eq("id", archivada.id)
        : db.from("conversaciones").insert({ corredor_id: corredorId, contacto_id: contactoId });
      const { data, error } = await abrir.select("id, corredor_id, contacto_id, estado, control").single();
      if (error?.code === UNICA_VIOLADA) {
        const otra = await buscar();
        if (otra) return otra;
      }
      verificar(error, "conversacionActiva (crear)");
      return data as Conversacion;
    },

    async guardarMensaje(mensaje) {
      const { data, error } = await db.from("mensajes").insert(mensaje).select("id").single();
      if (error?.code === UNICA_VIOLADA) return null;
      verificar(error, "guardarMensaje");
      return (data as { id: string }).id;
    },

    async actualizarMensaje(corredorId, id, cambios) {
      const { error } = await db.from("mensajes").update(cambios).eq("corredor_id", corredorId).eq("id", id);
      verificar(error, "actualizarMensaje");
    },

    async actualizarConversacion(corredorId, id, cambios) {
      const { error } = await db
        .from("conversaciones")
        .update(cambios)
        .eq("corredor_id", corredorId)
        .eq("id", id);
      verificar(error, "actualizarConversacion");
    },

    async historial(corredorId, conversacionId, limite) {
      const { data, error } = await db
        .from("mensajes")
        .select("id, direccion, autor, contenido, estado_borrador, created_at")
        .eq("corredor_id", corredorId)
        .eq("conversacion_id", conversacionId)
        .order("created_at", { ascending: false })
        .limit(limite);
      verificar(error, "historial");
      return ((data ?? []) as Mensaje[]).reverse();
    },

    async propiedadesActivas(corredorId) {
      const { data, error } = await db
        .from("propiedades")
        .select(
          "id, codigo, titulo, tipo, operacion, precio, moneda, provincia, canton, distrito, zona, habitaciones, banos, m2_construccion, m2_terreno, descripcion, amenidades, url_e24, estado, fotos",
        )
        .eq("corredor_id", corredorId)
        .in("estado", ["activa", "reservada"])
        .order("codigo");
      verificar(error, "propiedadesActivas");
      return (data ?? []) as Propiedad[];
    },

    async registrarUso(corredorId, d) {
      const { data, error } = await db.rpc("registrar_uso", {
        p_corredor_id: corredorId,
        p_mensajes_entrantes: d.mensajesEntrantes ?? 0,
        p_mensajes_salientes: d.mensajesSalientes ?? 0,
        p_llamadas_claude: d.llamadasClaude ?? 0,
        p_tokens_entrada: d.tokensEntrada ?? 0,
        p_tokens_salida: d.tokensSalida ?? 0,
        p_costo_claude_usd: d.costoClaudeUsd ?? 0,
        p_costo_whatsapp_usd: 0,
      });
      verificar(error, "registrarUso");
      return data as UsoMensual;
    },

    async presupuestoIA(corredorId) {
      const { data, error } = await db.rpc("presupuesto_ia", { p_corredor_id: corredorId });
      verificar(error, "presupuestoIA");
      const fila = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
      return {
        gastoDia: Number(fila?.gasto_dia ?? 0),
        gastoMes: Number(fila?.gasto_mes ?? 0),
        topeDia: Number(fila?.tope_dia ?? 10),
        topeMes: Number(fila?.tope_mes ?? 150),
      };
    },

    async registrarImagenes(corredorId, cantidad, costoUsd) {
      const { error } = await db.rpc("registrar_imagenes", { p_corredor_id: corredorId, p_cantidad: cantidad, p_costo_usd: costoUsd });
      verificar(error, "registrarImagenes");
    },

    async registrarAudio(corredorId, segundos, costoUsd) {
      const { error } = await db.rpc("registrar_audio", { p_corredor_id: corredorId, p_segundos: Math.round(segundos), p_costo_usd: costoUsd });
      verificar(error, "registrarAudio");
    },

    async entrantesDesde(corredorId, conversacionId, desde) {
      const { count, error } = await db
        .from("mensajes")
        .select("id", { count: "exact", head: true })
        .eq("corredor_id", corredorId)
        .eq("conversacion_id", conversacionId)
        .eq("direccion", "entrante")
        .gte("created_at", desde.toISOString());
      verificar(error, "entrantesDesde");
      return count ?? 0;
    },

    async marcarAvisoTope(corredorId, mes) {
      const { data, error } = await db
        .from("uso_mensual")
        .update({ aviso_tope_enviado_at: new Date().toISOString() })
        .eq("corredor_id", corredorId)
        .eq("mes", mes)
        .is("aviso_tope_enviado_at", null)
        .select("mes");
      verificar(error, "marcarAvisoTope");
      return (data ?? []).length > 0;
    },

    async actualizarEstadoEntrega(corredorId, waMessageId, estado) {
      // La condición va en la propia consulta (un solo UPDATE): Meta manda los avisos fuera de orden y un "entregado"
      // tardío no puede borrar el "leído".
      const { data, error } = await db
        .from("mensajes")
        .update({ estado_entrega: estado })
        .eq("corredor_id", corredorId)
        .eq("wa_message_id", waMessageId)
        .or(filtroEstadoAnterior(estado))
        .select("id");
      verificar(error, "actualizarEstadoEntrega");
      return (data ?? []).length > 0;
    },

    async mensajePorWaId(corredorId, waMessageId) {
      const { data, error } = await db
        .from("mensajes")
        .select("id, conversacion_id, contenido, direccion, conversaciones!inner(contactos!inner(telefono, nombre, es_corredor))")
        .eq("corredor_id", corredorId)
        .eq("wa_message_id", waMessageId)
        .eq("conversaciones.corredor_id", corredorId)
        .maybeSingle();
      verificar(error, "mensajePorWaId");
      if (!data || data.direccion !== "saliente") return null;
      const conv = uno(data.conversaciones as Embebido<{ contactos: Embebido<{ telefono: string; nombre: string | null; es_corredor: boolean }> }>);
      const contacto = conv ? uno(conv.contactos) : null;
      if (!contacto) return null;
      return {
        id: data.id as string,
        conversacion_id: data.conversacion_id as string,
        contenido: (data.contenido as string | null) ?? null,
        telefono: contacto.telefono,
        nombre: contacto.nombre ?? null,
        es_corredor: contacto.es_corredor === true,
      };
    },

    async sinRespuesta(corredorId, desde, hasta) {
      const { data, error } = await db
        .from("conversaciones")
        .select("id, contactos!inner(telefono, nombre, es_corredor)")
        .eq("corredor_id", corredorId)
        .eq("estado", "abierta")
        .eq("control", "asistente")
        .eq("contactos.es_corredor", false)
        .gte("ultimo_mensaje_cliente_at", desde.toISOString())
        .lte("ultimo_mensaje_cliente_at", hasta.toISOString())
        .limit(50);
      verificar(error, "sinRespuesta (conversaciones)");
      const fuera: { conversacion_id: string; nombre: string | null; telefono: string }[] = [];
      for (const c of data ?? []) {
        const { data: ultimo, error: e2 } = await db
          .from("mensajes")
          .select("direccion")
          .eq("corredor_id", corredorId)
          .eq("conversacion_id", c.id as string)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        verificar(e2, "sinRespuesta (mensajes)");
        const contacto = uno(c.contactos as Embebido<{ telefono: string; nombre: string | null }>);
        if (ultimo?.direccion === "entrante" && contacto) fuera.push({ conversacion_id: c.id as string, nombre: contacto.nombre ?? null, telefono: contacto.telefono });
      }
      return fuera;
    },

    async datosAgenda(corredorId, desde, hasta) {
      const [horarios, bloqueos, citas] = await Promise.all([
        db.from("horarios_visitas").select("dia_semana, hora_inicio, hora_fin").eq("corredor_id", corredorId),
        db
          .from("bloqueos_agenda")
          .select("inicio, fin")
          .eq("corredor_id", corredorId)
          .lt("inicio", hasta.toISOString())
          .gt("fin", desde.toISOString()),
        db
          .from("citas")
          .select("inicio, fin, propiedades(zona, canton)")
          .eq("corredor_id", corredorId)
          .in("estado", CITA_ACTIVA)
          .lt("inicio", hasta.toISOString())
          .gt("fin", desde.toISOString()),
      ]);
      verificar(horarios.error, "datosAgenda (horarios)");
      verificar(bloqueos.error, "datosAgenda (bloqueos)");
      verificar(citas.error, "datosAgenda (citas)");
      // Lo que el corredor ya tiene ocupado en su Google Calendar (si lo conectó) también bloquea.
      const google = await conexionDe(db, corredorId).catch((e) => {
        reportarFalla("error_google_conexion", { corredorId, error: errorSeguro(e) });
        return null;
      });
      const ocupadoGoogle = google ? await ocupadoEnGoogle(google, desde, hasta, db) : [];
      const fechas = (filas: { inicio: string; fin: string }[] | null) =>
        (filas ?? []).map((f) => ({ inicio: new Date(f.inicio), fin: new Date(f.fin) }));
      return {
        horarios: horarios.data ?? [],
        bloqueos: [...fechas(bloqueos.data), ...ocupadoGoogle],
        // Cada cita con la zona de su propiedad, para calcular el traslado a la siguiente visita.
        citas: (citas.data ?? []).map((f) => {
          const p = (Array.isArray(f.propiedades) ? f.propiedades[0] : f.propiedades) as { zona: string | null; canton: string | null } | null;
          return { inicio: new Date(f.inicio), fin: new Date(f.fin), zona: p?.zona ?? p?.canton ?? null };
        }),
      };
    },

    async crearBloqueo(corredorId, inicio, fin, motivo) {
      const { error } = await db
        .from("bloqueos_agenda")
        .insert({ corredor_id: corredorId, inicio: inicio.toISOString(), fin: fin.toISOString(), motivo });
      verificar(error, "crearBloqueo");
    },

    async bloqueosEntre(corredorId, desde, hasta) {
      const { data, error } = await db
        .from("bloqueos_agenda")
        .select("id, inicio, fin, motivo")
        .eq("corredor_id", corredorId)
        .lt("inicio", hasta.toISOString())
        .gt("fin", desde.toISOString())
        .order("inicio")
        .limit(50);
      verificar(error, "bloqueosEntre");
      return (data ?? []).map((b) => ({ id: b.id as string, inicio: new Date(b.inicio), fin: new Date(b.fin), motivo: (b.motivo as string | null) ?? null }));
    },

    async quitarBloqueos(corredorId, ids) {
      if (!ids.length) return;
      const { error } = await db.from("bloqueos_agenda").delete().eq("corredor_id", corredorId).in("id", ids);
      verificar(error, "quitarBloqueos");
    },

    async citasProximasContacto(corredorId, contactoId, desde) {
      const { data, error } = await db
        .from("citas")
        .select("id, inicio, fin, estado, propiedades(titulo)")
        .eq("corredor_id", corredorId)
        .eq("contacto_id", contactoId)
        .in("estado", CITA_ACTIVA)
        .gte("inicio", desde.toISOString())
        .order("inicio");
      verificar(error, "citasProximasContacto");
      return (data ?? []).map((c) => ({
        id: c.id as string,
        inicio: new Date(c.inicio as string),
        fin: new Date(c.fin as string),
        estado: c.estado as EstadoCita,
        propiedad_titulo: uno(c.propiedades as Embebido<{ titulo: string }>)?.titulo ?? null,
      }));
    },

    async crearCita({ creada, ...cita }) {
      const { data, error } = await db
        .from("citas")
        .insert({
          ...cita,
          inicio: cita.inicio.toISOString(),
          fin: cita.fin.toISOString(),
          ...(creada ? { created_at: creada.toISOString() } : {}),
        })
        .select("id")
        .single();
      if (error?.code === EXCLUSION_VIOLADA) return null;
      verificar(error, "crearCita");
      return (data as { id: string }).id;
    },

    async cambiarEstadoCita(corredorId, citaId, estado) {
      // Pasar al mismo estado que ya tiene no es un cambio (un doble toque en "Confirmar" no confirma ni avisa dos veces).
      const { data, error } = await db
        .from("citas")
        .update({ estado })
        .eq("corredor_id", corredorId)
        .eq("id", citaId)
        .in("estado", CITA_ACTIVA)
        .neq("estado", estado)
        .select("id");
      verificar(error, "cambiarEstadoCita");
      return (data ?? []).length > 0;
    },

    async citasParaRecordar(desde, hasta) {
      const { data, error } = await db
        .from("citas")
        .select(
          "id, corredor_id, contacto_id, conversacion_id, inicio, created_at, contactos(telefono, nombre), propiedades(titulo), corredores!inner(whatsapp_phone_number_id, zona_horaria, nombre_contacto, activo, whatsapp_corredor)",
        )
        .in("estado", CITA_ACTIVA)
        .is("recordatorio_enviado_at", null)
        .gte("inicio", desde.toISOString())
        .lte("inicio", hasta.toISOString())
        .eq("corredores.activo", true)
        .not("corredores.whatsapp_phone_number_id", "is", null);
      verificar(error, "citasParaRecordar");
      return (data ?? []).flatMap((c) => {
        const corredor = uno(
          c.corredores as Embebido<{ whatsapp_phone_number_id: string; zona_horaria: string; nombre_contacto: string; whatsapp_corredor: string | null }>,
        );
        const contacto = uno(c.contactos as Embebido<{ telefono: string; nombre: string | null }>);
        if (!corredor || !contacto) return [];
        return [
          {
            id: c.id as string,
            corredor_id: c.corredor_id as string,
            contacto_id: c.contacto_id as string,
            conversacion_id: (c.conversacion_id as string | null) ?? null,
            inicio: new Date(c.inicio as string),
            creada: new Date(c.created_at as string),
            telefono: contacto.telefono,
            propiedad_titulo: uno(c.propiedades as Embebido<{ titulo: string }>)?.titulo ?? null,
            phone_number_id: corredor.whatsapp_phone_number_id,
            zona_horaria: corredor.zona_horaria,
            nombre_contacto: corredor.nombre_contacto,
            whatsapp_corredor: corredor.whatsapp_corredor ?? null,
            nombre_cliente: contacto.nombre ?? null,
          },
        ];
      });
    },

    async marcarRecordatorio(corredorId, citaId) {
      const { data, error } = await db
        .from("citas")
        .update({ recordatorio_enviado_at: new Date().toISOString() })
        .eq("corredor_id", corredorId)
        .eq("id", citaId)
        .is("recordatorio_enviado_at", null)
        .select("id");
      verificar(error, "marcarRecordatorio");
      return (data ?? []).length > 0;
    },

    async desmarcarRecordatorio(corredorId, citaId) {
      const { error } = await db.from("citas").update({ recordatorio_enviado_at: null }).eq("corredor_id", corredorId).eq("id", citaId);
      verificar(error, "desmarcarRecordatorio");
    },

    async calendarioPorToken(token, desde) {
      const { data: corredor, error } = await db
        .from("corredores")
        .select("id, nombre")
        .eq("token_calendario", token)
        .maybeSingle();
      verificar(error, "calendarioPorToken (corredor)");
      if (!corredor) return null;
      const { data, error: e2 } = await db
        .from("citas")
        .select("id, inicio, fin, estado, notas, updated_at, contactos(nombre, telefono), propiedades(titulo, codigo)")
        .eq("corredor_id", corredor.id)
        .gte("inicio", desde.toISOString())
        .order("inicio")
        .limit(500);
      verificar(e2, "calendarioPorToken (citas)");
      return {
        nombre: corredor.nombre as string,
        citas: (data ?? []).map((c) => {
          const contacto = uno(c.contactos as Embebido<{ nombre: string | null; telefono: string }>);
          const propiedad = uno(c.propiedades as Embebido<{ titulo: string; codigo: string }>);
          return {
            id: c.id as string,
            inicio: new Date(c.inicio as string),
            fin: new Date(c.fin as string),
            estado: c.estado as EstadoCita,
            cliente_nombre: contacto?.nombre ?? null,
            cliente_telefono: contacto?.telefono ?? "",
            propiedad_titulo: propiedad?.titulo ?? null,
            propiedad_codigo: propiedad?.codigo ?? null,
            notas: (c.notas as string | null) ?? null,
            updated_at: new Date(c.updated_at as string),
          };
        }),
      };
    },

    async contactoCorredor(corredorId, telefono) {
      const { data, error } = await db
        .from("contactos")
        .upsert(
          { corredor_id: corredorId, telefono, origen: "otro", es_corredor: true },
          { onConflict: "corredor_id,telefono" },
        )
        .select("id, corredor_id, telefono, nombre")
        .single();
      verificar(error, "contactoCorredor");
      return data as Contacto;
    },

    async ultimoMensajeDe(corredorId, contactoId) {
      const { data, error } = await db
        .from("conversaciones")
        .select("ultimo_mensaje_cliente_at")
        .eq("corredor_id", corredorId)
        .eq("contacto_id", contactoId)
        .not("ultimo_mensaje_cliente_at", "is", null)
        .order("ultimo_mensaje_cliente_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      verificar(error, "ultimoMensajeDe");
      return data ? new Date(data.ultimo_mensaje_cliente_at as string) : null;
    },

    async corredoresActivos() {
      const { data, error } = await db
        .from("corredores")
        .select(COLUMNAS_CORREDOR)
        .eq("activo", true)
        .not("whatsapp_phone_number_id", "is", null)
        .not("whatsapp_corredor", "is", null);
      verificar(error, "corredoresActivos");
      return ((data ?? []) as Corredor[]).map(conCelularNormalizado);
    },

    async datosPlan(corredorId, ahora, hoy, manana, ayerLocal) {
      const DIA_MS = 24 * 60 * 60_000;
      // Ayer: el día local anterior a `hoy` (lo trae datosDelPlan con la zona, así vale con horario de verano).
      // La fecha local de hoy ("2026-10-20") sale del mediodía local en UTC, que cae en el mismo día para cualquier
      // zona entre UTC-12 y UTC+12 (no hace falta la zona aquí).
      const ayer = ayerLocal ?? { desde: new Date(hoy.desde.getTime() - DIA_MS), hasta: hoy.desde };
      const fechaHoy = new Date(hoy.desde.getTime() + 12 * 60 * 60_000).toISOString().slice(0, 10);
      const hace3 = new Date(ahora.getTime() - 3 * DIA_MS);
      type Persona = { nombre: string | null; telefono: string };

      // Clientes que no contestan (misma regla que Inicio): el último mensaje real de la conversación fue nuestro
      // hace más de 3 días. Primero las conversaciones cuyo cliente no escribe hace 3 días; luego su último mensaje.
      const sinRespuesta = async (): Promise<string[]> => {
        const { data: convs, error } = await db
          .from("conversaciones")
          .select("id, contactos!inner(nombre, telefono, es_corredor, etapa)")
          .eq("corredor_id", corredorId)
          .neq("estado", "cerrada")
          .eq("contactos.es_corredor", false)
          .not("contactos.etapa", "in", "(cerrado,perdido)")
          .or(`ultimo_mensaje_cliente_at.is.null,ultimo_mensaje_cliente_at.lt.${hace3.toISOString()}`)
          .order("updated_at", { ascending: false })
          .limit(60);
        verificar(error, "datosPlan (sin respuesta)");
        const lista = (convs ?? []) as { id: string; contactos: Embebido<Persona> }[];
        if (!lista.length) return [];
        const { data: msjs, error: e2 } = await db
          .from("mensajes")
          .select("conversacion_id, direccion, created_at")
          .eq("corredor_id", corredorId)
          .in("conversacion_id", lista.map((c) => c.id))
          // Solo lo que de verdad se mandó o llegó (sin borradores). Ojo: neq() deja afuera los null.
          .or("estado_borrador.is.null,estado_borrador.in.(aprobado,corregido)")
          .order("created_at", { ascending: false })
          .limit(400);
        verificar(e2, "datosPlan (últimos mensajes)");
        const ultimo = new Map<string, { direccion: string; created_at: string }>();
        for (const m of (msjs ?? []) as { conversacion_id: string; direccion: string; created_at: string }[]) {
          if (!ultimo.has(m.conversacion_id)) ultimo.set(m.conversacion_id, m);
        }
        return lista
          .filter((c) => {
            const m = ultimo.get(c.id);
            return m?.direccion === "saliente" && Date.parse(m.created_at) < hace3.getTime();
          })
          .map((c) => nombre(uno(c.contactos)));
      };

      const [citas, prospectos, escaladas, borradores, sinContestar, citasManana, ayerSinResultado, seguimientos, noContestan, ofertas, cierres, duenos, dudas] =
        await Promise.all([
          db
            .from("citas")
            .select("inicio, fin, estado, contactos(nombre, telefono), propiedades(titulo, zona, canton)")
            .eq("corredor_id", corredorId)
            .in("estado", CITA_ACTIVA)
            .gte("inicio", hoy.desde.toISOString())
            .lt("inicio", hoy.hasta.toISOString())
            .order("inicio"),
          db
            .from("contactos")
            .select("nombre, telefono")
            .eq("corredor_id", corredorId)
            .eq("es_corredor", false)
            .gte("created_at", new Date(ahora.getTime() - DIA_MS).toISOString())
            .lt("created_at", ahora.toISOString())
            .order("created_at"),
          db
            .from("conversaciones")
            .select("id, contactos!inner(nombre, telefono, es_corredor)")
            .eq("corredor_id", corredorId)
            .eq("estado", "escalada")
            .eq("contactos.es_corredor", false),
          db.from("mensajes").select("conversacion_id").eq("corredor_id", corredorId).eq("estado_borrador", "pendiente"),
          losSinContestar(db, corredorId, ahora),
          db
            .from("citas")
            .select("id", { count: "exact", head: true })
            .eq("corredor_id", corredorId)
            .in("estado", CITA_ACTIVA)
            .gte("inicio", manana.desde.toISOString())
            .lt("inicio", manana.hasta.toISOString()),
          db
            .from("citas")
            .select("id, inicio, contactos(nombre, telefono), propiedades(titulo)")
            .eq("corredor_id", corredorId)
            .in("estado", CITA_ACTIVA)
            .gte("inicio", ayer.desde.toISOString())
            .lt("inicio", ayer.hasta.toISOString())
            .lt("fin", ahora.toISOString())
            .order("inicio")
            .limit(10),
          db
            .from("contactos")
            .select("nombre, telefono, seguimiento_nota", { count: "exact" })
            .eq("corredor_id", corredorId)
            .eq("es_corredor", false)
            .lte("seguimiento_fecha", fechaHoy)
            .order("seguimiento_fecha")
            .limit(5),
          sinRespuesta(),
          db
            .from("contactos")
            .select("etapa, busca, propiedad_interes_id, oferta_monto, oferta_moneda, casa:propiedades!contactos_propiedad_interes_fk(id, estado, operacion)")
            .eq("corredor_id", corredorId)
            .eq("es_corredor", false)
            .eq("etapa", "negociando")
            .not("oferta_monto", "is", null)
            .limit(500),
          // Cierres de los últimos 40 días: el mes local lo decide el plan (lib/crm/ganado.ts) con la zona del corredor.
          db
            .from("contactos")
            .select("cierre_at, etapa_at, cierre_comision, cierre_moneda")
            .eq("corredor_id", corredorId)
            .eq("es_corredor", false)
            .eq("etapa", "cerrado")
            .or(`cierre_at.gte.${new Date(ahora.getTime() - 40 * DIA_MS).toISOString()},etapa_at.gte.${new Date(ahora.getTime() - 40 * DIA_MS).toISOString()}`)
            .limit(500),
          db
            .from("leads_duenos")
            .select("id", { count: "exact", head: true })
            .eq("corredor_id", corredorId)
            .eq("es_dueno", true)
            .eq("estado_contacto", "nuevo")
            .gte("created_at", new Date(ahora.getTime() - 7 * DIA_MS).toISOString()),
          db
            .from("conocimiento")
            .select("id", { count: "exact", head: true })
            .eq("corredor_id", corredorId)
            .eq("estado", "pendiente"),
        ]);
      verificar(citas.error, "datosPlan (citas)");
      verificar(prospectos.error, "datosPlan (prospectos)");
      verificar(escaladas.error, "datosPlan (escaladas)");
      verificar(borradores.error, "datosPlan (borradores)");
      verificar(citasManana.error, "datosPlan (citas mañana)");
      verificar(ayerSinResultado.error, "datosPlan (visitas de ayer)");
      verificar(seguimientos.error, "datosPlan (seguimientos)");
      verificar(ofertas.error, "datosPlan (ofertas)");
      verificar(cierres.error, "datosPlan (cierres)");
      verificar(duenos.error, "datosPlan (dueños)");
      verificar(dudas.error, "datosPlan (dudas)");
      function nombre(c: Persona | null) {
        return c ? c.nombre?.trim() || telefonoBonito(c.telefono) : "Cliente";
      }
      // Un cliente, una vez, igual que en Revisar: quien pidió hablar, quien tiene una respuesta lista o quien nadie ha contestado.
      const quierenHablar = new Set((escaladas.data ?? []).map((c) => c.id as string));
      const porAprobar = new Set((borradores.data ?? []).map((b) => b.conversacion_id as string).filter((id) => !quierenHablar.has(id)));
      return {
        citasHoy: (citas.data ?? []).map((c) => {
          const casa = uno(c.propiedades as Embebido<{ titulo: string; zona: string | null; canton: string | null }>);
          return {
            inicio: new Date(c.inicio as string),
            fin: c.fin ? new Date(c.fin as string) : undefined,
            estado: c.estado as EstadoCita,
            cliente: nombre(uno(c.contactos as Embebido<Persona>)),
            propiedad: casa?.titulo ?? null,
            zona: casa?.zona ?? casa?.canton ?? null,
          };
        }),
        prospectosNuevos: (prospectos.data ?? []).map((c) => nombre(c as Persona)),
        conversacionesEscaladas: (escaladas.data ?? []).map((c) => nombre(uno(c.contactos as Embebido<Persona>))),
        borradoresPendientes: porAprobar.size,
        sinContestar: sinContestar.filter((c) => !porAprobar.has(c.conversacionId)).map((c) => nombre(c.cliente)),
        citasManana: citasManana.count ?? 0,
        visitasSinResultado: (ayerSinResultado.data ?? []).map((c) => ({
          id: c.id as string,
          inicio: new Date(c.inicio as string),
          cliente: nombre(uno(c.contactos as Embebido<Persona>)),
          propiedad: uno(c.propiedades as Embebido<{ titulo: string }>)?.titulo ?? null,
        })),
        seguimientos: ((seguimientos.data ?? []) as (Persona & { seguimiento_nota: string | null })[]).map((c) => ({
          cliente: nombre(c),
          nota: c.seguimiento_nota,
        })),
        seguimientosTotal: seguimientos.count ?? (seguimientos.data ?? []).length,
        sinRespuesta: noContestan,
        ofertas: ofertasEnPie({
          clientes: (ofertas.data ?? []) as ClienteQueOfrece[],
          casas: (ofertas.data ?? []).flatMap((o) => uno(o.casa as Embebido<{ id: string; estado: string; operacion: string }>) ?? []),
        }),
        cierres: ((cierres.data ?? []) as { cierre_at: string | null; etapa_at: string | null; cierre_comision: number | string | null; cierre_moneda: string | null }[]).map(
          (c) => ({
            cierre_at: c.cierre_at ?? c.etapa_at,
            cierre_comision: c.cierre_comision === null ? null : Number(c.cierre_comision),
            cierre_moneda: c.cierre_moneda,
          }),
        ),
        duenosNuevos: duenos.count ?? 0,
        dudasPendientes: dudas.count ?? 0,
      };
    },

    async guardarPlan(corredorId, fecha, contenido) {
      const { data, error } = await db
        .from("planes_dia")
        .upsert({ corredor_id: corredorId, fecha, contenido }, { onConflict: "corredor_id,fecha", ignoreDuplicates: true })
        .select("fecha");
      verificar(error, "guardarPlan");
      return (data ?? []).length > 0;
    },

    async planPendiente(corredorId, fecha) {
      const { data, error } = await db
        .from("planes_dia")
        .select("contenido")
        .eq("corredor_id", corredorId)
        .eq("fecha", fecha)
        .is("enviado_at", null)
        .maybeSingle();
      verificar(error, "planPendiente");
      return (data?.contenido as string | undefined) ?? null;
    },

    async marcarPlanEnviado(corredorId, fecha) {
      const { error } = await db
        .from("planes_dia")
        .update({ enviado_at: new Date().toISOString() })
        .eq("corredor_id", corredorId)
        .eq("fecha", fecha);
      verificar(error, "marcarPlanEnviado");
    },

    async actualizarPerfilCliente(corredorId, contactoId, cambios) {
      const fila: Record<string, unknown> = {};
      if (cambios.busca) fila.busca = cambios.busca;
      if (cambios.etapa) Object.assign(fila, { etapa: cambios.etapa, etapa_at: new Date().toISOString() });
      if (Object.keys(fila).length === 0) return;
      let q = db.from("contactos").update(fila).eq("corredor_id", corredorId).eq("id", contactoId);
      // Para avanzar sin saber la etapa actual: solo si está en una de estas.
      if (cambios.soloDesde) q = q.in("etapa", cambios.soloDesde);
      const { error } = await q;
      verificar(error, "actualizarPerfilCliente");
    },

    async atribuirContacto(corredorId, contactoId, referencia) {
      const { data: anuncio, error } = await db
        .from("anuncios_e24")
        .select("id")
        .eq("corredor_id", corredorId)
        .eq("referencia", referencia.toUpperCase())
        .maybeSingle();
      verificar(error, "atribuirContacto (anuncio)");
      if (!anuncio) return false;
      const { data, error: e2 } = await db
        .from("contactos")
        .update({ anuncio_id: anuncio.id, origen: "anuncio" })
        .eq("corredor_id", corredorId)
        .eq("id", contactoId)
        .is("anuncio_id", null)
        .select("id");
      verificar(e2, "atribuirContacto (contacto)");
      return (data ?? []).length > 0;
    },

    async propiedadPorCodigo(corredorId, codigo) {
      const { data, error } = await db
        .from("propiedades")
        .select(
          "id, codigo, titulo, tipo, operacion, precio, moneda, provincia, canton, distrito, zona, habitaciones, banos, m2_construccion, m2_terreno, descripcion, amenidades, url_e24, estado, fotos",
        )
        .eq("corredor_id", corredorId)
        .ilike("codigo", codigo.replace(/[%_\\]/g, "\\$&"))
        .maybeSingle();
      verificar(error, "propiedadPorCodigo");
      return data as PropiedadConFotos | null;
    },

    async guardarBorradorAnuncio(corredorId, propiedadId, titulo, texto) {
      const buscar = async () => {
        const { data, error } = await db
          .from("anuncios_e24")
          .select("id, referencia")
          .eq("corredor_id", corredorId)
          .eq("propiedad_id", propiedadId)
          .eq("estado", "borrador")
          .maybeSingle();
        verificar(error, "guardarBorradorAnuncio (leer)");
        return data as { id: string; referencia: string } | null;
      };
      const existente = await buscar();
      if (existente) {
        const { error } = await db
          .from("anuncios_e24")
          .update({ titulo, texto_preparado: texto })
          .eq("corredor_id", corredorId)
          .eq("id", existente.id);
        verificar(error, "guardarBorradorAnuncio (actualizar)");
        return existente.referencia;
      }
      const { data, error } = await db
        .from("anuncios_e24")
        .insert({ corredor_id: corredorId, propiedad_id: propiedadId, estado: "borrador", titulo, texto_preparado: texto })
        .select("referencia")
        .single();
      if (error?.code === UNICA_VIOLADA) {
        const otro = await buscar();
        if (otro) return otro.referencia;
      }
      verificar(error, "guardarBorradorAnuncio (crear)");
      return (data as { referencia: string }).referencia;
    },

    async reporteAnuncios(corredorId, desde) {
      const [anuncios, contactos, llegadas] = await Promise.all([
        db
          .from("anuncios_e24")
          .select("id, titulo, referencia, url, estado, vence_en, publicado_en, propiedades(titulo, estado)")
          .eq("corredor_id", corredorId)
          .neq("estado", "eliminado"),
        todas<{ id: string; anuncio_id: string; created_at: string }>("reporteAnuncios (contactos)", (a, b) =>
          db.from("contactos").select("id, anuncio_id, created_at").eq("corredor_id", corredorId).eq("es_corredor", false).not("anuncio_id", "is", null).order("id").range(a, b),
        ),
        llegadasPorEnlace(db, corredorId, desde),
      ]);
      verificar(anuncios.error, "reporteAnuncios (anuncios)");
      const filas = (anuncios.data ?? []) as (Pick<AnuncioReporte, "id" | "titulo" | "referencia" | "url" | "estado" | "vence_en" | "publicado_en"> & {
        propiedades: Embebido<{ titulo: string; estado: string }>;
      })[];
      const escribieron = quienEscribio(filas, contactos, llegadas, desde);
      return filas.map(({ propiedades, ...a }): AnuncioReporte => {
        const casa = uno(propiedades);
        const suyos = escribieron.get(a.id);
        return { ...a, propiedad_titulo: casa?.titulo ?? null, casa_estado: casa?.estado ?? null, contactos_periodo: suyos?.ultimos.size ?? 0, contactos_total: suyos?.todos.size ?? 0 };
      });
    },

    async anunciosPorVencer(corredorId, desde, hasta) {
      const { data, error } = await db
        .from("anuncios_e24")
        .select("id, titulo, referencia, vence_en, propiedades(estado)")
        .eq("corredor_id", corredorId)
        .eq("estado", "activo")
        .is("aviso_vencimiento_enviado_at", null)
        .gte("vence_en", desde)
        .lte("vence_en", hasta)
        .order("vence_en");
      verificar(error, "anunciosPorVencer");
      const filas = (data ?? []) as (AnuncioPorVencer & { propiedades: Embebido<{ estado: string }> })[];
      return filas
        .filter((a) => !comoSeCerro(uno(a.propiedades)?.estado))
        .map((a) => ({ id: a.id, titulo: a.titulo, referencia: a.referencia, vence_en: a.vence_en }));
    },

    async marcarAvisoVencimiento(corredorId, ids) {
      if (ids.length === 0) return [];
      const { data, error } = await db
        .from("anuncios_e24")
        .update({ aviso_vencimiento_enviado_at: new Date().toISOString() })
        .eq("corredor_id", corredorId)
        .in("id", ids)
        .is("aviso_vencimiento_enviado_at", null)
        .select("id");
      verificar(error, "marcarAvisoVencimiento");
      return (data ?? []).map((a) => a.id as string);
    },

    async anunciosSinVencimiento(corredorId) {
      const { data, error } = await db
        .from("anuncios_e24")
        .select("id, publicado_en")
        .eq("corredor_id", corredorId)
        .eq("estado", "activo")
        .is("vence_en", null)
        .not("publicado_en", "is", null);
      verificar(error, "anunciosSinVencimiento");
      return (data ?? []) as AnuncioSinVencimiento[];
    },

    async fijarVencimiento(corredorId, anuncioId, venceEn) {
      const { error } = await db
        .from("anuncios_e24")
        .update({ vence_en: venceEn })
        .eq("corredor_id", corredorId)
        .eq("id", anuncioId)
        .is("vence_en", null);
      verificar(error, "fijarVencimiento");
    },

    async marcarVencidos(corredorId, hoy) {
      const { data, error } = await db
        .from("anuncios_e24")
        .update({ estado: "vencido" })
        .eq("corredor_id", corredorId)
        .eq("estado", "activo")
        .lt("vence_en", hoy)
        .select("id");
      verificar(error, "marcarVencidos");
      return (data ?? []).length;
    },

    async guardarEnvioPendiente(corredorId, tipo, contenido) {
      const { error } = await db.from("envios_pendientes").insert({ corredor_id: corredorId, tipo, contenido });
      verificar(error, "guardarEnvioPendiente");
    },

    async enviosPendientes(corredorId) {
      const { data, error } = await db
        .from("envios_pendientes")
        .select("id, contenido")
        .eq("corredor_id", corredorId)
        .is("enviado_at", null)
        .order("created_at");
      verificar(error, "enviosPendientes");
      return (data ?? []) as { id: string; contenido: string }[];
    },

    async marcarEnvioEntregado(corredorId, id) {
      const { data, error } = await db
        .from("envios_pendientes")
        .update({ enviado_at: new Date().toISOString() })
        .eq("corredor_id", corredorId)
        .eq("id", id)
        .is("enviado_at", null)
        .select("id");
      verificar(error, "marcarEnvioEntregado");
      return (data ?? []).length > 0;
    },

    async subirArchivo(corredorId, bucket, ruta, datos, tipo) {
      const camino = `${corredorId}/${ruta}`;
      const { error } = await db.storage.from(bucket).upload(camino, datos, { contentType: tipo, upsert: true });
      verificar(error ? { message: error.message } : null, "subirArchivo");
      return db.storage.from(bucket).getPublicUrl(camino).data.publicUrl;
    },

    async fusionarFotos(corredorId, propiedadId, aplicar) {
      const { data, error } = await db.from("propiedades").select("fotos").eq("corredor_id", corredorId).eq("id", propiedadId).maybeSingle();
      verificar(error, "fusionarFotos");
      if (!data) return;
      const { error: e2 } = await db
        .from("propiedades")
        .update({ fotos: aplicar(((data.fotos as Foto[] | null) ?? []).map((f) => ({ ...f }))) })
        .eq("corredor_id", corredorId)
        .eq("id", propiedadId);
      verificar(e2, "fusionarFotos");
    },

    async guardarFotos(corredorId, propiedadId, fotos) {
      const { error } = await db.from("propiedades").update({ fotos }).eq("corredor_id", corredorId).eq("id", propiedadId);
      verificar(error, "guardarFotos");
    },

    async registrarFotosMejoradas(corredorId, cantidad) {
      const { error } = await db.rpc("registrar_fotos_mejoradas", { p_corredor_id: corredorId, p_cantidad: cantidad });
      verificar(error, "registrarFotosMejoradas");
    },

    async borrador(corredorId, mensajeId) {
      const { data, error } = await db
        .from("mensajes")
        .select(
          "id, contenido, estado_borrador, estado_entrega, accion, conversacion_id, created_at, conversaciones!inner(contacto_id, ultimo_mensaje_cliente_at, contactos!inner(telefono))",
        )
        .eq("corredor_id", corredorId)
        .eq("id", mensajeId)
        .maybeSingle();
      verificar(error, "borrador");
      if (!data) return null;
      const conv = uno(
        data.conversaciones as Embebido<{
          contacto_id: string;
          ultimo_mensaje_cliente_at: string | null;
          contactos: Embebido<{ telefono: string }>;
        }>,
      );
      if (!conv) return null;
      return {
        id: data.id as string,
        contenido: (data.contenido as string | null) ?? "",
        estado_borrador: data.estado_borrador as BorradorPendiente["estado_borrador"],
        estado_entrega: (data.estado_entrega as string | null) ?? null,
        accion: (data.accion as BorradorPendiente["accion"]) ?? null,
        conversacion_id: data.conversacion_id as string,
        contacto_id: conv.contacto_id,
        telefono: uno(conv.contactos)?.telefono ?? "",
        ultimo_mensaje_cliente_at: conv.ultimo_mensaje_cliente_at,
        creado_at: (data.created_at as string | null) ?? null,
      };
    },

    async resolverBorrador(corredorId, mensajeId, cambios, desde = "pendiente") {
      const { data, error } = await db
        .from("mensajes")
        .update(cambios)
        .eq("corredor_id", corredorId)
        .eq("id", mensajeId)
        .eq("estado_borrador", desde)
        .select("id");
      verificar(error, "resolverBorrador");
      return (data ?? []).length > 0;
    },

    async guardarCorreccion(corredorId, mensajeId, original, corregido) {
      const { error } = await db
        .from("correcciones")
        .insert({ corredor_id: corredorId, mensaje_id: mensajeId, original, corregido });
      verificar(error, "guardarCorreccion");
    },

    async conocimientoActivo(corredorId, limite) {
      const { data, error } = await db
        .from("conocimiento")
        .select("tema, respuesta")
        .eq("corredor_id", corredorId)
        .eq("estado", "activo")
        .order("updated_at", { ascending: false })
        .limit(limite);
      verificar(error, "conocimientoActivo");
      return (data ?? []) as Conocimiento[];
    },

    async registrarDuda(corredorId, tema, conversacionId) {
      const limpio = tema.trim().slice(0, 300);
      if (!limpio) return;
      // La misma duda pendiente no se repite: suma una vez más.
      const { data: igual, error: e1 } = await db
        .from("conocimiento")
        .select("id, veces")
        .eq("corredor_id", corredorId)
        .eq("estado", "pendiente")
        .ilike("tema", limpio.replace(/[\\%_]/g, "\\$&"))
        .maybeSingle();
      verificar(e1, "registrarDuda (buscar)");
      const { error } = igual
        ? await db
            .from("conocimiento")
            .update({ veces: (igual.veces as number) + 1, updated_at: new Date().toISOString() })
            .eq("corredor_id", corredorId)
            .eq("id", igual.id)
        : await db.from("conocimiento").insert({
            corredor_id: corredorId,
            tema: limpio,
            estado: "pendiente",
            origen: "duda",
            conversacion_id: conversacionId,
          });
      verificar(error, "registrarDuda");
    },

    async correccionesRecientes(corredorId, limite) {
      const { data, error } = await db
        .from("correcciones")
        .select("original, corregido")
        .eq("corredor_id", corredorId)
        .order("created_at", { ascending: false })
        .limit(limite);
      verificar(error, "correccionesRecientes");
      return (data ?? []) as Correccion[];
    },

    async conversacionConContacto(corredorId, conversacionId) {
      const { data, error } = await db
        .from("conversaciones")
        .select("id, contacto_id, control, estado, ultimo_mensaje_cliente_at, contactos!inner(telefono)")
        .eq("corredor_id", corredorId)
        .eq("id", conversacionId)
        .maybeSingle();
      verificar(error, "conversacionConContacto");
      if (!data) return null;
      return {
        id: data.id as string,
        contacto_id: data.contacto_id as string,
        telefono: uno(data.contactos as Embebido<{ telefono: string }>)?.telefono ?? "",
        control: data.control as ConversacionConContacto["control"],
        estado: data.estado as ConversacionConContacto["estado"],
        ultimo_mensaje_cliente_at: (data.ultimo_mensaje_cliente_at as string | null) ?? null,
      };
    },

    // Seguimiento de visitas.
    async citasTerminadas(corredorId, desde, hasta) {
      const { data, error } = await db
        .from("citas")
        .select("id, contacto_id, inicio, fin, contactos(nombre), propiedades(titulo)")
        .eq("corredor_id", corredorId)
        .in("estado", CITA_ACTIVA)
        .gte("fin", desde.toISOString())
        .lte("fin", hasta.toISOString())
        .order("fin", { ascending: false })
        .limit(20);
      verificar(error, "citasTerminadas");
      return (data ?? []).map((c) => ({
        id: c.id as string,
        contacto_id: c.contacto_id as string,
        inicio: new Date(c.inicio as string),
        fin: new Date(c.fin as string),
        cliente: uno(c.contactos as Embebido<{ nombre: string | null }>)?.nombre ?? null,
        propiedad: uno(c.propiedades as Embebido<{ titulo: string }>)?.titulo ?? null,
      }));
    },

    async reclamarAlerta(clave, minutos) {
      const { data, error } = await db.rpc("reclamar_alerta", { p_clave: clave, p_minutos: minutos });
      verificar(error, "reclamarAlerta");
      return data === true;
    },

    async alertasReclamadas(claves) {
      const mapa = new Map<string, Date>();
      if (claves.length === 0) return mapa;
      const { data, error } = await db.from("alertas").select("clave, enviada_at").in("clave", claves);
      verificar(error, "alertasReclamadas");
      for (const a of data ?? []) mapa.set(a.clave as string, new Date(a.enviada_at as string));
      return mapa;
    },

    async anotarActividad(corredorId, contactoId, tipo, texto, autor) {
      const limpio = texto.trim().slice(0, 500);
      if (!limpio) return;
      const { error } = await db.from("actividades").insert({ corredor_id: corredorId, contacto_id: contactoId, tipo, texto: limpio, autor });
      verificar(error, "anotarActividad");
    },

    async ponerSeguimiento(corredorId, contactoId, fecha, nota) {
      const { data, error } = await db
        .from("contactos")
        .update({ seguimiento_fecha: fecha, seguimiento_nota: nota.slice(0, 500) })
        .eq("corredor_id", corredorId)
        .eq("id", contactoId)
        .is("seguimiento_fecha", null)
        .select("id");
      verificar(error, "ponerSeguimiento");
      return (data ?? []).length > 0;
    },
  };
}
