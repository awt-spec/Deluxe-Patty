"use server";

import { revalidatePath } from "next/cache";
import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { ANOTAR, TEXTO_MAXIMO, type TipoActividad } from "@/lib/crm/actividades";
import { avisoZonas, leerBusca } from "@/lib/crm/busca";
import { avisoCasaSigue, contextoDe, dudaDeOtroCierre, planearCierre, type CasaDelCierre } from "@/lib/crm/cerrar";
import { leerClienteNuevo, leerCorreo, leerNombre, leerTelefono, ORIGENES } from "@/lib/crm/datos-cliente";
import { monedaDe } from "@/lib/crm/dinero";
import { leerMotivo, nombreCorto, planearEtapa } from "@/lib/crm/etapas";
import { planearOferta } from "@/lib/crm/oferta";
import { ETAPAS, telefonoBonito, type Etapa } from "@/lib/crm/perfil";
import { avisoRecordatorio, enDias, leerDiaRecordatorio, leerDias, nombreDelDia, PEDIR_RECOMENDACION, planearCumplido } from "@/lib/crm/seguimiento";
import { planDeUnir } from "@/lib/crm/unir";
import { LIMITES, limpiarTexto, normalizarTelefono, textoLibre } from "@/lib/panel/formularios";
import { bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  anotarEn,
  casaPropia,
  clienteConTelefono,
  conCliente,
  escribir,
  guardar,
  leerCliente,
  listo,
  marcarCasa,
  NO_SE_GUARDO,
  registrar,
  reponer,
  unir,
  visitasAlTerminar,
  type Caso,
} from "./guardar";

// Todo lo que el corredor cambia de un cliente. Cada acción recibe el formulario con `cliente` (el id; las pantallas viejas mandan
// `id`), comprueba con la sesión que es suyo y contesta con un Resultado. Las reglas están en lib/crm; escribir y deshacer, en
// guardar.ts. Todas ofrecen Deshacer (con `deshacerCambio`), menos agregar y unir. Ninguna le escribe al cliente.

const NO_ENCONTRE_CASA = "No encontré esa casa. Elígela otra vez.";
/** El botón con el que se confirma un monto raro. */
const ASI_ES = "Sí, guardarlo así";
/** Dos veces lo mismo en este rato es un doble toque. */
const DOBLE_TOQUE_MS = 10_000;

const texto = (f: FormData, k: string) => limpiarTexto(f.get(k)).trim();
const marcado = (f: FormData, k: string) => f.get(k) === "si";
/** Las frases de un aviso, sin las que no aplican. */
const juntar = (...frases: (string | null | undefined | false)[]) => frases.filter(Boolean).join(" ");
const comoSeLlama = (c: Pick<Caso["cliente"], "nombre" | "telefono">) => nombreCorto(c.nombre) ?? telefonoBonito(c.telefono);

/** La casa del campo `casa` (vacío = ninguna) o, si el formulario no lo trae, la de `actual`. */
async function casaElegida(c: Caso, f: FormData, actual: string | null) {
  const id = f.has("casa") ? texto(f, "casa") : actual;
  const casa = id ? await casaPropia(c, id) : null;
  return id && !casa ? { ok: false as const } : { ok: true as const, casa };
}

/** Lo que busca, diciendo si compra o alquila: lo que dijo él o, si no, lo que se ofrece de la casa que le interesa. Es lo que dice su ficha. */
async function buscaDe(c: Caso): Promise<Caso["cliente"]["busca"]> {
  const { busca, propiedad_interes_id } = c.cliente;
  if (busca?.operacion) return busca;
  const casa = await casaPropia(c, propiedad_interes_id);
  return casa ? { ...busca, operacion: casa.operacion === "alquiler" ? "alquiler" : "venta" } : busca;
}

/** Lo que hay que preguntar si otro cliente ya cerró con esa casa. */
async function conOtroCierre(c: Caso, casa: CasaDelCierre): Promise<string | null> {
  const { data, error } = await c.supabase
    .from("contactos")
    .select("id, nombre, telefono, cierre_precio, cierre_moneda, cierre_at, etapa_at")
    .eq("corredor_id", c.corredor.id)
    .eq("etapa", "cerrado")
    .eq("cierre_propiedad_id", casa.id);
  if (error) registrar("leer_cierres", c.corredor.id, error.code);
  const otro = data?.find((x) => x.id !== c.cliente.id);
  if (!otro) return null;
  return dudaDeOtroCierre(casa, { nombre: comoSeLlama(otro), precio: otro.cierre_precio, moneda: otro.cierre_moneda, cuando: otro.cierre_at ?? otro.etapa_at }, { hoy: c.hoy, zona: c.corredor.zona_horaria });
}

/** Lo mismo se anotó hace un momento: es un doble toque. */
async function recienAnotado(c: Caso, tipo: TipoActividad, cuerpo: string): Promise<boolean> {
  const { data } = await c.supabase
    .from("actividades")
    .select("created_at")
    .eq("corredor_id", c.corredor.id)
    .eq("contacto_id", c.cliente.id)
    .eq("tipo", tipo)
    .eq("texto", cuerpo)
    .eq("autor", "corredor")
    .order("created_at", { ascending: false })
    .limit(1);
  return !!data?.some((a) => c.ahora.getTime() - Date.parse(a.created_at as string) < DOBLE_TOQUE_MS);
}

// ---- Etapa y venta

/** `etapa` y, al perderlo, `motivo` y `cancelar_visitas=si`. Pregunta antes de anular una venta o de regresar a quien ya ofreció. */
export async function cambiarEtapa(f: FormData): Promise<Resultado> {
  return conCliente(f, async (c) => {
    const etapa = texto(f, "etapa") as Etapa;
    if (!ETAPAS.includes(etapa)) return mal("Elige una etapa.", "etapa");
    const motivo = leerMotivo(texto(f, "motivo"));
    if (!motivo.ok) return mal(motivo.motivo, "motivo");
    const casa = await casaPropia(c, c.cliente.cierre_propiedad_id);
    const operacion = c.cliente.etapa === "cerrado" ? contextoDe(casa, await buscaDe(c)).operacion : null;
    const plan = planearEtapa(c.cliente, etapa, { motivo: motivo.valor, operacion, ahora: c.ahora.toISOString() });
    if (plan.tipo === "igual") return bien(plan.aviso);
    if (plan.duda && !esSeguro(f)) return mal(plan.duda.texto, undefined, { seguir: plan.duda.seguir });
    const hecho = await escribir(c, "cambiar_etapa", plan.cambios);
    if (!hecho) return mal(NO_SE_GUARDO);
    for (const h of plan.historia) await anotarEn(c, hecho, h.tipo, h.texto);
    const termino = etapa === "perdido" || etapa === "cerrado";
    return listo(
      c,
      hecho,
      juntar(
        plan.aviso,
        c.cliente.etapa === "cerrado" && avisoCasaSigue(casa),
        termino && (await visitasAlTerminar(c, hecho, { cancelar: marcado(f, "cancelar_visitas"), casa: null })),
      ),
    );
  });
}

/**
 * Anota la venta o el alquiler en un solo paso, o corrige el que ya tenía. `precio`, `moneda`, `comision` (% o monto; vacía, la de
 * siempre), `casa` (vacía = ninguna; sin el campo, la que ya tenía) y `fecha` (AAAA-MM-DD; sin ella, hoy o la que ya tenía). Con "si":
 * `casa_cerrada` la marca vendida o alquilada, `cancelar_visitas` cancela las que vienen a esa casa y `dejar_recordatorio` no quita el
 * que tenía. `seguimiento_dias` y `seguimiento_nota` ponen uno nuevo, para pedirle que lo recomiende.
 */
export async function cerrarVenta(f: FormData): Promise<Resultado> {
  return conCliente(f, async (c) => {
    const { cliente } = c;
    const corrige = cliente.etapa === "cerrado" && cliente.cierre_precio !== null;
    const [anterior, elegida, busca] = await Promise.all([
      casaPropia(c, cliente.cierre_propiedad_id),
      casaElegida(c, f, corrige ? cliente.cierre_propiedad_id : cliente.propiedad_interes_id),
      buscaDe(c),
    ]);
    if (!elegida.ok) return mal(NO_ENCONTRE_CASA, "casa");
    const { casa } = elegida;
    const plan = planearCierre({
      escrito: { precio: texto(f, "precio"), moneda: monedaDe(texto(f, "moneda")), comision: texto(f, "comision"), fecha: texto(f, "fecha") },
      cliente: { ...cliente, busca },
      casa,
      operacionAntes: contextoDe(anterior, busca).operacion,
      comisionPct: c.corredor.comision_pct,
      ahora: c.ahora,
      zona: c.corredor.zona_horaria,
    });
    if (!plan.ok) return mal(plan.motivo, plan.campo);
    const nota = textoLibre(f.get("seguimiento_nota"), LIMITES.nota, "Lo que tienes que hacer");
    if (!nota.ok) return mal(nota.motivo, "seguimiento_nota");
    if (!esSeguro(f)) {
      const yaEra = corrige && cliente.cierre_propiedad_id === casa?.id;
      const duda = juntar(plan.duda, casa && !yaEra && (await conOtroCierre(c, casa)));
      if (duda) return mal(duda, undefined, { seguir: ASI_ES });
    }

    const dias = leerDias(f.get("seguimiento_dias"));
    const proximo = dias ? enDias(c.hoy, dias) : null;
    const elQueTenia = { seguimiento_fecha: cliente.seguimiento_fecha, seguimiento_nota: cliente.seguimiento_nota };
    const columnas: Record<string, unknown> = {
      ...(plan.tipo === "igual" ? {} : plan.cambios),
      ...(proximo ? { seguimiento_fecha: proximo, seguimiento_nota: nota.valor ?? PEDIR_RECOMENDACION } : marcado(f, "dejar_recordatorio") ? elQueTenia : {}),
    };
    const hecho = await escribir(c, "cerrar_venta", columnas);
    if (!hecho) return mal(NO_SE_GUARDO);
    if (plan.tipo !== "igual") await anotarEn(c, hecho, "cierre", plan.historia);
    const cancelar = marcado(f, "cancelar_visitas");
    const ademas = juntar(
      cliente.seguimiento_fecha && columnas.seguimiento_fecha === null && "Quité su recordatorio.",
      // «Te lo recuerdo» no dice qué: aquí no se acaba de escribir la nota.
      proximo && (nota.valor ? avisoRecordatorio(proximo, c.hoy) : `El ${nombreDelDia(proximo, c.hoy)} te recuerdo pedirle que te recomiende.`),
      marcado(f, "casa_cerrada") && casa && (await marcarCasa(c, hecho, casa, casa.operacion === "alquiler" ? "alquilada" : "vendida")),
      anterior?.id !== casa?.id && avisoCasaSigue(anterior),
      (plan.tipo === "nuevo" || cancelar) && (await visitasAlTerminar(c, hecho, { cancelar, casa: casa?.id ?? null })),
    );
    // Si solo se marcó la casa, que el cierre ya estaba así no viene al caso.
    return listo(c, hecho, juntar(plan.tipo === "igual" && ademas ? "Listo." : plan.aviso, ademas));
  });
}

// ---- Lo que le interesa y lo que busca

async function anotarInteres(c: Caso, f: FormData, conOferta: boolean): Promise<Resultado> {
  const elegida = await casaElegida(c, f, c.cliente.propiedad_interes_id);
  if (!elegida.ok) return mal(NO_ENCONTRE_CASA, "casa");
  const plan = planearOferta({
    cliente: c.cliente,
    casa: elegida.casa,
    oferta: conOferta && f.has("oferta") ? { monto: texto(f, "oferta"), moneda: monedaDe(texto(f, "oferta_moneda")) } : null,
    ahora: c.ahora.toISOString(),
  });
  if (!plan.ok) return mal(plan.motivo, "oferta");
  if (plan.duda && !esSeguro(f)) return mal(plan.duda, undefined, { seguir: ASI_ES });
  return guardar(c, "anotar_oferta", plan);
}

/** `casa` (vacía = ninguna) y `oferta` con `oferta_moneda` (vacía la quita): cambia lo que venga. Una oferta nueva lo pasa a Negociando. */
export async function guardarOportunidad(f: FormData): Promise<Resultado> {
  return conCliente(f, (c) => anotarInteres(c, f, true));
}

/** "Es la que le interesa": solo `casa` (vacía = ninguna). La oferta que tenía no se toca. */
export async function marcarInteres(f: FormData): Promise<Resultado> {
  if (!f.has("casa")) return mal("Elige la casa que le interesa.", "casa");
  return conCliente(f, (c) => anotarInteres(c, f, false));
}

/** Qué busca: los campos de `leerBusca`. Cambia solo los que vengan. */
export async function guardarBusca(f: FormData): Promise<Resultado> {
  return conCliente(f, async (c) => {
    const leida = leerBusca(f, c.cliente.busca ?? {});
    if (!leida.ok) return mal(leida.motivo, leida.campo);
    if (leida.duda && !esSeguro(f)) return mal(leida.duda, undefined, { seguir: ASI_ES });
    return guardar(c, "guardar_busca", { cambios: { busca: leida.busca }, aviso: juntar("Listo, guardé lo que busca.", avisoZonas(leida.desconocidas)) });
  });
}

// ---- Sus datos y notas

/** Por qué no se le puede poner ese teléfono, o null si se puede. */
async function noSePone(c: Caso, telefono: string): Promise<Resultado | null> {
  const { data, error } = await c.supabase
    .from("conversaciones")
    .select("id")
    .eq("corredor_id", c.corredor.id)
    .eq("contacto_id", c.cliente.id)
    .not("ultimo_mensaje_cliente_at", "is", null)
    .limit(1);
  if (error) {
    registrar("leer_chat", c.corredor.id, error.code);
    return mal(NO_SE_GUARDO);
  }
  if (data.length) return mal("Ya te escribió desde el número que tiene. Si ahora usa otro, agrégalo como cliente nuevo y únelo con este.", "telefono");
  const ya = await clienteConTelefono(c.supabase, c.corredor.id, telefono);
  if (!ya) return null;
  if (ya.es_corredor) return mal("Ese es tu propio número.", "telefono");
  return mal(`Ya tienes a ${comoSeLlama(ya)} con ese teléfono.`, "telefono", { enlace: { href: `/panel/clientes/${ya.id}`, texto: "Abrir su ficha" } });
}

/**
 * `nombre`, `email`, `telefono` y `origen`: cambia los que vengan. El teléfono, solo a quien nunca ha escrito (por él se sabe de quién es
 * cada mensaje); cómo llegó, salvo a quien trajo un anuncio, que eso se sabe de seguro.
 */
export async function guardarContacto(f: FormData): Promise<Resultado> {
  return conCliente(f, async (c) => {
    const cambios: Record<string, unknown> = {};
    if (f.has("nombre")) {
      const nombre = leerNombre(f.get("nombre"));
      if (!nombre.ok) return mal(nombre.motivo, "nombre");
      if (!nombre.valor && c.cliente.nombre) return mal("Escribe su nombre: no se puede quedar sin uno.", "nombre");
      cambios.nombre = nombre.valor;
    }
    if (f.has("email")) {
      const email = leerCorreo(f.get("email"));
      if (!email.ok) return mal(email.motivo, "email");
      cambios.email = email.valor;
    }
    if (f.has("telefono")) {
      const telefono = leerTelefono(f.get("telefono"));
      if (!telefono.ok) return mal(telefono.motivo, "telefono");
      if (telefono.valor !== c.cliente.telefono) {
        const no = await noSePone(c, telefono.valor);
        if (no) return no;
        cambios.telefono = telefono.valor;
      }
    }
    if (f.has("origen") && !c.cliente.anuncio_id) {
      const origen = ORIGENES.find((o) => o.valor === f.get("origen"));
      if (!origen) return mal("Elige cómo llegó.", "origen");
      cambios.origen = origen.valor;
    }
    return guardar(c, "guardar_contacto", { cambios, aviso: "Listo, guardé sus datos." });
  });
}

/** Solo `notas` (vacías las borra). */
export async function guardarNotas(f: FormData): Promise<Resultado> {
  return conCliente(f, async (c) => {
    const notas = textoLibre(f.get("notas"), LIMITES.notas, "Las notas");
    if (!notas.ok) return mal(notas.motivo, "notas");
    return guardar(c, "guardar_notas", { cambios: { notas: notas.valor }, aviso: notas.valor ? "Listo, guardé tus notas." : "Listo, borré las notas." });
  });
}

// ---- Recordatorio e Historia

/** `dias` (1, 3, 7 o 30) o `fecha` (AAAA-MM-DD), y `nota` (sin el campo, la que ya tenía). `quitar=si` lo quita sin darlo por hecho. */
export async function guardarSeguimiento(f: FormData): Promise<Resultado> {
  return conCliente(f, async (c) => {
    const { seguimiento_fecha: actual, seguimiento_nota } = c.cliente;
    if (marcado(f, "quitar")) return guardar(c, "quitar_recordatorio", { cambios: { seguimiento_fecha: null, seguimiento_nota: null }, aviso: "Listo, quité su recordatorio." });
    const dia = leerDiaRecordatorio({ dias: texto(f, "dias"), fecha: f.has("fecha") ? texto(f, "fecha") : (actual ?? ""), hoy: c.hoy, actual });
    if (!dia.ok) return mal(dia.motivo, "fecha");
    const nota = textoLibre(f.has("nota") ? f.get("nota") : seguimiento_nota, LIMITES.nota, "Lo que tienes que hacer");
    if (!nota.ok) return mal(nota.motivo, "nota");
    if (dia.duda && !esSeguro(f)) return mal(dia.duda, undefined, { seguir: "Sí, ese día" });
    return guardar(c, "guardar_recordatorio", { cambios: { seguimiento_fecha: dia.fecha, seguimiento_nota: nota.valor }, aviso: avisoRecordatorio(dia.fecha, c.hoy) });
  });
}

/** "Ya lo hice": queda en la Historia y se quita. Con `siguiente` (1, 3, 7 o 30 días) pone el próximo, con `nota` o la misma. */
export async function cumplirSeguimiento(f: FormData): Promise<Resultado> {
  return conCliente(f, async (c) => {
    if (!c.cliente.seguimiento_fecha) return bien("Listo, ya no tenía recordatorio.");
    const nota = textoLibre(f.get("nota"), LIMITES.nota, "Lo que tienes que hacer");
    if (!nota.ok) return mal(nota.motivo, "nota");
    const plan = planearCumplido(c.cliente, { siguiente: leerDias(f.get("siguiente")), nota: nota.valor, hoy: c.hoy });
    // El segundo toque daría por hecho el que se acaba de poner.
    if (await recienAnotado(c, "nota", plan.historia)) return bien(plan.aviso);
    return guardar(c, "cumplir_recordatorio", { cambios: { ...plan.cambios }, historia: [{ tipo: "nota", texto: plan.historia }], aviso: plan.aviso, exigeHistoria: true });
  });
}

/** Lo deja para después: `dias` (1, 3, 7 o 30) desde hoy, como dice el botón («Mañana» es mañana, aunque estuviera para el lunes). */
export async function posponerSeguimiento(f: FormData): Promise<Resultado> {
  return conCliente(f, async (c) => {
    if (!c.cliente.seguimiento_fecha) return mal("Ya no tiene recordatorio. Ponle uno nuevo en su ficha.");
    const dias = leerDias(f.get("dias"));
    if (!dias) return mal("Elige para cuándo lo dejas.", "dias");
    const fecha = enDias(c.hoy, dias);
    return guardar(c, "posponer_recordatorio", { cambios: { seguimiento_fecha: fecha }, aviso: avisoRecordatorio(fecha, c.hoy) });
  });
}

/**
 * `tipo` (llamada, mensaje, visita o nota; sin él, nota) y `texto`. Con `siguiente` (1, 3, 7 o 30 días) pone además el próximo
 * recordatorio, con `siguiente_nota` o la que ya tenía.
 */
export async function anotarActividad(f: FormData): Promise<Resultado> {
  return conCliente(f, async (c) => {
    const que = ANOTAR.find((a) => a.tipo === (texto(f, "tipo") || "nota"));
    if (!que) return mal("Elige qué pasó.", "tipo");
    const escrito = textoLibre(f.get("texto"), TEXTO_MAXIMO, "Lo que pasó");
    if (!escrito.ok) return mal(escrito.motivo, "texto");
    const cuerpo = escrito.valor ?? (que.tipo === "nota" ? null : que.nombre);
    if (!cuerpo) return mal("Escribe qué pasó.", "texto");
    const nota = textoLibre(f.get("siguiente_nota"), LIMITES.nota, "Lo que tienes que hacer");
    if (!nota.ok) return mal(nota.motivo, "siguiente_nota");
    if (await recienAnotado(c, que.tipo, cuerpo)) return bien("Anotado.");
    const dias = leerDias(f.get("siguiente"));
    const proximo = dias ? enDias(c.hoy, dias) : null;
    return guardar(c, "anotar", {
      cambios: proximo ? { seguimiento_fecha: proximo, seguimiento_nota: nota.valor ?? c.cliente.seguimiento_nota } : {},
      historia: [{ tipo: que.tipo, texto: cuerpo }],
      aviso: juntar("Anotado.", proximo && avisoRecordatorio(proximo, c.hoy)),
      exigeHistoria: true,
    });
  });
}

// ---- Agregar y unir

/**
 * Uno que no llegó por WhatsApp: los campos de `leerClienteNuevo`. Pasa a su ficha. Si el teléfono ya es de alguien, dice de quién y, si
 * traía una nota, ofrece guardársela a él.
 */
export async function agregarCliente(f: FormData): Promise<Resultado> {
  const { supabase, corredor } = await sesionConCorredor();
  const ahora = new Date();
  const caso = { supabase, corredor, ahora, hoy: fechaIso(fechaLocal(ahora, corredor.zona_horaria)) };
  const telefono = normalizarTelefono(texto(f, "telefono"));
  // Primero, si ya está: no hay que corregirle el presupuesto a alguien que ya existe.
  const ya = telefono && (await clienteConTelefono(supabase, corredor.id, telefono));
  if (ya) return yaEsta({ ...caso, cliente: ya }, f);
  const nuevo = leerClienteNuevo(f, caso.hoy);
  if (!nuevo.ok) return mal(nuevo.motivo, nuevo.campo);
  if (nuevo.duda && !esSeguro(f)) return mal(nuevo.duda, undefined, { seguir: ASI_ES });
  const { cliente } = nuevo;
  const { data, error } = await createAdminClient()
    .from("contactos")
    .insert({ corredor_id: corredor.id, ...cliente })
    .select("id")
    .single();
  // Entró por otro lado en este mismo instante (un doble toque, o acaba de escribir por WhatsApp).
  const gano = error?.code === "23505" ? await clienteConTelefono(supabase, corredor.id, cliente.telefono) : null;
  if (gano) return yaEsta({ ...caso, cliente: gano }, f);
  if (error || !data) {
    registrar("agregar_cliente", corredor.id, error?.code);
    return mal(NO_SE_GUARDO);
  }
  revalidatePath("/panel", "layout");
  const aviso = juntar(`Listo, agregué a ${comoSeLlama(cliente)}.`, cliente.seguimiento_fecha && avisoRecordatorio(cliente.seguimiento_fecha, caso.hoy), avisoZonas(nuevo.desconocidas));
  return bien(aviso, { ir: `/panel/clientes/${data.id}` });
}

async function yaEsta(c: Caso, f: FormData): Promise<Resultado> {
  const { cliente } = c;
  if (cliente.es_corredor) return mal("Ese es tu propio número: no hace falta agregarlo.", "telefono");
  const quien = comoSeLlama(cliente);
  const ir = `/panel/clientes/${cliente.id}`;
  const nota = limpiarTexto(f.get("notas")).trim();
  const nombre = leerNombre(f.get("nombre"));
  // El mismo formulario dos veces: el primer toque ya lo agregó.
  const elMismo = c.ahora.getTime() - Date.parse(cliente.created_at) < DOBLE_TOQUE_MS && nombre.ok && nombre.valor === cliente.nombre && (nota || null) === cliente.notas;
  if (elMismo) return bien(`Listo, agregué a ${quien}.`, { ir });

  // Un renglón de la Historia tiene tope: lo más largo va a sus notas.
  const larga = nota.length > TEXTO_MAXIMO;
  if (!nota || !esSeguro(f)) {
    return mal(`Ya tienes a ${quien} con ese teléfono.`, "telefono", {
      enlace: { href: ir, texto: "Abrir su ficha" },
      ...(nota ? { seguir: larga ? "Sumar lo que escribiste a sus notas" : "Guardar la nota en su Historia" } : {}),
    });
  }
  const r = larga
    ? await guardar(c, "sumar_notas", { cambios: { notas: [cliente.notas, nota].filter(Boolean).join("\n\n") }, aviso: `Listo, lo sumé a las notas de ${quien}.` })
    : (await recienAnotado(c, "nota", nota))
      ? bien()
      : await guardar(c, "anotar", { cambios: {}, historia: [{ tipo: "nota", texto: nota }], aviso: `Listo, guardé la nota en la Historia de ${quien}.`, exigeHistoria: true });
  return r.ok ? { ...r, ir } : r;
}

/**
 * Une dos clientes que son la misma persona: queda `cliente` y se le une `otro`. Pregunta antes, porque no se puede deshacer; qué
 * queda de cada uno lo dice `previaDeUnir`.
 */
export async function unirCliente(f: FormData): Promise<Resultado> {
  return conCliente(f, async (c) => {
    const otro = await leerCliente(c.supabase, c.corredor.id, texto(f, "otro"));
    if (!otro.ok) return mal("No encontré al otro cliente. Elígelo otra vez.", "otro");
    if (otro.cliente.id === c.cliente.id) return mal("Ese es el mismo cliente. Elige el otro.", "otro");
    const interesan = await Promise.all([c.cliente, otro.cliente].map((x) => casaPropia(c, x.propiedad_interes_id)));
    const casas = new Map(interesan.flatMap((x) => (x ? [[x.id, x] as const] : [])));
    const plan = planDeUnir(c.cliente, otro.cliente, { hoy: c.hoy, zona: c.corredor.zona_horaria, casas });
    if (!plan.puede) return mal(plan.motivo);
    if (!esSeguro(f)) return mal(plan.pregunta, undefined, { seguir: "Sí, unirlos" });
    const falla = await unir(c, { ...c, cliente: otro.cliente }, plan);
    revalidatePath("/panel", "layout");
    return falla ? mal(falla) : bien("Listo, quedaron unidos en un solo cliente.", { ir: `/panel/clientes/${c.cliente.id}` });
  });
}

// ---- Deshacer

/** Deja al cliente como estaba antes de la última acción. Recibe lo que esa acción devolvió en `deshacer`. */
export async function deshacerCambio(f: FormData): Promise<Resultado> {
  return reponer(f);
}
