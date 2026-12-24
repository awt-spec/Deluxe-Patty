import type { FilaCliente } from "./cartera";
import { contextoDe, type CasaDelCierre } from "./cerrar";
import { montoRaro, validarOfertaCon } from "./cierre";
import { montoClaro } from "./contable";
import { monedaDe, type Moneda } from "./dinero";

// La casa que le interesa a un cliente y lo que ofrece por ella: qué cambia, qué queda en la Historia y qué se le dice al corredor.
// Puro; lo que escribe está en app/panel/clientes/acciones.ts.

type Interesado = Pick<FilaCliente, "etapa" | "busca" | "oferta_monto" | "oferta_moneda" | "propiedad_interes_id">;

export type PlanOferta =
  | { ok: false; motivo: string }
  | { ok: true; cambios: Record<string, unknown>; historia: { tipo: "oferta" | "etapa" | "nota"; texto: string }[]; aviso: string; duda: string | null };

const ANTES_DE_NEGOCIAR = ["nuevo", "interesado", "visita"];

/** `casa`: la que queda (null = ninguna). `oferta`: lo escrito, vacío para quitarla; null si no se está cambiando. */
export function planearOferta(e: { cliente: Interesado; casa: CasaDelCierre | null; oferta: { monto: string; moneda: Moneda } | null; ahora: string }): PlanOferta {
  const { cliente: c, casa } = e;
  const cambios: Record<string, unknown> = {};
  const historia: { tipo: "oferta" | "etapa" | "nota"; texto: string }[] = [];
  const frases: string[] = [];
  let duda: string | null = null;

  const otraCasa = (casa?.id ?? null) !== c.propiedad_interes_id;
  if (otraCasa) {
    cambios.propiedad_interes_id = casa?.id ?? null;
    frases.push(casa ? `Listo, le interesa «${casa.titulo}».` : "Listo, quité la casa que le interesaba.");
  }

  const tenia = c.oferta_monto === null ? null : { monto: Number(c.oferta_monto), moneda: monedaDe(c.oferta_moneda) };
  const contexto = contextoDe(casa, c.busca);
  const leida = e.oferta ? validarOfertaCon(e.oferta.monto, e.oferta.moneda, contexto) : null;
  if (leida && !leida.ok) return leida;
  // El campo enseña en gris lo que piden por la casa: sin escribir nada parece puesto, y «ya estaba así» se leía como anotada.
  if (leida && leida.valor === null && !tenia) return { ok: false, motivo: "Escribe cuánto ofreció." };
  const nueva = !e.oferta || !leida ? tenia : leida.valor === null ? null : { monto: leida.valor, moneda: e.oferta.moneda };

  if (nueva && (nueva.monto !== tenia?.monto || nueva.moneda !== tenia.moneda)) {
    Object.assign(cambios, { oferta_monto: nueva.monto, oferta_moneda: nueva.moneda });
    duda = montoRaro(nueva.monto, nueva.moneda, contexto);
    historia.push({ tipo: "oferta", texto: `Oferta de ${montoClaro(nueva.monto, nueva.moneda)}${casa ? ` por ${casa.titulo}` : ""}` });
    frases.push(`Anoté su oferta de ${montoClaro(nueva.monto, nueva.moneda)}${contexto.operacion === "alquiler" ? " al mes" : ""}.`);
    // Solo una oferta nueva lo mueve: si lo regresaron a mano, cambiarle la casa no lo vuelve a pasar.
    if (ANTES_DE_NEGOCIAR.includes(c.etapa)) {
      Object.assign(cambios, { etapa: "negociando", etapa_at: e.ahora });
      historia.push({ tipo: "etapa", texto: "Pasó a Negociando" });
      frases.push("Pasó a Negociando.");
    }
  } else if (tenia && !nueva) {
    cambios.oferta_monto = null;
    historia.push({ tipo: "nota", texto: `Se quitó su oferta de ${montoClaro(tenia.monto, tenia.moneda)}` });
    frases.push(`Quité su oferta de ${montoClaro(tenia.monto, tenia.moneda)}.`);
  } else if (tenia && otraCasa) {
    frases.push(`Su oferta de ${montoClaro(tenia.monto, tenia.moneda)} sigue anotada: cámbiala si era por otra casa.`);
  }
  return { ok: true, cambios, historia, aviso: frases.join(" ") || "Listo, ya estaba así.", duda };
}
