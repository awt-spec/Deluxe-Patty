import { miles } from "../panel/formato-panel";
import { montoEscrito } from "../propiedades/datos-casa";
import type { Casa } from "./casas";
import type { PreviaDeVender, VisitaAbierta } from "./casas-ciclo";
import { validarCierre } from "./cierre";
import { liquidacionCierre, porcentaje, type FilaContable } from "./contable";
import { montoExacto, type Moneda } from "./dinero";
import { NOMBRE_ETAPA, type Etapa } from "./perfil";

// Lo que enseñan las ventanas de vender, reservar y cambiarle el precio a una casa mientras se llenan (app/panel/propiedades/ciclo.tsx):
// quién es cada persona, con qué precio se abre, qué gana ella y qué cambia. Puro; lo que se guarda lo deciden las acciones.

/** Lo que ya se nota por lo que hizo: después de «La visitó», «Interesado» no agrega nada. */
const SE_SABE: Etapa[] = ["nuevo", "interesado", "visita"];

/** «…, 2:00» en un renglón y «p. m.» en otro no se lee bien. */
const horaJunta = (cuando: string) => cuando.replace(/(\d) ([ap]\.) (m\.)/g, "$1\u00a0$2\u00a0$3");

/** Para reconocer a alguien en la lista: "La reservó · Ofreció $420.000, 7 % menos que el precio". `viene`: cuándo la visita. */
export function deQuien(c: { etapa: Etapa; reservo?: boolean; visito?: boolean; oferta: { texto: string } | null; viene?: string }): string {
  const partes = [c.reservo && "La reservó", c.oferta && `Ofreció ${c.oferta.texto}`, c.visito && "La visitó", c.viene && `La visita ${horaJunta(c.viene)}`].filter(Boolean);
  if (!partes.length) return c.etapa === "visita" ? "En visitas" : NOMBRE_ETAPA[c.etapa];
  return (partes.length > 1 || SE_SABE.includes(c.etapa) ? partes : [...partes, NOMBRE_ETAPA[c.etapa]]).join(" · ");
}

/** Los nombres de esas visitas, cada persona una sola vez aunque tenga dos. */
export function personasDe(visitas: Pick<VisitaAbierta, "clienteId" | "cliente">[]): string[] {
  return [...new Map(visitas.map((v) => [v.clienteId, v.cliente])).values()];
}

export interface PrecioEnElCampo {
  precio: string;
  moneda: Moneda;
}

/** El precio con que se abre: lo que ofreció esa persona o, si no ofreció, el de la casa. */
export function precioPropuesto({ casa, candidatos }: Pick<PreviaDeVender, "casa" | "candidatos">, clienteId: string | null): PrecioEnElCampo {
  const oferta = candidatos.find((c) => c.id === clienteId)?.oferta;
  const [monto, moneda] = oferta ? [oferta.monto, oferta.moneda] : [casa.precio, casa.moneda];
  return { precio: monto === null ? "" : miles(monto, Number.isInteger(monto) ? 0 : 2), moneda };
}

/** «372 mil» y «₡95 millones», como los entiende el servidor: la cifra completa y la moneda que se escribió con ella. */
export function comoCifra({ precio, moneda }: PrecioEnElCampo): PrecioEnElCampo {
  const dicho = montoEscrito(precio);
  return { precio: dicho.cifra, moneda: dicho.moneda ?? moneda };
}

/** La cuenta con lo que va escrito: lo que se cobró, la comisión y lo que se factura. null mientras no se entienda. */
export function cuentaDeVender({ casa, comisionPct }: Pick<PreviaDeVender, "casa" | "comisionPct">, escrito: PrecioEnElCampo & { comision: string }): { filas: FilaContable[]; moneda: Moneda } | null {
  const { precio, moneda } = comoCifra(escrito);
  const contexto = { operacion: casa.operacion, lista: { precio: casa.precio, moneda: casa.moneda } };
  const leido = validarCierre(precio, escrito.comision, moneda, contexto);
  if (!leido.ok) return null;
  return { filas: liquidacionCierre({ precioFinal: leido.precio, moneda, comision: leido.comision, comisionPct, ...contexto }).filas, moneda };
}

/** "Ana (mañana, 10:00 a. m.), Luis (el viernes 26 de diciembre, 3:00 p. m.) y 2 más". */
export function lasVisitas(visitas: Pick<VisitaAbierta, "cliente" | "cuando">[], tope = 3): string {
  const partes = visitas.slice(0, visitas.length > tope + 1 ? tope : visitas.length).map((v) => `${v.cliente} (${horaJunta(v.cuando)})`);
  if (partes.length < visitas.length) partes.push(`${visitas.length - partes.length} más`);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : (partes[0] ?? "");
}

/** "Baja 7 % ($30.000)". null si queda igual, si no tenía precio o si cambia de moneda: esas no se comparan. */
export function cambioDePrecio(nuevo: { precio: number; moneda: Moneda }, casa: Pick<Casa, "precio" | "moneda">): string | null {
  if (casa.precio === null || nuevo.moneda !== casa.moneda || nuevo.precio === casa.precio) return null;
  const diferencia = nuevo.precio - casa.precio;
  const pct = Math.round(Math.abs(diferencia / casa.precio) * 1000) / 10;
  return `${diferencia < 0 ? "Baja" : "Sube"} ${porcentaje(pct)} (${montoExacto(Math.abs(diferencia), casa.moneda)})`;
}
