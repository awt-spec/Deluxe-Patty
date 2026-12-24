import { describe, expect, it } from "vitest";
import {
  aQuien,
  citar,
  cuerpoDe,
  dudaPorVisita,
  dudaSinConfirmar,
  entregaDe,
  enviadoA,
  escribioDespues,
  huellaDe,
  impedimentoDe,
  pasaSinConfirmar,
  quePasaAlEnviar,
  quienContesta,
  resumenCuerpo,
  sinContestarDe,
  ventanaDe,
  visitaSinHacer,
  type FilaMensaje,
} from "../lib/panel/chat-reglas";
import type { AccionPendiente } from "../lib/datos/tipos";

const ZONA = "America/Costa_Rica";
// Miércoles 23 de diciembre de 2026, 11:00 a. m. en Costa Rica.
const ahora = new Date("2026-12-23T17:00:00Z");
const hace = (min: number) => new Date(ahora.getTime() - min * 60_000).toISOString();
const msj = (x: Partial<FilaMensaje> = {}): FilaMensaje => ({
  id: "m",
  direccion: "entrante",
  autor: "cliente",
  tipo: "texto",
  contenido: "Hola",
  created_at: hace(5),
  estado_borrador: null,
  estado_entrega: null,
  ...x,
});
const FOTO = "https://proyecto.supabase.co/storage/v1/object/public/fotos/c/chats/x/1.jpg";
const PDF = "https://proyecto.supabase.co/storage/v1/object/public/fichas/c/chats/x/Ficha-Casa-moderna.pdf";

describe("qué trae cada mensaje", () => {
  const linea = (x: Partial<FilaMensaje>) => resumenCuerpo(cuerpoDe(msj(x)));

  it("las fotos y los PDF que ella mandó se leen con su nombre, nunca con la dirección de internet (F15)", () => {
    expect(cuerpoDe(msj({ direccion: "saliente", tipo: "imagen", contenido: `${FOTO}\nLa cocina` }))).toEqual({ tipo: "foto", url: FOTO, nombre: null, pie: "La cocina", visto: null });
    expect(linea({ direccion: "saliente", tipo: "imagen", contenido: FOTO })).toBe("Foto");
    expect(linea({ direccion: "saliente", tipo: "imagen", contenido: `${FOTO}\nLa cocina` })).toBe("Foto: La cocina");
    expect(linea({ direccion: "saliente", tipo: "documento", contenido: PDF })).toBe("PDF: Ficha Casa moderna");
    expect(linea({ direccion: "saliente", tipo: "documento", contenido: `${PDF}\nAquí va la ficha` })).toBe("PDF: Aquí va la ficha");
  });

  it("una foto del cliente trae su pie y lo que se ve; su enlace no se vuelve una dirección que se pueda tocar", () => {
    const visto = "¿Es esta?\n[El cliente mandó una foto. Lo que se ve: una sala con ventanales]";
    expect(cuerpoDe(msj({ tipo: "imagen", contenido: visto }))).toEqual({ tipo: "foto", url: null, nombre: null, pie: "¿Es esta?", visto: "una sala con ventanales" });
    expect(linea({ tipo: "imagen", contenido: visto })).toBe("Foto: ¿Es esta?");
    expect(linea({ tipo: "imagen", contenido: "[El cliente mandó una foto. Lo que se ve: una sala]" })).toBe("Foto: una sala");
    expect(cuerpoDe(msj({ tipo: "imagen", contenido: "https://sitio.falso/entra" }))).toMatchObject({ url: null, pie: "https://sitio.falso/entra" });
    expect(linea({ tipo: "documento", contenido: null })).toBe("Documento");
  });

  it("las notas de voz dicen lo que se oyó, o cuánto dura la que mandó ella", () => {
    expect(cuerpoDe(msj({ tipo: "audio", contenido: "Nota de voz: ¿A qué hora puedo ir?" }))).toEqual({ tipo: "voz", texto: "¿A qué hora puedo ir?", duracion: null });
    expect(linea({ tipo: "audio", contenido: "Nota de voz: ¿A qué hora puedo ir?" })).toBe("Nota de voz: ¿A qué hora puedo ir?");
    expect(linea({ direccion: "saliente", tipo: "audio", contenido: "Nota de voz enviada (0:12)" })).toBe("Nota de voz (0:12)");
    // La que no se pudo escuchar.
    expect(cuerpoDe(msj({ tipo: "audio", contenido: null }))).toEqual({ tipo: "voz", texto: null, duracion: null });
  });

  it("el texto queda igual en la burbuja y en una línea en la lista", () => {
    expect(cuerpoDe(msj({ contenido: "*Casa en Escazú*\n• $480.000" }))).toEqual({ tipo: "texto", texto: "*Casa en Escazú*\n• $480.000" });
    expect(linea({ contenido: "*Casa en Escazú*\n• $480.000" })).toBe("Casa en Escazú • $480.000");
    expect(linea({ tipo: "ubicacion", contenido: null })).toBe("Ubicación");
    expect(linea({ tipo: "otro", contenido: "  " })).toBe("Archivo");
  });
});

describe("cómo va de camino (F12)", () => {
  const de = (x: Partial<FilaMensaje>) => entregaDe(msj({ direccion: "saliente", autor: "asistente", estado_entrega: "enviado", ...x }));
  it("distingue enviado, entregado, leído y fallido", () => {
    for (const e of ["enviado", "entregado", "leido", "fallido"] as const) expect(de({ estado_entrega: e })).toBe(e);
  });
  it("no pone ninguna marca en lo que no se mandó ni en lo que escribió el cliente", () => {
    expect(de({ estado_borrador: "descartado" })).toBeNull();
    expect(de({ estado_borrador: "pendiente" })).toBeNull();
    expect(de({ estado_entrega: null })).toBeNull();
    expect(de({ direccion: "entrante" })).toBeNull();
    expect(de({ estado_borrador: "corregido", estado_entrega: "leido" })).toBe("leido");
  });
});

describe("cuánto espera el cliente", () => {
  const suyo = (min: number) => msj({ created_at: hace(min) });
  const mio = (min: number, x: Partial<FilaMensaje> = {}) => msj({ direccion: "saliente", autor: "corredor", estado_entrega: "enviado", created_at: hace(min), ...x });

  it("cuenta lo que escribió desde la última vez que se le contestó", () => {
    expect(sinContestarDe([suyo(5), suyo(20), mio(60), suyo(90)])).toEqual({ cuantos: 2, desde: hace(20) });
    expect(sinContestarDe([mio(1), suyo(5)])).toBeNull();
    expect(sinContestarDe([])).toBeNull();
  });
  it("lo que no salió, o no le llegó, no cuenta como respuesta", () => {
    const lista = [mio(1, { estado_borrador: "descartado" }), mio(2, { estado_borrador: "pendiente" }), mio(3, { estado_entrega: "fallido" }), suyo(5), mio(60)];
    expect(sinContestarDe(lista)).toEqual({ cuantos: 1, desde: hace(5) });
  });
  it("si anotó que lo llamó o le escribió por fuera, lo de antes ya está atendido", () => {
    expect(sinContestarDe([suyo(30), suyo(40)], hace(10))).toBeNull();
    expect(sinContestarDe([suyo(5), suyo(40)], hace(10))).toEqual({ cuantos: 1, desde: hace(5) });
  });
});

describe("un cierre de cortesía no espera respuesta", () => {
  const dijo = (contenido: string | null, min = 5, x: Partial<FilaMensaje> = {}) => msj({ contenido, created_at: hace(min), ...x });
  const leDije = (contenido: string, x: Partial<FilaMensaje> = {}) => msj({ direccion: "saliente", autor: "corredor", estado_entrega: "enviado", contenido, created_at: hace(60), ...x });
  const espera = (contenido: string | null, antes = leDije("Quedó agendada tu visita del jueves."), x: Partial<FilaMensaje> = {}) =>
    sinContestarDe([dijo(contenido, 5, x), antes, dijo("¿Me agenda para el jueves?", 90)], null, ["Patricia", "Vargas", "Patty"]) !== null;

  it.each([
    "Gracias 🙏",
    "Ok, muchas gracias",
    "Listo, nos vemos",
    "Igualmente",
    "👍",
    "👍🏽❤️",
    "Muchísimas gracias por la información!!",
    "Graciasss Patricia :)",
    "PERFECTO, gracias Patty 😊",
    "Hasta luego, que tenga buen día",
    "Con mucho gusto",
    "De acuerdo.",
  ])("«%s» no está esperando", (texto) => expect(espera(texto)).toBe(false));

  it.each([
    "Gracias, ¿y tiene piscina?",
    "Ok pero el viernes",
    "Gracias, busco algo más grande",
    // Un saludo solo es para empezar a hablar: la pregunta viene en el siguiente.
    "Buenas tardes",
    "Hola 👋",
    "Sí, gracias",
    "No, gracias",
    "👎",
    "Perfecto, 10",
    "Gracias Carlos",
    "jajaja",
  ])("«%s» sí está esperando", (texto) => expect(espera(texto)).toBe(true));

  it("un archivo, una nota de voz o un mensaje que no se pudo leer también esperan", () => {
    expect(espera("Nota de voz: Gracias", undefined, { tipo: "audio" })).toBe(true);
    expect(espera("Gracias", undefined, { tipo: "imagen" })).toBe(true);
    expect(espera(null)).toBe(true);
  });

  it("contestar «Perfecto» a una pregunta es una respuesta, no una cortesía", () => {
    expect(espera("Perfecto", leDije("¿Le sirve el jueves a las 10?"))).toBe(true);
    expect(espera("Perfecto", leDije("Me avisa si le sirve el jueves."))).toBe(true);
    expect(espera("Ok", leDije("Si gusta le mando más fotos."))).toBe(true);
    expect(espera("Perfecto", leDije(`${FOTO}\n¿Le gusta esta?`, { tipo: "imagen" }))).toBe(true);
    // En una nota de voz no se sabe si le preguntó algo.
    expect(espera("Perfecto", leDije("Nota de voz enviada (0:12)", { tipo: "audio" }))).toBe(true);
    // Los signos de una dirección de internet no son una pregunta.
    expect(espera("Gracias", leDije("Aquí la ve: https://sitio.cr/casa?id=7"))).toBe(false);
    expect(espera("Gracias", leDije(`${PDF}?v=2`, { tipo: "documento" }))).toBe(false);
  });

  it("vale todo lo que se le dijo seguido: la pregunta pudo ir antes de la foto, o en el recordatorio de la visita", () => {
    const pregunta = leDije("¿Le sirve el jueves a las 10?", { created_at: hace(61) });
    expect(sinContestarDe([dijo("Perfecto"), leDije(FOTO, { tipo: "imagen" }), pregunta])).toMatchObject({ cuantos: 1 });
    const recordatorio = leDije("Mañana es su visita. ¿Nos confirma?", { tipo: "plantilla", created_at: hace(30) });
    expect(sinContestarDe([dijo("Perfecto"), recordatorio, leDije("Quedó agendada.")])).toMatchObject({ cuantos: 1 });
  });

  it("sin una respuesta antes no hay nada que agradecer: espera", () => {
    expect(sinContestarDe([dijo("Gracias")])).toMatchObject({ cuantos: 1 });
    // Después de llamarlo, sí.
    expect(sinContestarDe([dijo("Gracias")], hace(10))).toBeNull();
    expect(sinContestarDe([dijo("Gracias"), leDije("¿Le sirve el jueves?")], hace(10))).toBeNull();
  });

  it("si después de agradecer pregunta algo, espera desde esa pregunta y no desde el gracias", () => {
    expect(sinContestarDe([dijo("Gracias", 2), dijo("¿Sigue disponible?", 3), dijo("Gracias", 50), leDije("Listo.")])).toEqual({ cuantos: 2, desde: hace(3) });
  });
});

describe("hasta cuándo se le puede escribir", () => {
  it("dice la hora, y si es mañana lo dice", () => {
    expect(ventanaDe("2026-12-22T22:15:00Z", ahora, ZONA)).toEqual({ abierta: true, hasta: "2026-12-23T22:15:00.000Z", dice: "Le puedes escribir por aquí hasta las 4:15 p. m." });
    expect(ventanaDe("2026-12-23T15:10:00Z", ahora, ZONA).dice).toBe("Le puedes escribir por aquí hasta mañana a las 9:10 a. m.");
    expect(ventanaDe("2026-12-22T19:05:00Z", ahora, ZONA).dice).toBe("Le puedes escribir por aquí hasta la 1:05 p. m.");
  });
  it("a las 24 horas justas ya está cerrada, y si nunca escribió lo explica", () => {
    expect(ventanaDe("2026-12-22T17:00:00Z", ahora, ZONA)).toMatchObject({ abierta: false, hasta: "2026-12-23T17:00:00.000Z", dice: expect.stringContaining("Te escribió hace más de un día") });
    expect(ventanaDe(null, ahora, ZONA)).toMatchObject({ abierta: false, hasta: null, dice: expect.stringContaining("Todavía no te ha escrito") });
  });
});

describe("quién contesta de verdad (F11)", () => {
  const de = (c: Partial<Parameters<typeof quienContesta>[0]>, automatica = false) =>
    quienContesta({ estado: "abierta", control: "asistente", abierta: true, ...c }, { respuesta_automatica: automatica, nombre_asistente: "Patty" });

  it("con la respuesta automática apagada, propone y tú mandas; prendida, contesta sola", () => {
    expect(de({})).toEqual({ valor: "propone", dice: "Patty te propone qué decirle y tú lo mandas." });
    expect(de({}, true)).toEqual({ valor: "sola", dice: "Patty le contesta sola." });
  });
  it("pasado el día, nadie le escribe hasta que vuelva: no dice que le está contestando", () => {
    expect(de({ abierta: false }, true).dice).toBe("Patty le contesta sola cuando vuelva a escribir.");
    expect(de({ abierta: false }).dice).toBe("Patty te propone qué decirle cuando vuelva a escribir y tú lo mandas.");
  });
  it("archivado gana a todo; pedir hablar contigo gana a quién lo lleva", () => {
    expect(de({ estado: "cerrada", control: "corredor" }, true).valor).toBe("cerrado");
    expect(de({ estado: "escalada", control: "corredor" }).valor).toBe("hablar");
    expect(de({ control: "corredor" }, true)).toEqual({ valor: "tu", dice: "Le contestas tú. Patty no se mete en este chat." });
  });
});

describe("lo que hace la respuesta propuesta con la visita", () => {
  const crear: AccionPendiente & { tipo: "crear_cita" } = { tipo: "crear_cita", inicio: "2026-12-24T16:00:00Z", fin: "2026-12-24T17:00:00Z", propiedad_id: "p", reemplaza_cita_id: null };
  const ctx = { zona: ZONA, casa: "Casa moderna", cita: null };
  const cita = "2026-12-28T20:00:00Z";

  it("dice qué va a pasar al mandarla, con el día, la hora y la casa", () => {
    expect(quePasaAlEnviar(crear, ctx)).toBe("También agenda su visita a Casa moderna el jueves 24 de diciembre, 10:00 a. m.");
    expect(quePasaAlEnviar({ ...crear, reemplaza_cita_id: "c" }, { ...ctx, cita })).toBe(
      "También mueve su visita a Casa moderna del lunes 28 de diciembre, 2:00 p. m. al jueves 24 de diciembre, 10:00 a. m.",
    );
    expect(quePasaAlEnviar({ tipo: "cancelar_cita", cita_id: "c" }, { ...ctx, cita })).toBe("También cancela su visita a Casa moderna del lunes 28 de diciembre, 2:00 p. m.");
    // Si no se sabe cuál, no se inventa.
    expect(quePasaAlEnviar({ tipo: "confirmar_asistencia", cita_id: "c" }, { zona: ZONA })).toBe("También confirma su visita.");
    expect(quePasaAlEnviar(null, ctx)).toBeNull();
  });

  it("antes de mandar otra cosa explica qué visita se quedaría sin hacer", () => {
    expect(dudaPorVisita(crear, ctx, "Patty")).toBe(
      "La respuesta que te dejó Patty agenda su visita a Casa moderna el jueves 24 de diciembre, 10:00 a. m. Si mandas lo tuyo, esa visita no se agenda.",
    );
    expect(dudaPorVisita({ tipo: "cancelar_cita", cita_id: "c" }, { zona: ZONA }, "Patty")).toBe("La respuesta que te dejó Patty cancela su visita. Si mandas lo tuyo, su visita sigue en pie.");
    expect(visitaSinHacer(crear, ctx)).toBe("Ojo: la visita a Casa moderna del jueves 24 de diciembre, 10:00 a. m. no quedó agendada.");
    expect(visitaSinHacer(null, ctx)).toBeNull();
  });

  it("si la corrigió y ya no le confirma esa hora, dice que no se agenda y cómo agendarla", () => {
    expect(dudaSinConfirmar(crear, { zona: ZONA })).toEqual({
      dice: "Tu mensaje ya no le confirma la visita el jueves 24 de diciembre, 10:00 a. m. Si lo mandas así, no se agenda; para agendarla, déjale esa hora.",
      boton: "Mandar sin agendarla",
    });
    expect(pasaSinConfirmar(crear, ZONA)).toBe("Así no se agenda su visita: tu mensaje ya no le confirma el jueves 24 de diciembre, 10:00 a. m.");
  });

  it("avisa si ya no se puede mandar: pasó la hora de la visita o el día de WhatsApp", () => {
    const abierta = ventanaDe(hace(10), ahora, ZONA);
    expect(impedimentoDe(crear, abierta, ahora)).toBeNull();
    expect(impedimentoDe(crear, abierta, new Date("2026-12-24T16:00:00Z"))).toContain("ya pasó");
    expect(impedimentoDe(null, ventanaDe(hace(25 * 60), ahora, ZONA), ahora)).toContain("hace más de un día");
  });
});

describe("si el cliente escribió después de la propuesta", () => {
  it("trae lo que ella no tomó en cuenta, en orden, y nada de lo de antes", () => {
    const lista = [msj({ id: "c", created_at: hace(1) }), msj({ id: "b", created_at: hace(3) }), msj({ id: "a", created_at: hace(10) }), msj({ id: "x", direccion: "saliente", created_at: hace(2) })];
    expect(escribioDespues(hace(5), lista).map((m) => m.id)).toEqual(["b", "c"]);
    expect(escribioDespues(hace(1), lista)).toEqual([]);
  });
});

describe("a quién", () => {
  it("por su primer nombre o, si no se sabe, por su teléfono para leer (F16)", () => {
    expect(enviadoA({ nombre: "Laura Méndez", telefono: "+50688000004" })).toBe("Enviado a Laura.");
    expect(enviadoA({ nombre: "  ", telefono: "+50688000004" })).toBe("Enviado a +506 8800 0004.");
    expect(enviadoA(null)).toBe("Enviado.");
    expect(aQuien({ nombre: null, telefono: "+50688000004" })).toBe("+506 8800 0004");
  });
  it("«Doña» o «Sr.» van con el nombre que sigue; una empresa, con el suyo completo", () => {
    const a = (nombre: string) => aQuien({ nombre, telefono: "+50688000004" });
    expect(["Doña Cecilia Mora", "Sr. Rojas", "LAURA MÉNDEZ"].map(a)).toEqual(["doña Cecilia", "Sr. Rojas", "Laura"]);
    expect(enviadoA({ nombre: "Doña Cecilia Mora", telefono: "+50688000004" })).toBe("Enviado a doña Cecilia.");
    expect(a("Inversiones del Sol")).toBe("Inversiones del Sol");
    expect(a("Doña")).toBe("Doña");
    expect(a("Grupo Inmobiliario del Pacífico Central Sociedad Anónima")).toBe("Grupo Inmobiliario del P…");
  });
  it("cita lo que dijo en una línea y sin alargarse", () => {
    expect(citar("Mejor\nel *viernes*")).toBe("«Mejor el viernes»");
    expect(citar("a".repeat(200), 10)).toBe(`«${"a".repeat(10)}…»`);
  });
});

describe("la huella para saber si hay algo nuevo", () => {
  const m = [{ id: "40000000-aaaa", estado_borrador: null, estado_entrega: "enviado" }];
  const base = huellaDe({ estado: "abierta", control: "asistente" }, m);
  it("cambia con un mensaje, una entrega, una propuesta resuelta o quién lo lleva; si no, es la misma", () => {
    expect(huellaDe({ estado: "abierta", control: "asistente" }, [...m])).toBe(base);
    expect(huellaDe({ estado: "abierta", control: "corredor" }, m)).not.toBe(base);
    expect(huellaDe({ estado: "abierta", control: "asistente" }, [{ ...m[0]!, estado_entrega: "entregado" }])).not.toBe(base);
    expect(huellaDe({ estado: "abierta", control: "asistente" }, [{ ...m[0]!, estado_borrador: "aprobado" }])).not.toBe(base);
    expect(huellaDe({ estado: "abierta", control: "asistente" }, [{ id: "50000000-bbbb", estado_borrador: null, estado_entrega: null }, ...m])).not.toBe(base);
  });
});
