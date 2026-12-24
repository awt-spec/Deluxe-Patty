// Filas de la base que usa el backend. Reflejan supabase/migrations.
import type { Montos } from "../crm/dinero";
import type { Busca, Etapa } from "../crm/perfil";
import type { Marca } from "../fichas/marca";

export interface Corredor {
  id: string;
  /** Su nombre en las direcciones: el logo (/marca/<slug>/logo) y su sitio web. */
  slug?: string;
  nombre: string;
  nombre_contacto: string;
  /** Número de la asistente (E.164): va en los enlaces wa.me de los anuncios. */
  whatsapp_numero: string | null;
  whatsapp_phone_number_id: string | null;
  whatsapp_corredor: string | null;
  zona_horaria: string;
  tono: string;
  reglas_escalamiento: string[];
  tope_mensajes_mes: number;
  aviso_mensajes_mes: number;
  respuesta_automatica: boolean;
  duracion_visita_min: number;
  margen_visitas_min: number;
  /** De dónde sale el corredor cada día (por ejemplo, Lindora), para calcular traslados. */
  zona_base?: string | null;
  /** Nombre de la asistente que ve el corredor (por ejemplo, Patty). */
  nombre_asistente?: string;
  /** Porcentaje de comisión con el que se estima lo que gana en cada cierre. */
  comision_pct?: number;
  /** Tope propio de gasto de IA en dólares (vacío: el de la plataforma). Lo define el superadministrador. */
  tope_ia_dia_usd?: number | null;
  tope_ia_mes_usd?: number | null;
  /** Si puede generar o editar imágenes con IA. */
  imagenes_activas?: boolean;
  anticipacion_min_horas: number;
  horizonte_agenda_dias: number;
  hora_plan_dia: string;
  /** Identidad visual para la ficha de propiedad; null si no está configurada. */
  marca: Marca | null;
  /** false en la cuenta de demo (y en un corredor dado de baja): nada sale por WhatsApp. */
  activo?: boolean;
}

export interface Contacto {
  id: string;
  corredor_id: string;
  telefono: string;
  nombre: string | null;
  /** CRM: etapa del embudo y lo que busca (lo llena la asistente). */
  etapa?: Etapa;
  busca?: Busca;
}

/** Algo que el corredor le enseñó a su asistente (segundo cerebro). */
export interface Conocimiento {
  tema: string;
  respuesta: string;
}

export interface Conversacion {
  id: string;
  corredor_id: string;
  contacto_id: string;
  estado: "abierta" | "escalada" | "cerrada";
  control: "asistente" | "corredor";
}

export type Intencion = "consulta_propiedad" | "agendar_visita" | "otro" | "pasar_a_corredor";

export interface Mensaje {
  id: string;
  direccion: "entrante" | "saliente";
  autor: "cliente" | "asistente" | "corredor" | "sistema";
  contenido: string | null;
  estado_borrador: "pendiente" | "aprobado" | "corregido" | "descartado" | null;
  created_at: string;
}

export interface NuevoMensaje {
  corredor_id: string;
  conversacion_id: string;
  direccion: "entrante" | "saliente";
  autor: Mensaje["autor"];
  tipo?: "texto" | "imagen" | "audio" | "documento" | "ubicacion" | "plantilla" | "otro";
  contenido: string | null;
  wa_message_id?: string | null;
  intencion?: Intencion | null;
  estado_borrador?: Mensaje["estado_borrador"];
  estado_entrega?: "enviado" | "entregado" | "leido" | "fallido" | null;
  /** Acción pendiente de un borrador del piloto en sombra; se ejecuta al aprobarlo. */
  accion?: AccionPendiente | null;
}

export type AccionPendiente =
  | { tipo: "crear_cita"; inicio: string; fin: string; propiedad_id: string | null; reemplaza_cita_id: string | null }
  | { tipo: "cancelar_cita"; cita_id: string }
  | { tipo: "confirmar_asistencia"; cita_id: string };

export interface Propiedad {
  id: string;
  codigo: string;
  titulo: string;
  tipo: string;
  operacion: string;
  precio: number | null;
  moneda: string;
  provincia: string | null;
  canton: string | null;
  distrito: string | null;
  zona: string | null;
  habitaciones: number | null;
  banos: number | null;
  m2_construccion: number | null;
  m2_terreno: number | null;
  descripcion: string | null;
  amenidades: string[];
  url_e24: string | null;
  estado: string;
  /** Fotos de la casa, cuando la consulta las trae (las activas, para mandarlas por WhatsApp). */
  fotos?: Foto[];
}

export interface UsoDelta {
  mensajesEntrantes?: number;
  mensajesSalientes?: number;
  llamadasClaude?: number;
  tokensEntrada?: number;
  tokensSalida?: number;
  costoClaudeUsd?: number;
}

export interface UsoMensual {
  mes: string;
  mensajes_total: number;
  aviso_tope_enviado_at: string | null;
}

export interface BorradorPendiente {
  id: string;
  contenido: string;
  estado_borrador: Mensaje["estado_borrador"];
  /** "enviado", "fallido"…: un borrador aprobado cuyo envío falló no se da por enviado en un segundo toque. */
  estado_entrega?: string | null;
  accion: AccionPendiente | null;
  conversacion_id: string;
  contacto_id: string;
  telefono: string;
  ultimo_mensaje_cliente_at: string | null;
  /** Cuándo lo propuso la asistente: con eso se decidió si se le prometió recordatorio al cliente. */
  creado_at?: string | null;
}

export interface ConversacionConContacto {
  id: string;
  contacto_id: string;
  telefono: string;
  control: Conversacion["control"];
  estado: Conversacion["estado"];
  ultimo_mensaje_cliente_at: string | null;
}

export interface Correccion {
  original: string;
  corregido: string;
}

export type EstadoCita = "agendada" | "confirmada" | "cancelada" | "realizada" | "no_asistio";

export interface Cita {
  id: string;
  inicio: Date;
  fin: Date;
  estado: EstadoCita;
  propiedad_titulo: string | null;
}

export interface DatosAgenda {
  horarios: { dia_semana: number; hora_inicio: string; hora_fin: string }[];
  bloqueos: { inicio: Date; fin: Date }[];
  /** Citas activas del corredor (agendadas o confirmadas) en el rango pedido. */
  citas: { inicio: Date; fin: Date }[];
}

export interface NuevaCita {
  corredor_id: string;
  contacto_id: string;
  conversacion_id: string | null;
  propiedad_id: string | null;
  inicio: Date;
  fin: Date;
  /** Desde cuándo cuenta la cita para el recordatorio (en sombra, la hora del borrador, no la de aprobarlo). */
  creada?: Date;
}

/** Cita a recordar al cliente, con lo necesario para mandarle la plantilla. */
export interface CitaParaRecordar {
  id: string;
  corredor_id: string;
  contacto_id: string;
  conversacion_id: string | null;
  inicio: Date;
  creada: Date;
  telefono: string;
  propiedad_titulo: string | null;
  phone_number_id: string;
  zona_horaria: string;
  nombre_contacto: string;
  /** Celular del corredor, para avisarle si el recordatorio no salió. */
  whatsapp_corredor?: string | null;
  nombre_cliente?: string | null;
}

export interface CitaCalendario {
  id: string;
  inicio: Date;
  fin: Date;
  estado: EstadoCita;
  cliente_nombre: string | null;
  cliente_telefono: string;
  propiedad_titulo: string | null;
  propiedad_codigo: string | null;
  notas: string | null;
  updated_at: Date;
}

/** Lo que entra al plan del día de un corredor. Todo sale de la base; el texto lo arma el código (lib/asistente/plan.ts). */
export interface DatosPlan {
  /** Visitas de hoy con la zona de la casa (zona o cantón) y el fin, para calcular la hora de salida. */
  citasHoy: { inicio: Date; fin?: Date; estado: EstadoCita; cliente: string; propiedad: string | null; zona?: string | null }[];
  prospectosNuevos: string[];
  conversacionesEscaladas: string[];
  /** Clientes con una respuesta de la asistente por aprobar (los que además pidieron hablar van en `conversacionesEscaladas`). */
  borradoresPendientes: number;
  /** Los que escribieron y nadie ha contestado: la misma cuenta de Chats e Inicio (`lib/datos/sin-contestar.ts`). */
  sinContestar?: string[];
  citasManana: number;
  /** Visitas de ayer que ya terminaron y siguen agendadas o confirmadas: no dicen cómo salieron. */
  /** `id`: al salir el plan, cuentan como preguntadas en el seguimiento de visitas (su respuesta se anota). */
  visitasSinResultado: { id?: string; inicio: Date; cliente: string; propiedad: string | null }[];
  /** Seguimientos que vencen hoy o ya vencieron (los primeros) y cuántos son en total. */
  seguimientos: { cliente: string; nota: string | null }[];
  seguimientosTotal: number;
  /** Clientes activos cuyo último mensaje real fue nuestro hace más de 3 días (misma regla que Inicio). */
  sinRespuesta: string[];
  /** Las ofertas en pie, como las cuentan Inicio, Clientes y la asistente: cada casa una vez, sin las ya vendidas, y las rentas (de un mes) aparte. */
  ofertas: { cuentan: number; ventas: Montos; rentas: Montos };
  /** Cierres recientes (cierre_at o, si falta, cuando pasó a cerrado); el plan se queda con los del mes local. */
  cierres: { cierre_at: string | null; cierre_comision: number | null; cierre_moneda: string | null }[];
  /** Dueños directos encontrados en los últimos 7 días que todavía no se contactan. */
  duenosNuevos: number;
  /** Preguntas que la asistente no supo contestar (cerebro, pendientes). */
  dudasPendientes: number;
}

export interface Foto {
  url: string;
  orden?: number;
  /** Versión mejorada con IA (la original nunca se reemplaza). */
  mejorada_url?: string;
  /** Versiones ilustrativas hechas con IA a partir de esta foto: amueblada o sin objetos que estorban. */
  variantes?: VarianteFoto[];
  /** Si vino del sitio web del corredor: la dirección original (para no copiarla dos veces y quitarla si allá la quitan). */
  fuente?: string;
  /** Cuándo se subió al sitio desde el chat de Patty (ISO). La exportación del sitio tarda unos minutos en mostrarla. */
  al_sitio?: string;
}

export interface VarianteFoto {
  tipo: "amueblada" | "limpia";
  url: string;
  /** Estilo del amueblado o lo que se quitó. */
  detalle: string;
  creada_at: string;
}

export type PropiedadConFotos = Propiedad & { fotos: Foto[] };

export interface AnuncioResumen {
  id: string;
  titulo: string | null;
  referencia: string;
  url: string | null;
  estado: "borrador" | "activo" | "vencido" | "pausado" | "eliminado";
  vence_en: string | null;
  propiedad_titulo: string | null;
  contactos_periodo: number;
  contactos_total: number;
}

export interface AnuncioSinVencimiento {
  id: string;
  publicado_en: string;
}

export interface AnuncioPorVencer {
  id: string;
  titulo: string | null;
  referencia: string;
  vence_en: string;
}

/** Ficha de una propiedad que se va armando al conversar con el corredor (todo puede faltar). */
export interface FichaParcial {
  titulo: string | null;
  tipo: "casa" | "apartamento" | "lote" | "local" | "oficina" | "finca" | "otro" | null;
  operacion: "venta" | "alquiler" | null;
  precio: number | null;
  moneda: "USD" | "CRC" | null;
  provincia: string | null;
  canton: string | null;
  distrito: string | null;
  zona: string | null;
  habitaciones: number | null;
  banos: number | null;
  m2_construccion: number | null;
  m2_terreno: number | null;
  descripcion: string | null;
  amenidades: string[];
}

/** Gasto de IA (Claude + imágenes) de hoy y del mes, y los topes del corredor (o de la plataforma). */
export interface PresupuestoIA {
  gastoDia: number;
  gastoMes: number;
  topeDia: number;
  topeMes: number;
}
