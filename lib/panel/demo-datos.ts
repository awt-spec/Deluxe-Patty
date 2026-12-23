import type { SupabaseClient } from "@supabase/supabase-js";
import { MARCA_DELUXE } from "../fichas/marca";
import { copiarFotoExterna, huellaFoto } from "../fotos/copiar";
import { HORARIO, bloqueosDemo, citasDemo } from "./demo/agenda";
import { HOST_FOTOS_DEMO, casasDemo, type FotoDemo } from "./demo/casas";
import { chatsDemo, conversacionesDemo, mensajesDemo } from "./demo/chats";
import { actividadesDemo, contactosDemo } from "./demo/clientes";
import { TOPE_IA_MES_DEMO, anunciosDemo, conocidosDemo, conocimientoDemo, correosDemo, duenosDemo, marcasDemo, planDemo, usoDemo } from "./demo/negocio";
import { ID_DEMO, idCliente, reloj } from "./demo/tiempo";

// Datos de la cuenta de demo: un corredor inactivo con la marca de Deluxe y seis meses de trabajo ficticio, y el
// usuario `correo` enlazado solo a él. Lo usan `npm run demo` y el cron nocturno (/api/cron/demo), que la deja como
// nueva cada día: así las visitas siempre son de los próximos días y los chats, recientes. Los datos están en
// `lib/panel/demo/` (funciones puras que salen de `ahora`); aquí solo se guardan.

export { HOST_FOTOS_DEMO, ID_DEMO };

const CARPETA_FOTOS_DEMO = "demo-ejemplos";
const TIEMPO_FOTOS_DEMO_MS = 45_000;

/**
 * Copia las fotos de ejemplo al bucket `fotos` del corredor de demostración (la ficha PDF y la imagen para redes solo
 * usan fotos propias). Carpeta fija: si ya están copiadas no se vuelven a bajar. Tolera fallas: la foto que no se
 * copia conserva su dirección externa. Con `tiempoTotalMs` en 0 solo reconoce las ya copiadas.
 */
export async function copiarFotosDemo(
  db: SupabaseClient,
  corredorId: string,
  casas: { id: string; fotos: FotoDemo[] }[],
  tiempoTotalMs = TIEMPO_FOTOS_DEMO_MS,
): Promise<{ id: string; fotos: FotoDemo[] }[]> {
  const hasta = Date.now() + tiempoTotalMs;
  const carpeta = `${corredorId}/${CARPETA_FOTOS_DEMO}/originales`;
  const existentes = new Map<string, string>();
  try {
    const { data } = await db.storage.from("fotos").list(carpeta, { limit: 200 });
    for (const o of data ?? []) existentes.set(o.name.split(".")[0], o.name);
  } catch {
    // sin lista: se copia de nuevo (el nombre es el mismo y se reemplaza)
  }
  const permitida = (u: string) => {
    try {
      const x = new URL(u);
      return x.protocol === "https:" && x.host === HOST_FOTOS_DEMO;
    } catch {
      return false;
    }
  };
  const propia = async (url: string): Promise<string> => {
    try {
      const nombre = existentes.get(`demo-${huellaFoto(url)}`);
      if (nombre) return db.storage.from("fotos").getPublicUrl(`${carpeta}/${nombre}`).data.publicUrl;
      if (Date.now() >= hasta) return url;
      const copia = await copiarFotoExterna(db, {
        corredorId, propiedadId: CARPETA_FOTOS_DEMO, url, permitida, prefijo: "demo",
        tiempoMs: Math.max(1000, Math.min(15_000, hasta - Date.now())),
      });
      return copia ?? url;
    } catch {
      return url; // se queda con la dirección externa
    }
  };
  const salida: { id: string; fotos: FotoDemo[] }[] = [];
  for (const casa of casas) {
    const fotos: FotoDemo[] = [];
    for (const f of casa.fotos) {
      fotos.push({ ...f, url: await propia(f.url), ...(f.mejorada_url ? { mejorada_url: await propia(f.mejorada_url) } : {}) });
    }
    salida.push({ id: casa.id, fotos });
  }
  return salida;
}

export async function rehacerDemo(db: SupabaseClient, correo: string, ahora = Date.now()) {
  const ID = ID_DEMO;
  const empezo = Date.now();
  const r = reloj(ahora);

  function revisar(paso: string, error: { message: string } | null) {
    if (error) throw new Error(`${paso}: ${error.message}`);
  }

  // 0. Nunca se toca un corredor real: si el id de la demo existe y está activo, se detiene.
  const { data: previo } = await db.from("corredores").select("activo").eq("id", ID).maybeSingle();
  if (previo?.activo) throw new Error("El corredor de demo aparece activo: no se toca.");

  // 1. Corredor de demo desde cero (todo lo suyo se borra en cascada).
  revisar("borrar demo", (await db.from("corredores").delete().eq("id", ID)).error);
  revisar(
    "corredor",
    (
      await db.from("corredores").insert({
        id: ID,
        slug: "demo",
        nombre: "Deluxe Properties (demo)",
        nombre_contacto: "Patricia",
        activo: false,
        respuesta_automatica: false,
        tono: "Cercana y profesional, de usted, sin emojis.",
        reglas_escalamiento: ["negociación de precio", "comisiones", "ofertas formales", "quejas"],
        marca: { ...MARCA_DELUXE, firma: null },
        zona_base: "Lindora",
        zonas_e24: ["san-jose-provincia-escazu", "san-jose-provincia-santa-ana"],
        precio_busqueda_min: 250000,
        precio_busqueda_max: 2000000,
        tope_ia_mes_usd: TOPE_IA_MES_DEMO,
        created_at: r.a(-183, 9).toISOString(),
      })
    ).error,
  );

  // 1b. Usuario de demo, enlazado solo a este corredor. Va antes de los datos: si algún paso de abajo
  // falla, la demo igual abre (con lo que alcanzó a cargarse) en vez de quedar sin acceso hasta mañana.
  const creado = await db.auth.admin.createUser({ email: correo, email_confirm: true });
  let usuario = creado.data.user?.id;
  if (!usuario) {
    const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
    usuario = data.users.find((u) => u.email?.toLowerCase() === correo)?.id;
  }
  if (!usuario) throw new Error("No se pudo crear ni encontrar el usuario de demo.");
  const { data: otros } = await db.from("miembros").select("corredor_id").eq("user_id", usuario).neq("corredor_id", ID);
  if (otros?.length) throw new Error("Ese correo ya tiene acceso a un corredor real: usa otro DEMO_CORREO.");
  revisar("acceso", (await db.from("miembros").upsert({ corredor_id: ID, user_id: usuario, rol: "corredor" })).error);

  /** Guarda un grupo de filas. Todas llevan las mismas columnas: la que falte en una quedaría en null. */
  const guardar = async (paso: string, tabla: string, filas: Record<string, unknown>[]) => revisar(paso, (await db.from(tabla).insert(filas)).error);

  // 2. Horario y tiempo apartado.
  await guardar("horario", "horarios_visitas", HORARIO.map((f) => ({ corredor_id: ID, dia_semana: f.dia, hora_inicio: f.de, hora_fin: f.a })));
  await guardar("bloqueos", "bloqueos_agenda", bloqueosDemo(r));

  // 3. Casas y anuncios. Las fotos que ya están en el bucket propio entran de una vez con su dirección propia.
  const casas = casasDemo(r);
  const conFotos = await copiarFotosDemo(db, ID, casas, 0);
  await guardar("casas", "propiedades", casas.map((c, i) => ({ ...c, fotos: conFotos[i].fotos })));
  await guardar("anuncios", "anuncios_e24", anunciosDemo(r));

  // 4. Clientes, chats, lo que corrigió Patricia, lo que sabe la asistente y la agenda.
  const chats = chatsDemo(r);
  const actividades = actividadesDemo(r);
  const ultimoDe = (n: number) => {
    const fechas = [...(chats.find((c) => c.cliente === n)?.lineas ?? []).map((l) => l.cuando.getTime()), ...actividades[n - 1].map((a) => Date.parse(a.created_at))];
    return fechas.length ? new Date(Math.max(...fechas)) : r.a(-5, 9);
  };
  const clientes = contactosDemo(r, ultimoDe);
  await guardar("clientes", "contactos", clientes);
  await guardar("chats", "conversaciones", conversacionesDemo(chats));
  const { mensajes, correcciones } = mensajesDemo(chats);
  await guardar("mensajes", "mensajes", mensajes);
  await guardar("correcciones", "correcciones", correcciones);
  await guardar("cerebro", "conocimiento", conocimientoDemo(r));
  const citas = citasDemo(r, new Set(chats.map((c) => c.cliente)));
  await guardar("citas", "citas", citas);

  // 5. Dueños directos, correos, plan de hoy y uso de la asistente.
  const duenos = duenosDemo(r);
  await guardar("dueños", "leads_duenos", duenos);
  await guardar("corredores conocidos", "corredores_bloqueados", conocidosDemo());
  await guardar("correos", "correos_procesados", correosDemo(r));
  await guardar("plan del día", "planes_dia", [planDemo(r)]);
  const uso = usoDemo(r);
  await guardar("uso del día", "uso_diario", uso.diario);
  await guardar("uso del mes", "uso_mensual", uso.mensual);
  // Las marcas (envíos, propuestas) no se borran en cascada y los ids no cambian: se empieza de cero.
  revisar("borrar marcas", (await db.from("alertas").delete().like("clave", `%${ID}%`)).error);
  await guardar("casas propuestas", "alertas", marcasDemo(r));

  // 6. La Historia, cliente por cliente y del que se movió hace más al más reciente: la base anota en cada uno el
  // último movimiento y Clientes los ordena por esa fecha.
  const orden = clientes.map((c, i) => ({ n: i + 1, etapa: c.etapa, movido: Date.parse(c.updated_at) })).sort((x, y) => x.movido - y.movido);
  for (const c of orden) {
    const filas = actividades[c.n - 1];
    if (filas.length) await guardar("historia", "actividades", filas);
    else revisar("orden de clientes", (await db.from("contactos").update({ etapa: c.etapa }).eq("corredor_id", ID).eq("id", idCliente(c.n))).error);
  }

  // 7. Al final, con el tiempo que quede, las fotos que faltan en el bucket propio (si falla algo, la demo queda igual
  // con las direcciones externas). De la casa que se movió hace más a la más reciente, para no cambiar su orden.
  const fotosPropias = await copiarFotosDemo(db, ID, casas, Math.max(0, TIEMPO_FOTOS_DEMO_MS - (Date.now() - empezo)));
  const porMover = casas.map((c, i) => ({ id: c.id, movida: c.updated_at, antes: conFotos[i].fotos, despues: fotosPropias[i].fotos })).sort((x, y) => x.movida.localeCompare(y.movida));
  if (porMover.some((c) => JSON.stringify(c.antes) !== JSON.stringify(c.despues))) {
    for (const c of porMover) revisar("fotos", (await db.from("propiedades").update({ fotos: c.despues }).eq("corredor_id", ID).eq("id", c.id)).error);
  }

  return { casas: casas.length, clientes: clientes.length, chats: chats.length, mensajes: mensajes.length, visitas: citas.length, duenos: duenos.length };
}
