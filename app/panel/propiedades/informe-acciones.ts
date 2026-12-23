"use server";

import { diaConAnio } from "@/lib/agenda/formato";
import type { Corredor } from "@/lib/datos/tipos";
import { pdfInforme } from "@/lib/fichas/informe-dueno";
import { compradoresDe, informeDueno, revisarElegido, textoInforme, type ElegidoInforme, type InformeDueno } from "@/lib/fichas/informe-texto";
import { fotosPropias } from "@/lib/fotos/origen";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { casaCompleta } from "@/lib/panel/casas-datos";
import { nombreArchivo } from "@/lib/panel/nombre-archivo";
import { PERIODOS, rangoDe } from "@/lib/panel/periodos";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { hayTurnoPorMinuto } from "@/lib/panel/turno-ia";
import { fotoParaDibujar, logoParaDibujar } from "@/lib/redes/foto-imagen";
import { fotosParaRedes } from "@/lib/redes/fotos";
import { NO_ENCONTRE_CASA } from "./ciclo-guardar";

// El informe para el dueño de una casa: qué se le puede contar, el mensaje para su WhatsApp y el PDF. No guarda ni manda nada: ella lo
// copia, abre el WhatsApp del dueño o descarga el PDF. Lo que ella dejó vuelve aquí para los dos: las cifras se sacan otra vez de la base y
// el texto se limpia otra vez de compradores, porque en el navegador no están sus nombres.

const PDF_POR_MINUTO = 6;
/** La portada se dibuja a 186 × 124 puntos: con esto se ve nítida impresa y el archivo no pesa. */
const PORTADA = { ancho: 900, alto: 900 };
const QUITE = "Quité un nombre, un teléfono o una cifra que podía decir quién es un comprador.";

type Fallo = { ok: false; error: string };

export type InformePreparado = { ok: true; informe: InformeDueno; dueno: { nombre: string | null; telefono: string | null } | null } | Fallo;
export type PdfDelInforme = { ok: true; datos: string; nombre: string; aviso?: string } | Fallo;
export type TextoDelInforme = { ok: true; texto: string; aviso?: string } | Fallo;
export interface PedidoInforme extends ElegidoInforme {
  id: string;
  periodo: string;
}

async function informeDe(id: unknown, periodo: unknown) {
  const { supabase, corredor: suyo } = await sesionConCorredor();
  const corredor = suyo as Corredor;
  const leer = async () => {
    const [ahora, zona] = [new Date(), corredor.zona_horaria];
    const casa = await casaCompleta(supabase, corredor, String(id ?? ""), ahora);
    if (!casa) return null;
    const cual = PERIODOS.find((p) => p.valor === periodo)?.valor ?? "30";
    return { casa, informe: informeDueno(casa, rangoDe(cual, ahora, zona), { ahora, zona }), fecha: diaConAnio(ahora, zona) };
  };
  return { corredor, leer };
}

const fallo = (corredorId: string, e: unknown, error: string): Fallo => {
  console.error(JSON.stringify({ evento: "error_informe_dueno", corredorId, error: errorSeguro(e) }));
  return { ok: false, error };
};

/** Lo que se le puede contar al dueño en ese periodo: "30", "90", "mes", "mes_pasado", "anio", "todo". */
export async function prepararInforme(casaId: string, periodo = "30"): Promise<InformePreparado> {
  const { corredor, leer } = await informeDe(casaId, periodo);
  try {
    const leido = await leer();
    if (!leido) return { ok: false, error: NO_ENCONTRE_CASA };
    const { informe, casa } = leido;
    return { ok: true, informe, dueno: casa.dueno && { nombre: casa.dueno.nombre, telefono: casa.dueno.telefono } };
  } catch (e) {
    return fallo(corredor.id, e, "No pude preparar el informe. Vuelve a intentarlo.");
  }
}

/** El mensaje para el WhatsApp del dueño con lo que ella dejó. */
export async function textoDelInforme(pedido: PedidoInforme): Promise<TextoDelInforme> {
  const { corredor, leer } = await informeDe(pedido?.id, pedido?.periodo);
  try {
    const leido = await leer();
    if (!leido) return { ok: false, error: NO_ENCONTRE_CASA };
    const { casa, informe } = leido;
    const { elegido, quite } = revisarElegido(pedido, compradoresDe(casa));
    return { ok: true, texto: textoInforme(informe, elegido, casa.dueno?.nombre ?? null), ...(quite ? { aviso: QUITE } : {}) };
  } catch (e) {
    return fallo(corredor.id, e, "No pude armar el mensaje. Vuelve a intentarlo.");
  }
}

/** El PDF en base64 con lo que ella dejó. */
export async function pdfDelInforme(pedido: PedidoInforme): Promise<PdfDelInforme> {
  const { corredor, leer } = await informeDe(pedido?.id, pedido?.periodo);
  try {
    const leido = await leer();
    if (!leido) return { ok: false, error: NO_ENCONTRE_CASA };
    if (!(await hayTurnoPorMinuto("informe_dueno", corredor.id, PDF_POR_MINUTO))) return { ok: false, error: "Muchos informes seguidos. Espera un minuto." };
    const { casa, informe, fecha } = leido;
    const { elegido, quite } = revisarElegido(pedido, compradoresDe(casa));
    const [portada] = fotosParaRedes(casa.ficha.fotos, corredor, fotosPropias);
    const [foto, logo] = await Promise.all([portada ? fotoParaDibujar(portada.mejorada_url ?? portada.url, PORTADA, "inside") : null, logoParaDibujar(corredor.marca?.logoSobreProfundo)]);
    if (foto && !foto.ok) console.error(JSON.stringify({ evento: "foto_de_informe_no_usada", corredorId: corredor.id, motivo: foto.motivo, error: foto.error }));
    const pdf = await pdfInforme({ informe, elegido, marca: corredor.marca ?? null, corredor: corredor.nombre, dueno: casa.dueno?.nombre?.trim() || null, fecha, logo, foto: foto?.ok ? foto.src : null });
    const avisos = [quite && QUITE, foto && !foto.ok && "Salió sin la foto: no se pudo bajar."].filter(Boolean);
    return { ok: true, datos: pdf.toString("base64"), nombre: nombreArchivo(`Cómo va ${informe.casa.titulo}`, "pdf"), ...(avisos.length ? { aviso: avisos.join(" ") } : {}) };
  } catch (e) {
    return fallo(corredor.id, e, "No pude armar el PDF. Vuelve a intentarlo.");
  }
}
