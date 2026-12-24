"use server";

import { casaPropia, NO_SE_GUARDO } from "@/app/panel/clientes/guardar";
import { nombreCliente } from "@/lib/crm/casas";
import {
  avisoDelAnuncio,
  avisoDePrecio,
  avisoDeRecordatorios,
  avisoDeVisitas,
  dudaDeOtraVenta,
  dudaDePausar,
  dudaDePrecio,
  leerHasta,
  planearReserva,
  quedaAbierto,
  quienes,
  type PreviaDeVender,
} from "@/lib/crm/casas-ciclo";
import { visitasQueVienen } from "@/lib/crm/casas-detalle";
import { textoSePauso } from "@/lib/crm/casas-historia";
import { MOTIVOS_PAUSA, textoPausa } from "@/lib/crm/casas-marcas";
import { planearCierre, type PlanCierre } from "@/lib/crm/cerrar";
import { monedaDe } from "@/lib/crm/dinero";
import { nombreDelDia } from "@/lib/crm/seguimiento";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { casaCompleta } from "@/lib/panel/casas-datos";
import { ETIQUETA_ESTADO, leerPrecioCasa } from "@/lib/panel/formularios";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { enPalabras, esencialesQueFaltan } from "@/lib/propiedades/datos-casa";
import { esCodigoDelSitio, mandaElSitio, motivoDatosDelSitio } from "@/lib/sitio/casa-del-sitio";
import { estadoEnElSitio } from "@/lib/sitio/estado-portal";
import { reponerCiclo } from "./ciclo-deshacer";
import {
  anotarAparte,
  campo,
  cancelarVisitas,
  conCasa,
  devolverEstado,
  falla,
  guardarPersona,
  juntar,
  leerMarca,
  leerPersona,
  leerPrevia,
  listo,
  marcado,
  NO_ENCONTRE_CASA,
  pausarAnuncios,
  ponerEstado,
  ponerMarca,
  recordarOfrecerOtra,
  soltarReserva,
  type CasoCasa,
  type Persona,
} from "./ciclo-guardar";

// Vender, reservar, pausar, volver a ofrecer y cambiarle el precio a una casa, desde Mis casas y desde su ficha. Cada acción contesta
// con un `Resultado` (lib/panel/resultado.ts), comprueba con la sesión que la casa es del corredor, hace solo lo que la persona marcó,
// dice lo que dejó pendiente y se puede deshacer (`deshacerCiclo`). Las reglas están en lib/crm/casas-ciclo.ts; lo que escribe, en
// ciclo-guardar.ts.

const ASI_ES = "Sí, guardarlo así";
const ES_LA_MISMA = "Sí, es la misma persona";

/** Lo vendido o reservado aquí no cambia el sitio web: hay que hacerlo también allá. */
const alla = (c: CasoCasa) => !!c.vuelta.estado && esCodigoDelSitio(c.casa.codigo) && "Si en tu sitio sigue publicada, cámbiala también allá.";
/** Las visitas de otros que siguen en la agenda. */
const siguenVisitas = (c: CasoCasa, menos: string | null = null) =>
  avisoDeVisitas({ canceladas: [], fallaron: [], quedan: visitasQueVienen(c.detalle.visitas, c.ahora).filter((v) => v.clienteId !== menos), suyas: [] });

// --- Vender o alquilar --------------------------------------------------------------------------------------------------

/** Qué va a pasar si se vende (o se alquila), para enseñarlo antes de confirmar. No cambia nada. */
export async function previaDeVender(casaId: string): Promise<{ ok: true; previa: PreviaDeVender } | { ok: false; error: string }> {
  const { supabase, corredor } = await sesionConCorredor();
  try {
    const detalle = await casaCompleta(supabase, corredor, String(casaId));
    if (!detalle) return { ok: false, error: NO_ENCONTRE_CASA };
    return { ok: true, previa: (await leerPrevia({ supabase, corredor, detalle, ahora: new Date() })).previa };
  } catch (error) {
    falla(corredor.id, "previa_de_vender", error);
    return { ok: false, error: "No se pudo abrir. Vuelve a intentarlo." };
  }
}

const EN_BLANCO = { etapa: "nuevo", etapa_at: "", busca: {}, cierre_precio: null, cierre_comision: null, cierre_moneda: null, cierre_at: null, cierre_propiedad_id: null } as const;

type Comprador = { persona: Persona; plan: Extract<PlanCierre, { ok: true }> };

/** A quién se le anota la venta y con qué cifras, o por qué se marca la casa sin anotarla. */
async function leerComprador(c: CasoCasa, f: FormData, { quedaComo }: PreviaDeVender): Promise<{ falta: Resultado } | { sinAnotar: string } | Comprador> {
  const seguir = `Marcarla ${quedaComo} sin anotar a quién`;
  const leida = await leerPersona(c, f);
  if ("falta" in leida) return leida;
  if ("sinTelefono" in leida) {
    const texto = `Sin el teléfono de ${leida.sinTelefono} no se puede guardar a quién, y no cuenta en Resultados.`;
    return esSeguro(f) ? { sinAnotar: texto } : { falta: mal(texto, undefined, { seguir }) };
  }
  const { persona } = leida;
  const { cliente } = persona;
  const deOtra = cliente?.etapa === "cerrado" && cliente.cierre_propiedad_id !== c.casa.id ? await casaPropia(c, cliente.cierre_propiedad_id) : null;
  const yaTiene = cliente && dudaDeOtraVenta({ ...cliente, nombre: nombreCliente(cliente) }, c.casa.id, deOtra);
  if (yaTiene && !yaTiene.esEsta) {
    return esSeguro(f) ? { sinAnotar: yaTiene.texto } : { falta: mal(yaTiene.texto, undefined, { seguir, enlace: { href: `/panel/clientes/${cliente.id}`, texto: "Abrir su ficha" } }) };
  }
  const plan = planearCierre({
    escrito: { precio: campo(f, "precio"), moneda: f.has("moneda") ? monedaDe(campo(f, "moneda")) : c.casa.moneda, comision: campo(f, "comision"), fecha: campo(f, "fecha") },
    cliente: cliente ?? EN_BLANCO,
    casa: c.casa,
    operacionAntes: cliente?.cierre_propiedad_id ? c.casa.operacion : (cliente?.busca?.operacion ?? null),
    comisionPct: c.corredor.comision_pct,
    ahora: c.ahora,
    zona: c.corredor.zona_horaria,
  });
  if (!plan.ok) return { falta: mal(plan.motivo, plan.campo) };
  // Un solo sí las cubre: van todas juntas. Y sin decir el campo: salen al pie, y con él la ventana bajaba al campo y no se veían.
  const dudas = juntar(persona.duda, yaTiene?.texto, plan.duda);
  if (dudas && !esSeguro(f)) {
    const seguirCon = plan.duda || (persona.duda && yaTiene) ? ASI_ES : persona.duda ? ES_LA_MISMA : "Sí, es esta venta";
    return { falta: mal(dudas, undefined, { seguir: seguirCon }) };
  }
  return { persona, plan };
}

/** Lo que se le escribe y lo que se le anota. A quien se agrega ahora también le queda la casa como la que quería. */
function loDelComprador(c: CasoCasa, { persona, plan }: Comprador): [Record<string, unknown>, { tipo: "cierre"; texto: string }[]] {
  if (plan.tipo === "igual") return [{}, []];
  return [{ ...plan.cambios, ...(persona.cliente ? {} : { propiedad_interes_id: c.casa.id }) }, [{ tipo: "cierre", texto: plan.historia }]];
}

/** A quién quedó anotada, siempre con su nombre: si en la ventana estaba elegido otro, aquí se nota. */
function aQuien({ persona, plan }: Comprador, alquiler: boolean): string {
  const { cliente, frase } = persona;
  const nombre = cliente && nombreCliente(cliente);
  const sinRecordatorio = !!cliente?.seguimiento_fecha && plan.cambios.seguimiento_fecha === null;
  if (!frase) return `Se la ${alquiler ? "alquilaste" : "vendiste"} a ${nombre}${sinRecordatorio ? " y quité su recordatorio" : ""}.`;
  return juntar(frase, sinRecordatorio && `Quité el recordatorio de ${nombre}.`);
}

/**
 * La vende (o la alquila, según la casa) en un solo paso. `id`, `envio` y `quien`: "cliente" con `cliente` (id); "otra" con `nombre` y
 * `telefono`; o "corredor", si la cerró otro. `precio`, `moneda`, `comision` (monto o %, vacía = la de siempre) y `fecha` (vacía = hoy).
 * Casillas, con valor "si": `cancelar_visitas`, `avisar` (a quienes se les cancela), `bajar_anuncio` y `ofrecer_otra`. Y `seguro`.
 */
export async function venderCasa(f: FormData): Promise<Resultado> {
  return conCasa("vender_casa", f, async (c) => {
    const { previa, chats } = await leerPrevia(c);
    const { quedaComo, yaAnotada } = previa;
    const alquiler = quedaComo === "alquilada";
    if (yaAnotada) return mal(`${yaAnotada.texto} Para corregir el precio o la comisión, abre su ficha.`, undefined, { enlace: { href: yaAnotada.href, texto: `Abrir la ficha de ${yaAnotada.cliente}` } });
    const quien = campo(f, "quien");
    if (quien !== "cliente" && quien !== "otra" && quien !== "corredor") return mal(`Elige a quién se la ${alquiler ? "alquilaste" : "vendiste"}.`, "quien");
    const leido = quien === "corredor" ? null : await leerComprador(c, f, previa);
    if (leido && "falta" in leido) return leido.falta;
    const venta = leido && "plan" in leido ? leido : null;
    const marca = await leerMarca(c);

    // Primero la casa: si algo se corta en medio, el panel pide anotar la venta, y no sigue ofreciendo una casa vendida.
    const porQueNo = await ponerEstado(c, quedaComo);
    if (porQueNo) return mal(porQueNo);
    const cerro = venta && (await guardarPersona(c, venta.persona, "vender_casa", ...loDelComprador(c, venta)));
    if (venta && !cerro) {
      return mal((await devolverEstado(c)) ? NO_SE_GUARDO : `La casa quedó como ${quedaComo}, pero no pude anotar a quién. Vuelve a intentarlo.`);
    }
    const marcada = await ponerMarca(c, marca, quien === "corredor" ? "cerro.otro_corredor" : null);
    const { visitas, suyas, otros } = quedaAbierto(previa, cerro?.id ?? null);
    const cancelar = marcado(f, "cancelar_visitas");
    const { canceladas, fallaron } = await cancelarVisitas(c, cancelar ? visitas : [], chats, marcado(f, "avisar"));
    const anuncio = marcado(f, "bajar_anuncio") ? await pausarAnuncios(c) : null;
    const recordatorios = await recordarOfrecerOtra(c, marcado(f, "ofrecer_otra") ? otros : []);
    await soltarReserva(c, cerro?.id);

    return listo(
      c,
      juntar(
        venta ? venta.plan.aviso : `La casa quedó como ${quedaComo}${quien === "corredor" ? ", por otro corredor" : ""}.`,
        leido && "sinAnotar" in leido && `${alquiler ? "El alquiler no quedó anotado" : "La venta no quedó anotada"}. ${leido.sinAnotar}`,
        venta && aQuien(venta, alquiler),
        avisoDeVisitas({ canceladas, fallaron, quedan: cancelar ? [] : visitas, suyas }),
        recordatorios ? avisoDeRecordatorios(recordatorios) : "No pude ponerles el recordatorio: hazlo en la ficha de cada uno.",
        !marcada && quien === "corredor" && "No pude guardar que la cerró otro corredor: te voy a seguir pidiendo la venta.",
        // Al final, lo que le queda por hacer a ella fuera del panel.
        alla(c),
        avisoDelAnuncio(c.casa.anuncio.situacion, anuncio),
      ),
    );
  });
}

// --- Reservar ---------------------------------------------------------------------------------------------------------------

/** `id`, `envio`, `quien` ("cliente" con `cliente`, u "otra" con `nombre` y `telefono`; puede faltar), `hasta` (AAAA-MM-DD, opcional) y `seguro`. */
export async function reservarCasa(f: FormData): Promise<Resultado> {
  return conCasa("reservar_casa", f, async (c) => {
    const { casa } = c;
    if (casa.estado === "vendida" || casa.estado === "alquilada") return mal(`Esta casa ya está ${casa.estado}. Para reservarla, primero vuelve a ofrecerla.`);
    const hasta = leerHasta(campo(f, "hasta"), c.hoy);
    if (!hasta.ok) return mal(hasta.motivo, "hasta");
    const leida = campo(f, "quien") ? await leerPersona(c, f) : null;
    if (leida && "falta" in leida) return leida.falta;
    const persona = leida && "persona" in leida ? leida.persona : null;
    if (!persona && !esSeguro(f)) {
      const texto = leida && "sinTelefono" in leida ? `Sin el teléfono de ${leida.sinTelefono} no se puede guardar quién la reservó.` : "Elige quién la reservó.";
      return mal(texto, undefined, { seguir: "Reservarla sin decir quién" });
    }
    if (persona?.duda && !esSeguro(f)) return mal(persona.duda, undefined, { seguir: ES_LA_MISMA });
    const tenia = casa.reserva?.anotada ? casa.reserva : null;
    const misma = persona ? !!tenia && persona.cliente?.id === tenia.clienteId && hasta.valor === tenia.hasta : !tenia;
    if (casa.estado === "reservada" && misma) return bien("Ya estaba reservada así.");
    const marca = await leerMarca(c);

    const porQueNo = await ponerEstado(c, "reservada");
    if (porQueNo) return mal(porQueNo);
    const plan = persona && planearReserva({ cliente: persona.cliente, casa, hasta: hasta.valor, ahora: c.ahora.toISOString() });
    const quien = persona && plan && (await guardarPersona(c, persona, "reservar_casa", plan.cambios, plan.historia));
    if (persona && !quien) return mal((await devolverEstado(c)) ? NO_SE_GUARDO : "La casa quedó reservada, pero no pude guardar quién la reservó. Vuelve a intentarlo.");
    await ponerMarca(c, marca, null);
    const antes = await soltarReserva(c, quien?.id);

    return listo(
      c,
      juntar(
        quien ? `Reservada por ${quien.nombre}${hasta.valor ? ` hasta el ${nombreDelDia(hasta.valor, c.hoy)}` : ""}.` : "La casa quedó reservada.",
        !quien && hasta.valor && "Sin decir quién la reservó no se guarda hasta cuándo.",
        quien && !quien.anotado && "No pude anotarlo en su Historia: vuelve a reservarla para que quede quién.",
        antes && `Antes la tenía ${antes}.`,
        persona?.frase,
        plan?.aviso,
        alla(c),
        siguenVisitas(c, quien?.id),
      ),
    );
  });
}

/** Vuelve a estar en oferta. A quien la tenía reservada se le anota que ya no. */
async function volverAOfrecer(c: CasoCasa, ...frases: (string | false)[]): Promise<Resultado> {
  const marca = await leerMarca(c);
  const porQueNo = await ponerEstado(c, "activa");
  if (porQueNo) return mal(porQueNo);
  await ponerMarca(c, marca, null);
  await soltarReserva(c);
  const negocia = c.detalle.interesados.find((x) => x.id === c.casa.reserva?.clienteId && x.etapa === "negociando");
  const faltan = esencialesQueFaltan(c.detalle.ficha);
  return listo(
    c,
    juntar(
      "Listo, la casa vuelve a estar en oferta.",
      faltan.length > 0 && `Le falta ${enPalabras(faltan)}: a los clientes se les dice que lo confirmas tú.`,
      negocia && `${negocia.nombre} sigue en Negociando: cámbiale la etapa si ya no va.`,
      ...frases,
    ),
  );
}

const YA_EN_OFERTA = "La casa ya estaba en oferta.";

/** Se cayó la reserva: la casa vuelve a estar en oferta. Solo `id`. */
export async function quitarReserva(f: FormData): Promise<Resultado> {
  return conCasa("quitar_reserva", f, async (c) => {
    if (c.casa.estado === "activa") return bien(YA_EN_OFERTA);
    if (c.casa.estado !== "reservada") return mal(`Esta casa no está reservada: está ${ETIQUETA_ESTADO[c.casa.estado].toLowerCase()}.`);
    return volverAOfrecer(c);
  });
}

// --- Pausar y volver a ofrecer --------------------------------------------------------------------------------------------------

/** `id`, `motivo` (el `id` de MOTIVOS_PAUSA) y `seguro`: con visitas por venir pregunta antes, y no las cancela. */
export async function pausarCasa(f: FormData): Promise<Resultado> {
  return conCasa("pausar_casa", f, async (c) => {
    const { casa, detalle } = c;
    const motivo = MOTIVOS_PAUSA.find((m) => m.id === campo(f, "motivo"));
    if (!motivo) return mal("Elige por qué la pausas.", "motivo");
    if (casa.estado === "vendida" || casa.estado === "alquilada") return mal(`Esta casa ya está ${casa.estado}: no hace falta pausarla.`);
    const antes = await leerMarca(c);
    const marca = `pausa.${motivo.id}` as const;
    const yaPausada = casa.estado === "inactiva";
    if (yaPausada && antes?.marca === marca) return bien("Ya estaba pausada por eso.");
    const vienen = visitasQueVienen(detalle.visitas, c.ahora);
    if (!yaPausada && vienen.length && !esSeguro(f)) return mal(dudaDePausar(vienen), undefined, { seguir: "Pausarla igual" });
    const porQueNo = await ponerEstado(c, "inactiva");
    if (porQueNo) return mal(porQueNo);
    const marcada = await ponerMarca(c, antes, marca);
    if (yaPausada) return marcada ? listo(c, "Listo, cambié el motivo.") : mal(NO_SE_GUARDO);
    // Para saber después por qué no se les siguió hablando de ella.
    await anotarAparte(c, detalle.interesados.map((x) => x.id), textoSePauso(casa, textoPausa(marca)));
    await soltarReserva(c);
    return listo(
      c,
      juntar("La casa quedó pausada.", !marcada && "No pude guardar el motivo.", alla(c), siguenVisitas(c), avisoDelAnuncio(casa.anuncio.situacion, null)),
    );
  });
}

/** Una pausada, reservada, vendida o alquilada vuelve a estar en oferta. `id` y `seguro` (si tiene la venta anotada, pregunta antes). */
export async function reactivarCasa(f: FormData): Promise<Resultado> {
  return conCasa("reactivar_casa", f, async (c) => {
    const { estado, cierre } = c.casa;
    if (estado === "activa") return bien(YA_EN_OFERTA);
    if (estado === "vendida" && cierre && !esSeguro(f)) {
      return mal(`Tiene anotada la venta de ${cierre.cliente}. Si se cayó, quítala también en su ficha: aquí no se borra.`, undefined, {
        seguir: "Sí, volver a ofrecerla",
        enlace: { href: `/panel/clientes/${cierre.clienteId}`, texto: `Abrir la ficha de ${cierre.cliente}` },
      });
    }
    const leInteresa = estado === "inactiva" ? c.detalle.interesados.map((x) => x.nombre) : [];
    return volverAOfrecer(
      c,
      !!cierre && `${estado === "vendida" ? "La venta" : "El alquiler"} de ${cierre.cliente} sigue anotad${estado === "vendida" ? "a" : "o"}.`,
      leInteresa.length > 0 && `Puedes contárselo a ${quienes(leInteresa)}.`,
    );
  });
}

// --- El precio --------------------------------------------------------------------------------------------------------------------

/** `id`, `precio`, `moneda` (sin el campo, la que tenía) y `seguro`. En una casa que manda el sitio web, el precio se cambia allá. */
export async function cambiarPrecio(f: FormData): Promise<Resultado> {
  return conCasa("cambiar_precio", f, async (c) => {
    const { casa } = c;
    const moneda = f.has("moneda") ? monedaDe(campo(f, "moneda")) : casa.moneda;
    const leido = leerPrecioCasa(campo(f, "precio"), moneda, casa.operacion);
    if (!leido.ok) return mal(leido.motivo, "precio");
    if (leido.valor === null) return mal("Escribe el precio nuevo.", "precio");
    const nuevo = { precio: leido.valor, moneda };
    if (nuevo.precio === casa.precio && moneda === casa.moneda) return bien("Listo, ya estaba así.");
    if (mandaElSitio(await estadoEnElSitio(c.admin, c.corredor.id, casa.codigo))) return mal(motivoDatosDelSitio(["precio"]), "precio");
    const duda = dudaDePrecio(nuevo, casa);
    if (duda && !esSeguro(f)) return mal(duda, undefined, { seguir: ASI_ES });

    const { data, error } = await c.supabase.from("propiedades").update(nuevo).eq("corredor_id", c.corredor.id).eq("id", casa.id).select("precio, moneda").maybeSingle();
    if (error || !data) throw new ErrorDatos("cambiar_precio", error?.code ?? "sin_fila", "");
    c.vuelta.precio = { antes: { precio: casa.precio, moneda: casa.moneda }, despues: { precio: Number(data.precio), moneda: monedaDe(data.moneda as string) } };
    return listo(c, avisoDePrecio(nuevo, casa, { interesados: casa.enOferta ? c.detalle.interesados.map((x) => x.nombre) : [], anuncio: casa.anuncio.situacion }));
  });
}

/** Deja la casa, sus clientes, la agenda y el anuncio como estaban antes de cualquiera de estas acciones. `casa` y `vuelta`: lo que vino en `deshacer`. */
export async function deshacerCiclo(f: FormData): Promise<Resultado> {
  return reponerCiclo(f);
}
