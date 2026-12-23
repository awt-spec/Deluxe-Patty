import type { AccionPendiente, Corredor } from "../lib/datos/tipos";
import { corredorBase } from "./dobles";

// Filas completas para las pruebas de los chats, sobre `base-falsa.ts`: dos corredores, para probar que uno nunca toca lo del otro.

export const AHORA = new Date("2026-12-23T17:00:00Z"); // miércoles, 11:00 a. m. en Costa Rica
export const hace = (min: number) => new Date(AHORA.getTime() - min * 60_000).toISOString();
/** Un código con la forma de los de la base: `id(3, 12)` siempre es el mismo. */
export const id = (tipo: number, n: number) => `${tipo}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const MIO = id(1, 1);
export const OTRO = id(1, 2);
export const corredor = (x: Partial<Corredor> = {}): Corredor => ({ ...corredorBase(), id: MIO, nombre_asistente: "Patty", respuesta_automatica: false, activo: false, ...x });

type Fila = Record<string, unknown>;
export type Tablas = Record<"corredores" | "contactos" | "conversaciones" | "mensajes" | "citas" | "actividades" | "propiedades" | "anuncios_e24" | "alertas" | "correcciones", Fila[]>;

export const casa = (n: number, x: Fila = {}): Fila => ({
  id: id(5, n),
  corredor_id: MIO,
  codigo: `C-${n}`,
  titulo: `Casa ${n}`,
  zona: "Escazú",
  canton: "Escazú",
  tipo: "casa",
  operacion: "venta",
  precio: 300000,
  moneda: "USD",
  habitaciones: 3,
  banos: 2,
  estado: "activa",
  descripcion: null,
  fotos: [],
  created_at: hace(60 * 24 * 30),
  ...x,
});
export const visita = (n: number, x: Fila = {}): Fila => ({
  id: id(6, n),
  corredor_id: MIO,
  contacto_id: id(2, 1),
  propiedad_id: id(5, 1),
  estado: "agendada",
  inicio: "2026-12-24T16:00:00Z",
  fin: "2026-12-24T17:00:00Z",
  ...x,
});
export const renglon = (n: number, x: Fila = {}): Fila => ({ id: id(7, n), corredor_id: MIO, contacto_id: id(2, 1), tipo: "nota", texto: `Nota ${n}`, autor: "corredor", created_at: hace(60 * n), ...x });

let siguiente = 0;
/** Un mensaje: por defecto lo escribió el cliente hace `min` minutos. */
export const msj = (min: number, x: Fila = {}): Fila => ({
  id: id(4, ++siguiente),
  direccion: "entrante",
  autor: "cliente",
  tipo: "texto",
  contenido: `Mensaje de hace ${min}`,
  estado_borrador: null,
  estado_entrega: null,
  accion: null,
  intencion: null,
  wa_message_id: null,
  created_at: hace(min),
  ...x,
});
export const deElla = (min: number, x: Fila = {}): Fila => msj(min, { direccion: "saliente", autor: "corredor", estado_entrega: "enviado", ...x });
export const dePatty = (min: number, x: Fila = {}): Fila => deElla(min, { autor: "asistente", ...x });
/** La respuesta que dejó la asistente, sin mandar. */
export const propuesta = (min: number, x: Fila & { accion?: AccionPendiente | null } = {}): Fila => dePatty(min, { estado_borrador: "pendiente", estado_entrega: null, ...x });

/** Agrega el chat `n` con su cliente y sus mensajes; `ultimo_mensaje_cliente_at` sale del último que escribió, salvo que se diga otro. */
export function conChat(t: Tablas, n: number, mensajes: Fila[] = [], { chat = {}, cliente = {} }: { chat?: Fila; cliente?: Fila } = {}): string {
  const corredorId = (chat.corredor_id as string | undefined) ?? MIO;
  const ultimo = mensajes.filter((m) => m.direccion === "entrante").map((m) => String(m.created_at)).sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1);
  t.contactos.push({
    id: id(2, n),
    corredor_id: corredorId,
    nombre: `Cliente ${n}`,
    telefono: `+5068800${String(n).padStart(4, "0")}`,
    email: null,
    origen: "whatsapp",
    etapa: "interesado",
    busca: {},
    notas: null,
    es_corredor: false,
    seguimiento_fecha: null,
    seguimiento_nota: null,
    oferta_monto: null,
    oferta_moneda: null,
    propiedad_interes_id: null,
    anuncio_id: null,
    motivo_perdida: null,
    cierre_propiedad_id: null,
    cierre_precio: null,
    cierre_comision: null,
    cierre_moneda: "USD",
    cierre_at: null,
    etapa_at: hace(60 * 24 * 20),
    ultima_actividad_at: null,
    created_at: hace(60 * 24 * 20),
    ...cliente,
  });
  t.conversaciones.push({
    id: id(3, n),
    corredor_id: corredorId,
    contacto_id: id(2, n),
    estado: "abierta",
    control: "asistente",
    ultimo_mensaje_cliente_at: ultimo ?? null,
    created_at: hace(60 * 24 * 20),
    updated_at: ultimo ?? hace(60 * 24 * 20),
    ...chat,
  });
  for (const m of mensajes) t.mensajes.push({ ...m, corredor_id: corredorId, conversacion_id: id(3, n) });
  return id(3, n);
}

export const tablas = (): Tablas => ({
  corredores: [
    { id: MIO, nombre: "Patricia Vargas", nombre_asistente: "Patty" },
    { id: OTRO, nombre: "Otro corredor", nombre_asistente: null },
  ],
  contactos: [],
  conversaciones: [],
  mensajes: [],
  citas: [],
  actividades: [],
  propiedades: [],
  anuncios_e24: [],
  alertas: [],
  correcciones: [],
});
