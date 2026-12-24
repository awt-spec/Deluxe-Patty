import { telefonoBonito } from "../crm/perfil";
import { fechaCortaEn } from "../formato";
import type { NivelEnergia } from "../ia/energia";
import { DIAS_ENTRE_BUSQUEDAS, textoUltimaBusqueda } from "./extension-hero";
import { hora } from "./formato-panel";
import { cuandoCorto } from "./inicio-reglas";

// El estado de cada conexión, como se lee en Ajustes: una etiqueta y una línea de hechos. Reglas puras; lo que hay que leer de
// la base está en app/panel/ajustes/datos.ts. `undefined` es «no se pudo leer», que no es lo mismo que «no hay» (`null`).

export interface Conexion {
  /** Ámbar es lo que hay que revisar; lo que falta por gusto (Google, el buscador) va en gris. */
  tono: "verde" | "ambar" | "azul" | "gris";
  estado: string;
  detalle: string;
}

const NO_SE_LEYO: Conexion = { tono: "gris", estado: "No se pudo leer", detalle: "Vuelve a abrir esta pantalla en un momento." };

/** "hoy, 10:32 a. m.", "ayer", "el lunes" o "el 11 nov". */
export function cuandoDicho(iso: string, ahora: Date, zona: string): string {
  const corto = cuandoCorto(iso, ahora, zona, (d) => hora(d, zona));
  if (corto.includes(":")) return `hoy, ${corto}`;
  return corto === "Ayer" ? "ayer" : `el ${corto.toLowerCase()}`;
}

export function estadoWhatsApp(
  d: { activo: boolean; conectado: boolean; numero: string | null; ultimoCliente: string | null | undefined; noLlegaron: number },
  ahora: Date,
  zona: string,
): Conexion {
  if (!d.activo) return { tono: "gris", estado: "Demostración", detalle: "En esta cuenta no entra ni sale nada por WhatsApp." };
  if (!d.conectado) return { tono: "ambar", estado: "Falta conectarlo", detalle: "Lo conecta soporte. Mientras tanto, lo que escriben tus clientes no entra aquí." };
  const partes = [
    d.numero ? telefonoBonito(d.numero) : null,
    d.ultimoCliente === undefined ? null : d.ultimoCliente ? `último mensaje de un cliente: ${cuandoDicho(d.ultimoCliente, ahora, zona)}` : "todavía no ha escrito ningún cliente",
    d.noLlegaron ? `${d.noLlegaron} ${d.noLlegaron === 1 ? "mensaje no llegó" : "mensajes no llegaron"} esta semana` : null,
  ];
  return { tono: "verde", estado: "Conectado", detalle: partes.filter(Boolean).join(" · ") };
}

export interface FilaGoogle {
  correo: string;
  conectado_at: string;
  ultimo_error: string | null;
}

export function estadoGoogle(g: FilaGoogle | null | undefined, zona: string): Conexion {
  if (g === undefined) return NO_SE_LEYO;
  if (!g) return { tono: "gris", estado: "Sin conectar", detalle: "Tus visitas no pasan a tu Google Calendar ni se revisan tus correos." };
  if (g.ultimo_error) return { tono: "ambar", estado: "Revisar", detalle: `La conexión con ${g.correo} falló. Al volver a conectarla se arregla.` };
  return { tono: "verde", estado: "Conectado", detalle: `${g.correo} · desde el ${fechaCortaEn(g.conectado_at, zona)}` };
}

/** Busca cada 7 días con Chrome abierto: con 3 de gracia ya se nota que no está corriendo. */
const DIAS_SIN_BUSCAR = DIAS_ENTRE_BUSQUEDAS + 3;

export function estadoBuscador(
  e: { demo: boolean; conectada: boolean | undefined; ultimaBusqueda: string | null | undefined; zonas: number; zonaHoraria?: string },
  ahora: Date,
): Conexion {
  if (e.demo) return { tono: "gris", estado: "Demostración", detalle: "En tu cuenta busca sola cada semana desde tu Chrome." };
  if (e.conectada === undefined) return NO_SE_LEYO;
  const ultima = textoUltimaBusqueda(e.ultimaBusqueda, ahora.getTime(), e.zonaHoraria);
  const cuando = e.ultimaBusqueda ? `Última búsqueda: ${ultima.toLowerCase()}` : e.ultimaBusqueda === null ? ultima : "No se pudo leer cuándo buscó";
  if (!e.conectada) {
    // Sin saber si ya había buscado no se puede distinguir «se desconectó» de «nunca se instaló».
    if (e.ultimaBusqueda === undefined) return { tono: "gris", estado: "Sin conectar", detalle: `${cuando}. Vive en tu Chrome y busca dueños directos en Encuentra24.` };
    return e.ultimaBusqueda
      ? { tono: "ambar", estado: "Desconectado", detalle: `${cuando}. Ábrelo en tu Chrome para volver a conectarlo.` }
      : { tono: "gris", estado: "Sin instalar", detalle: "Vive en tu Chrome y busca dueños directos en Encuentra24 cada semana." };
  }
  if (!e.zonas) return { tono: "ambar", estado: "Sin zonas", detalle: "No tiene dónde buscar: elige al menos una zona." };
  const dias = e.ultimaBusqueda ? (ahora.getTime() - Date.parse(e.ultimaBusqueda)) / 86_400_000 : 0;
  if (dias > DIAS_SIN_BUSCAR) return { tono: "ambar", estado: "Sin buscar", detalle: `${cuando}. Busca sola cuando abres Chrome en tu computadora.` };
  return { tono: "verde", estado: "Conectado", detalle: cuando };
}

export function estadoModo({ sola, temas, pendientes }: { sola: boolean; temas: number; pendientes: number | undefined }): Conexion {
  if (sola && !temas) return { tono: "ambar", estado: "Contesta sola", detalle: "No tienes temas para ti: contesta hasta las ofertas y las quejas." };
  if (sola) return { tono: "verde", estado: "Contesta sola", detalle: `Te pasa ${temas} ${temas === 1 ? "tema" : "temas"}` };
  return {
    tono: "azul",
    estado: "Espera tu visto bueno",
    detalle:
      pendientes === undefined
        ? "Cada respuesta te queda en Revisar"
        : pendientes
          ? `${pendientes} ${pendientes === 1 ? "respuesta espera" : "respuestas esperan"} en Revisar`
          : "No hay respuestas esperando",
  };
}

/** A dónde le llegan al corredor los clientes que piden hablar con él, las visitas nuevas y el plan del día. */
export function estadoAvisos({ activo, celular }: { activo: boolean; celular: string | null }): Conexion {
  if (celular) return { tono: activo ? "verde" : "gris", estado: activo ? "A tu WhatsApp" : "Demostración", detalle: telefonoBonito(celular) };
  if (!activo) return { tono: "gris", estado: "Demostración", detalle: "En tu cuenta te llegan a tu WhatsApp." };
  return { tono: "ambar", estado: "Falta tu celular", detalle: "No te llega ningún aviso. Pídele a soporte que ponga tu número." };
}

export const cosasPorRevisar = (conexiones: Conexion[], energia: NivelEnergia | null) =>
  conexiones.filter((c) => c.tono === "ambar").length + (energia === "poco" || energia === "agotado" ? 1 : 0);
