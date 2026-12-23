// Fechas e ids de la cuenta de demo. Todo sale de `ahora` y siempre igual: la demo se rehace cada noche y las
// direcciones (/panel/clientes/<id>) no cambian de un día a otro.

export const ID_DEMO = "00000000-0000-4000-8000-0000000000de";
export const ZONA_DEMO = "America/Costa_Rica";

/** Ids fijos: `00000000-0000-4000-8000-0000000d` + bloque + número. */
const id = (bloque: string, n: number) => `00000000-0000-4000-8000-0000000d${bloque}${String(n).padStart(4 - bloque.length, "0")}`;
export const idCasa = (n: number) => id("01", n);
export const idCliente = (n: number) => id("02", n);
export const idChat = (n: number) => id("03", n);
export const idVisita = (n: number) => id("04", n);
export const idAnuncio = (n: number) => id("05", n);
export const idDueno = (n: number) => id("06", n);
export const idMensaje = (n: number) => id("7", n);
export const idConocimiento = (n: number) => id("08", n);

const MIN = 60_000;
const DIA_MIN = 1440;
/** Costa Rica no cambia de horario: UTC−6. */
const DESFASE_MS = 360 * MIN;
/** Horas en que alguien escribe: con la demo recién hecha a las 3 a. m., nada queda "de madrugada". */
const ABRE = 7 * 60;
const CIERRA = 21 * 60;

export interface Reloj {
  ahora: number;
  /** Esa hora local, `dias` desde hoy (negativo: hacia atrás). */
  a(dias: number, hora: number, min?: number): Date;
  /** Hace `min` minutos contados solo entre las 7:00 y las 21:00. */
  hace(min: number): Date;
  /** YYYY-MM-DD local, `dias` desde hoy. */
  fecha(dias: number): string;
  /** Día de la semana (0 = domingo), `dias` desde hoy. */
  semana(dias: number): number;
  /** Cuántos días faltan para el n-ésimo día de lunes a viernes después de hoy. */
  habil(n: number): number;
  /** Hace `dias` días; si cae domingo, el sábado anterior. Va en negativo, para usarlo con `a`. */
  atras(dias: number): number;
  /** Días (negativos) hasta el día `dia` del mes de hace `meses` meses. */
  delMes(meses: number, dia: number): number;
  /** Día del mes de hoy (1–31). */
  hoy: number;
}

export function reloj(ahora: number): Reloj {
  const local = new Date(ahora - DESFASE_MS);
  const [anio, mes, dia] = [local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()];
  const deHoy = Date.UTC(anio, mes, dia);
  const enDia = (dias: number) => new Date(Date.UTC(anio, mes, dia + dias));
  const semana = (dias: number) => enDia(dias).getUTCDay();
  return {
    ahora,
    hoy: dia,
    a: (dias, hora, min = 0) => new Date(Date.UTC(anio, mes, dia + dias, hora, min) + DESFASE_MS),
    hace(min) {
      let d = 0;
      let m = (ahora - DESFASE_MS - deHoy) / MIN;
      if (m > CIERRA) m = CIERRA;
      if (m < ABRE) {
        d = -1;
        m = CIERRA;
      }
      let falta = min;
      while (falta > m - ABRE) {
        falta -= m - ABRE;
        d--;
        m = CIERRA;
      }
      return new Date(deHoy + (d * DIA_MIN + m - falta) * MIN + DESFASE_MS);
    },
    fecha: (dias) => enDia(dias).toISOString().slice(0, 10),
    semana,
    habil(n) {
      let dias = 0;
      while (n > 0) {
        dias++;
        const s = semana(dias);
        if (s !== 0 && s !== 6) n--;
      }
      return dias;
    },
    atras: (dias) => (semana(-dias) === 0 ? -dias - 1 : -dias),
    delMes: (meses, d) => Math.round((Date.UTC(anio, mes - meses, d) - deHoy) / (DIA_MIN * MIN)),
  };
}
