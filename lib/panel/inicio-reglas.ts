import { aUtc, diasEntreFechas, fechaIso, fechaLocal, limitesDia, minutosLocales, sumarDias } from "../agenda/tiempo";
import { casaYaCerrada, fechaCierre, ganado, totalesCartera, type Cliente, type FilaCasa, type FilaVisita } from "../crm/cartera";
import { nombreParaSaludar } from "../crm/como-saludar";
import { hayMonto, monedaDe, montoExacto, type Moneda, type Montos } from "../crm/dinero";
import { comisiones, delMes, ultimosMeses } from "../crm/ganado";
import { telefonoBonito } from "../crm/perfil";
import { algunos } from "../formato";
import { cambioEntre, cuantosEn, enCasillas, enTramo, rangoDe, tramoCorto, type CambioEntre } from "./periodos";

// Las cifras del Inicio y el resumen de lo que hizo la asistente. Puro: lo que se lee de la base entra por parámetro.

/** Dinero para una cifra grande: la moneda principal exacta y la otra aparte (nunca se suman). */
export function partesDinero(m: Montos): { moneda: Moneda; principal: string; ademas: string | null } {
  const moneda: Moneda = m.USD > 0 || m.CRC === 0 ? "USD" : "CRC";
  return { moneda, principal: montoExacto(m[moneda], moneda), ademas: moneda === "USD" && m.CRC > 0 ? montoExacto(m.CRC, "CRC") : null };
}

/** «4 sin anotar · 8 más en agenda» en una tarjeta angosta: se parte después del punto, nunca entre el número y lo que cuenta. */
export const porPartes = (nota: string | null) => nota && nota.replaceAll(" · ", "\u00a0· ").replace(/(\d) /g, "$1\u00a0");

export interface CifraInicio {
  valor: string;
  nota: string | null;
  cambio: CambioEntre | null;
  tendencia: number[] | undefined;
}

export interface CifrasInicio {
  ganado: CifraInicio;
  negociando: CifraInicio;
  nuevos: CifraInicio;
  visitas: CifraInicio;
}

const cuenta = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
/** Una tendencia en cero no dice nada: no se dibuja. */
const conMovimiento = (valores: number[]) => (valores.some((v) => v > 0) ? valores : undefined);

export function cifrasInicio(clientes: Cliente[], visitas: FilaVisita[], ahora: Date, zona: string): CifrasInicio {
  const mes = rangoDe("mes", ahora, zona);
  const contra = `que ${tramoCorto(mes.antes, zona)}`;
  const cerrados = clientes.filter((c) => c.etapa === "cerrado");
  const en = (t: { desde: Date; hasta: Date }) => cerrados.filter((c) => enTramo(fechaCierre(c), t));
  const deEste = en(mes);
  const este = ganado(deEste);
  const antes = ganado(en(mes.antes));
  // Lo ganado se compara en su moneda principal; si este mes no hay nada, en la del mes pasado.
  const { moneda } = partesDinero(hayMonto(este) ? este : antes);
  const plata = partesDinero(este);

  const totales = totalesCartera(clientes);
  const negociando = totales.etapas.negociando;
  // Si solo negocia alquileres, la cifra es la renta de un mes y la nota lo dice.
  const soloRentas = !hayMonto(negociando.ventas) && hayMonto(negociando.rentas);
  const enJuego = partesDinero(soloRentas ? negociando.rentas : negociando.ventas);
  // Con ventas, la cifra es solo la de ellas: la nota dice cuántos quedan por fuera.
  const deAlquiler = soloRentas ? 0 : clientes.filter((c) => c.etapa === "negociando" && c.operacion === "alquiler").length;

  // Ocho semanas para ver la tendencia de lo que se cuenta.
  const hoy = fechaLocal(ahora, zona);
  const semanas = { desde: aUtc(sumarDias(hoy, -55), 0, zona), hasta: ahora };
  const porSemana = (fechas: (string | null)[]) => conMovimiento(enCasillas(fechas.map((cuando) => ({ cuando })), semanas, zona).casillas.map((c) => c.valor));

  // Solo cuentan como hechas las que se anotaron, igual que en el mes de la agenda; las que pasaron y nadie anotó se dicen aparte.
  const hechas = visitas.filter((v) => v.estado === "realizada");
  const esteMes = cuantosEn(hechas, mes, (v) => v.inicio);
  const enPie = visitas.filter((v) => v.estado === "agendada" || v.estado === "confirmada");
  const sinAnotar = cuantosEn(enPie.filter((v) => Date.parse(v.fin ?? v.inicio) <= ahora.getTime()), mes, (v) => v.inicio);
  const proximas = enPie.filter((v) => Date.parse(v.inicio) >= ahora.getTime()).length;
  const activos = clientes.filter((c) => c.activo).length;
  const nuevos = cuantosEn(clientes, mes, (c) => c.created_at);
  // "Igual que el mes pasado" con cero y cero no dice nada.
  const comparado = (hay: number, habia: number) => (hay || habia ? { ...cambioEntre(hay, habia), contra } : null);

  return {
    ganado: {
      valor: plata.principal,
      nota: [plata.ademas && `y ${plata.ademas}`, deEste.length ? cuenta(deEste.length, "cierre", "cierres") : null].filter(Boolean).join(" · ") || (hayMonto(antes) ? null : "Sin cierres este mes"),
      cambio: este[moneda] || antes[moneda] ? { ...cambioEntre(este[moneda], antes[moneda], { dinero: moneda }), contra } : null,
      tendencia: conMovimiento(ultimosMeses(ahora, zona, 6).map((clave) => comisiones(delMes(cerrados, clave, zona, fechaCierre))[moneda])),
    },
    negociando: {
      valor: enJuego.principal,
      nota: negociando.n
        ? [enJuego.ademas && `y ${enJuego.ademas}`, soloRentas && "al mes", `${cuenta(negociando.n, "cliente", "clientes")}${deAlquiler ? `, ${deAlquiler} de alquiler` : ""}`].filter(Boolean).join(" · ")
        : "Nadie está negociando",
      cambio: null,
      tendencia: undefined,
    },
    nuevos: {
      valor: String(nuevos),
      nota: activos ? cuenta(activos, "activo en total", "activos en total") : "Todavía no tienes clientes activos",
      cambio: comparado(nuevos, cuantosEn(clientes, mes.antes, (c) => c.created_at)),
      tendencia: porSemana(clientes.map((c) => c.created_at)),
    },
    visitas: {
      valor: String(esteMes),
      nota: [sinAnotar && `${sinAnotar} sin anotar`, proximas && `${proximas} más en agenda`].filter(Boolean).join(" · ") || "Ninguna en agenda",
      cambio: comparado(esteMes, cuantosEn(hechas, mes.antes, (v) => v.inicio)),
      tendencia: porSemana(hechas.map((v) => v.inicio)),
    },
  };
}

/** Un cliente que está negociando: cuánto ofrece contra lo que pide la casa y cuánto le deja al corredor. */
export interface Trato {
  cliente: Cliente;
  casa: Pick<FilaCasa, "id" | "titulo" | "zona" | "estado"> | null;
  /** Lo que ofreció; null si todavía no ha dicho cuánto. */
  oferta: { monto: number; moneda: Moneda } | null;
  /** Cuándo la hizo (la última que quedó en su Historia); null si no se sabe. */
  ofrecio: string | null;
  /** Lo que pide la casa; null si no se sabe. */
  lista: { monto: number; moneda: Moneda } | null;
  /** -0,12 es "12 % menos de lo que pide". Null si no hay las dos cifras en la misma moneda. */
  diferencia: number | null;
  /** La casa ya se vendió o se alquiló: no suma en lo que puede entrar. */
  yaCerrada: boolean;
}

/** Los que negocian, primero los que más comisión dejan: los de dólares y después los de colones, que no se comparan. Los de una casa ya vendida, al final. */
export function tratosAbiertos(clientes: Cliente[], casas: Map<string, FilaCasa>, ofertas: Map<string, string>): Trato[] {
  return clientes
    .filter((c) => c.etapa === "negociando")
    .map((c): Trato => {
      const casa = casas.get(c.propiedad_interes_id ?? "") ?? null;
      const oferta = Number(c.oferta_monto ?? 0) > 0 ? { monto: Number(c.oferta_monto), moneda: monedaDe(c.oferta_moneda) } : null;
      const lista = Number(casa?.precio ?? 0) > 0 ? { monto: Number(casa!.precio), moneda: monedaDe(casa!.moneda) } : null;
      return {
        cliente: c,
        casa: casa && { id: casa.id, titulo: casa.titulo, zona: casa.zona, estado: casa.estado },
        oferta,
        ofrecio: oferta ? (ofertas.get(c.id) ?? null) : null,
        lista,
        diferencia: oferta && lista && oferta.moneda === lista.moneda ? (oferta.monto - lista.monto) / lista.monto : null,
        yaCerrada: casaYaCerrada(c),
      };
    })
    .sort((a, b) => Number(a.yaCerrada) - Number(b.yaCerrada) || Number(a.cliente.comision.moneda === "CRC") - Number(b.cliente.comision.moneda === "CRC") || b.cliente.comision.monto - a.cliente.comision.monto);
}

/** "12 % menos", "5 % más", "lo que pide". */
export function contraLista(diferencia: number | null): string | null {
  if (diferencia === null) return null;
  const pct = Math.round(Math.abs(diferencia) * 1000) / 10;
  if (pct === 0) return "lo que pide";
  return `${String(pct).replace(".", ",")} % ${diferencia < 0 ? "menos" : "más"}`;
}

/** "Laura Vargas", "Laura y Marco", "Laura, Marco y 2 más". */
export function aQuienes(clientes: { nombre: string | null; telefono: string }[]): string {
  const quien = (c: (typeof clientes)[number]) => c.nombre?.trim() || telefonoBonito(c.telefono);
  if (clientes.length === 1) return quien(clientes[0]!);
  return algunos(clientes.map((c) => nombreParaSaludar(c.nombre) ?? quien(c)));
}

export interface TrabajoAsistente {
  /** Uno por día, del más viejo a hoy: mensajes que contestó. */
  dias: { clave: string; nombre: string; titulo: string; valor: number }[];
  mensajes: number;
  hoy: number;
  visitas: number;
  clientes: number;
}

const CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

/** Lo que hizo la asistente en los últimos 7 días (hoy cuenta), con los mensajes de cada día. */
export function trabajoDeSemana(d: { mensajes: string[]; citasCreadas: string[]; clientes: Pick<Cliente, "created_at">[] }, ahora: Date, zona: string): TrabajoAsistente {
  const hoy = fechaLocal(ahora, zona);
  const tramo = { desde: aUtc(sumarDias(hoy, -6), 0, zona), hasta: ahora };
  const { casillas } = enCasillas(d.mensajes.map((cuando) => ({ cuando })), tramo, zona);
  const dias = casillas.map((c, i) => ({ clave: c.clave, nombre: i === casillas.length - 1 ? "hoy" : CORTOS[(hoy.diaSemana - (casillas.length - 1 - i) + 7) % 7]!, titulo: c.larga, valor: c.valor }));
  return {
    dias,
    mensajes: dias.reduce((s, x) => s + x.valor, 0),
    hoy: dias.at(-1)?.valor ?? 0,
    visitas: d.citasCreadas.filter((c) => enTramo(c, tramo)).length,
    clientes: d.clientes.filter((c) => enTramo(c.created_at, tramo)).length,
  };
}

/** Como en WhatsApp: la hora si es de hoy, "Ayer", el día si fue esta semana y si no "11 nov". */
export function cuandoCorto(iso: string, ahora: Date, zona: string, hora: (d: Date) => string): string {
  const d = new Date(iso);
  const dia = fechaLocal(d, zona);
  const hoy = fechaLocal(ahora, zona);
  const dias = diasEntreFechas(fechaIso(dia), fechaIso(hoy));
  if (dias <= 0) return hora(d);
  if (dias === 1) return "Ayer";
  if (dias < 7) return ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"][dia.diaSemana]!;
  const mes = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][dia.mes - 1]!;
  return `${dia.dia} ${mes}${dia.anio === hoy.anio ? "" : ` ${dia.anio}`}`;
}

/** "Buenos días", "Buenas tardes" o "Buenas noches" según su reloj. */
export function saludo(ahora: Date, zona: string): string {
  const h = minutosLocales(ahora, zona) / 60;
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

/** Esa hora de salida avisa que no le da tiempo («…: llegas 15 min tarde…», de `horasDeSalida`): va en rojo, como en la agenda. */
export const noLeDaTiempo = (salida: string): boolean => /: llegas \d+ min tarde/.test(salida);

/** Las visitas repartidas: las de hoy (hechas y por hacer) y las que vienen después. */
export function repartirVisitas<T extends { inicio: string }>(visitas: T[], ahora: Date, zona: string): { hoy: T[]; manana: T[]; despues: T[] } {
  const hoy = limitesDia(ahora, zona);
  const manana = limitesDia(ahora, zona, 1);
  const ms = (v: T) => Date.parse(v.inicio);
  return {
    hoy: visitas.filter((v) => ms(v) >= hoy.desde.getTime() && ms(v) < hoy.hasta.getTime()),
    manana: visitas.filter((v) => ms(v) >= manana.desde.getTime() && ms(v) < manana.hasta.getTime()),
    despues: visitas.filter((v) => ms(v) >= manana.hasta.getTime()),
  };
}
