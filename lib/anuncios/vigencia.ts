import { fechaCorta } from "../formato";

// Cuánto dura un anuncio de Encuentra24 (el de Patricia: 30 días) y cuándo se avisa. Todo son fechas de calendario
// "AAAA-MM-DD" (sin horas): "hoy" lo calcula quien llama en la zona del corredor (`diaEn`).

export const DURACION_ANUNCIO_DIAS = 30;
/** Se avisa al corredor cuando faltan estos días o menos. */
export const DIAS_AVISO_VENCIMIENTO = 3;
/** Al cambiar la fecha a mano: hasta un año atrás y hasta 120 días adelante. */
export const MAX_DIAS_ATRAS = 365;
export const MAX_DIAS_ADELANTE = 120;

const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/;

function aUtc(iso: string): number | null {
  if (!ES_FECHA.test(iso)) return null;
  const [a, m, d] = iso.split("-").map(Number);
  const t = Date.UTC(a, m - 1, d);
  const f = new Date(t);
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? t : null;
}

export function esFechaValida(iso: string): boolean {
  return aUtc(iso) !== null;
}

/** Suma días a una fecha "AAAA-MM-DD". */
export function sumarDiasIso(iso: string, dias: number): string {
  const t = aUtc(iso);
  if (t === null) throw new Error("fecha_invalida");
  return new Date(t + dias * 86_400_000).toISOString().slice(0, 10);
}

/** Cuándo vence un anuncio publicado ese día (30 días después). */
export function venceEn(publicadoEn: string): string {
  return sumarDiasIso(publicadoEn.slice(0, 10), DURACION_ANUNCIO_DIAS);
}

/** Días que faltan para vencer (0 = hoy, negativo = ya venció). null si alguna fecha no sirve. */
export function diasParaVencer(vence: string, hoy: string): number | null {
  const v = aUtc(vence.slice(0, 10));
  const h = aUtc(hoy);
  return v === null || h === null ? null : Math.round((v - h) / 86_400_000);
}

export type VigenciaAnuncio = {
  tipo: "sin_fecha" | "vigente" | "por_vencer" | "vencido";
  dias: number | null;
  /** Lo que ve el corredor: "Vence el 5 de enero", "Vence en 2 días", "Venció el 1 de diciembre". */
  texto: string;
};

/** Estado de vigencia de un anuncio publicado (los demás estados no tienen vencimiento que mostrar). */
export function vigencia(vence: string | null, hoy: string): VigenciaAnuncio {
  const dias = vence ? diasParaVencer(vence, hoy) : null;
  if (!vence || dias === null) return { tipo: "sin_fecha", dias: null, texto: "" };
  if (dias < 0) return { tipo: "vencido", dias, texto: `Venció el ${fechaCorta(vence)}` };
  if (dias <= DIAS_AVISO_VENCIMIENTO) {
    const texto = dias === 0 ? "Vence hoy" : dias === 1 ? "Vence mañana" : `Vence en ${dias} días`;
    return { tipo: "por_vencer", dias, texto };
  }
  return { tipo: "vigente", dias, texto: `Vence el ${fechaCorta(vence)}` };
}

/** Fecha elegida a mano: devuelve la fecha, o el motivo en palabras de todos los días. */
export function leerFechaVencimiento(valor: string, hoy: string): { ok: true; fecha: string } | { ok: false; motivo: string } {
  const v = valor.trim();
  if (!esFechaValida(v)) return { ok: false, motivo: "Elige una fecha válida." };
  const dias = diasParaVencer(v, hoy);
  if (dias === null) return { ok: false, motivo: "Elige una fecha válida." };
  if (dias < -MAX_DIAS_ATRAS) return { ok: false, motivo: "Esa fecha ya pasó hace más de un año." };
  if (dias > MAX_DIAS_ADELANTE) return { ok: false, motivo: `Esa fecha queda muy lejos: elige una de los próximos ${MAX_DIAS_ADELANTE} días.` };
  return { ok: true, fecha: v };
}
