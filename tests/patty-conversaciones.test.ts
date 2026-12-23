import { describe, expect, it } from "vitest";
import {
  FRESCA_MS,
  MAX_CONVERSACIONES,
  MAX_TURNOS,
  agregarTurno,
  borrarConversacion,
  cambiarTurno,
  claves,
  conCualAbre,
  cuandoFue,
  diaDeMensaje,
  guardarCasa,
  leerCasa,
  leerLista,
  leerTurnos,
  pasarLoViejo,
  restaurarConversacion,
  tituloDe,
  tituloDelDocumento,
  type AlmacenPatty,
  type TurnoPatty,
} from "../lib/panel/patty-conversaciones";
import { FICHA_VACIA } from "../lib/propiedades/conversar";

// Las conversaciones con la asistente en el navegador. La falla que esto arregla: con dos pestañas abiertas, la última que
// escribía borraba lo de la otra, y «Nueva» borraba la conversación sin guardarla.

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

/** localStorage de mentira, con un tope de letras para probar qué pasa cuando no cabe. */
function navegador(tope = Infinity): AlmacenPatty & { datos: Map<string, string>; tope: number } {
  const datos = new Map<string, string>();
  const yo = {
    datos,
    tope,
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => {
      let usado = v.length + k.length;
      for (const [k2, v2] of datos) if (k2 !== k) usado += k2.length + v2.length;
      if (usado > yo.tope) throw new DOMException("lleno", "QuotaExceededError");
      datos.set(k, v);
    },
    removeItem: (k: string) => void datos.delete(k),
  };
  return yo;
}

let n = 0;
const dice = (texto: string, autor: TurnoPatty["autor"] = "corredor", mas: Partial<TurnoPatty> = {}): TurnoPatty => ({
  id: `t${++n}`,
  autor,
  texto,
  hora: new Date(Date.UTC(2026, 11, 23, 15, 0, n)).toISOString(),
  ...mas,
});
const textos = (t: TurnoPatty[]) => t.map((x) => x.texto);

describe("dos pestañas con la misma conversación", () => {
  it("lo que escribe una no borra lo de la otra", () => {
    const nav = navegador();
    // La pestaña 1 empieza y la 2 abre esa misma conversación.
    const uno = agregarTurno(nav, A, null, dice("¿Qué tengo hoy?"));
    const enDos = leerTurnos(nav, A, uno.id);
    // Escriben las dos sin enterarse de lo que hizo la otra.
    agregarTurno(nav, A, uno.id, dice("Tienes dos visitas.", "asistente"), uno.turnos);
    const dos = agregarTurno(nav, A, uno.id, dice("¿Y mañana?"), enDos);
    expect(textos(dos.turnos)).toEqual(["¿Qué tengo hoy?", "Tienes dos visitas.", "¿Y mañana?"]);
    expect(textos(leerTurnos(nav, A, uno.id))).toEqual(["¿Qué tengo hoy?", "Tienes dos visitas.", "¿Y mañana?"]);
  });

  it("cada pestaña con la suya: quedan las dos en la lista", () => {
    const nav = navegador();
    const uno = agregarTurno(nav, A, null, dice("¿Qué tengo hoy?"));
    const dos = agregarTurno(nav, A, null, dice("Analiza la casa de Escazú"));
    agregarTurno(nav, A, uno.id, dice("Dos visitas.", "asistente"), uno.turnos);
    expect(leerLista(nav, A).map((c) => c.titulo)).toEqual(["¿Qué tengo hoy?", "Analiza la casa de Escazú"]);
    expect(textos(leerTurnos(nav, A, dos.id))).toEqual(["Analiza la casa de Escazú"]);
  });

  it("si la otra pestaña borró la conversación, seguir escribiendo la recupera entera", () => {
    const nav = navegador();
    const uno = agregarTurno(nav, A, null, dice("¿Qué tengo hoy?"));
    borrarConversacion(nav, A, uno.id);
    const sigue = agregarTurno(nav, A, uno.id, dice("¿Y mañana?"), uno.turnos);
    expect(textos(sigue.turnos)).toEqual(["¿Qué tengo hoy?", "¿Y mañana?"]);
    expect(leerLista(nav, A)).toHaveLength(1);
  });
});

describe("la lista de conversaciones", () => {
  it("«Nueva» guarda la anterior y se puede volver a ella", () => {
    const nav = navegador();
    const primera = agregarTurno(nav, A, null, dice("Hazme un resumen de Laura"));
    agregarTurno(nav, A, primera.id, dice("Laura busca en Escazú.", "asistente"), primera.turnos);
    const segunda = agregarTurno(nav, A, null, dice("¿Cómo va el mes?"));
    expect(leerLista(nav, A).map((c) => c.id)).toEqual([segunda.id, primera.id]);
    expect(textos(leerTurnos(nav, A, primera.id))).toEqual(["Hazme un resumen de Laura", "Laura busca en Escazú."]);
  });

  it(`guarda las ${MAX_CONVERSACIONES} últimas y suelta lo guardado de las demás`, () => {
    const nav = navegador();
    const ids = Array.from({ length: MAX_CONVERSACIONES + 3 }, (_, i) => agregarTurno(nav, A, null, dice(`Pregunta ${i}`)).id);
    const lista = leerLista(nav, A);
    expect(lista).toHaveLength(MAX_CONVERSACIONES);
    expect(lista[0]!.titulo).toBe(`Pregunta ${MAX_CONVERSACIONES + 2}`);
    for (const id of ids.slice(0, 3)) expect(nav.getItem(claves(A).turnos(id))).toBeNull();
  });

  it("es de cada corredor", () => {
    const nav = navegador();
    agregarTurno(nav, A, null, dice("De A"));
    expect(leerLista(nav, B)).toEqual([]);
  });

  it(`cada una guarda sus ${MAX_TURNOS} últimos mensajes`, () => {
    const nav = navegador();
    let c = agregarTurno(nav, A, null, dice("0"));
    for (let i = 1; i <= MAX_TURNOS + 5; i++) c = agregarTurno(nav, A, c.id, dice(String(i)), c.turnos);
    expect(c.turnos).toHaveLength(MAX_TURNOS);
    expect(c.turnos.at(-1)!.texto).toBe(String(MAX_TURNOS + 5));
    expect(c.turnos[0]!.texto).toBe("6");
    // El título sigue siendo el del principio aunque ese mensaje ya no esté.
    expect(leerLista(nav, A)[0]!.titulo).toBe("0");
  });

  it("borrar se puede deshacer y vuelve a su lugar", () => {
    const nav = navegador();
    const una = agregarTurno(nav, A, null, dice("Una"));
    const dos = agregarTurno(nav, A, null, dice("Dos"));
    const borrada = borrarConversacion(nav, A, una.id)!;
    expect(leerLista(nav, A).map((c) => c.id)).toEqual([dos.id]);
    expect(nav.getItem(claves(A).turnos(una.id))).toBeNull();
    restaurarConversacion(nav, A, borrada);
    expect(leerLista(nav, A).map((c) => c.id)).toEqual([dos.id, una.id]);
    expect(textos(leerTurnos(nav, A, una.id))).toEqual(["Una"]);
  });
});

describe("títulos", () => {
  it("el primer mensaje, corto y sin cortar palabras", () => {
    expect(tituloDe([dice("¿Qué tengo hoy?")])).toBe("¿Qué tengo hoy?");
    const largo = tituloDe([dice("Quiero que me analices la oferta que me hicieron por la casa de Escazú y me digas si conviene")]);
    expect(largo.length).toBeLessThanOrEqual(49);
    expect(largo).toMatch(/^Quiero que me analices la oferta que me hicieron…$|^Quiero que me analices la oferta que me…$/);
  });
  it("un saludo no dice nada: toma el mensaje siguiente", () => {
    const nav = navegador();
    let c = agregarTurno(nav, A, null, dice("Hola Patty"));
    expect(leerLista(nav, A)[0]!.titulo).toBe("Hola Patty");
    c = agregarTurno(nav, A, c.id, dice("Hola, ¿en qué te ayudo?", "asistente"), c.turnos);
    agregarTurno(nav, A, c.id, dice("Analiza la casa de Escazú"), c.turnos);
    expect(leerLista(nav, A)[0]!.titulo).toBe("Analiza la casa de Escazú");
  });
  it("sin texto, lo que se mandó", () => {
    const foto = { tipo: "imagen" as const, nombre: "a.jpg" };
    expect(tituloDe([dice("", "corredor", { adjuntos: [foto] })])).toBe("Una foto");
    expect(tituloDe([dice("", "corredor", { adjuntos: [foto, foto, foto] })])).toBe("3 fotos");
    expect(tituloDe([dice("", "corredor", { adjuntos: [{ tipo: "pdf", nombre: "Contrato.pdf" }] })])).toBe("Contrato.pdf");
  });
});

// Falla: todo PDF e imagen se llamaba «Documento», y en Descargas no había cómo saber cuál era cuál.
describe("cómo se llama el PDF o la imagen de una respuesta", () => {
  const de = (respuesta: string, ...pedidos: string[]) => {
    const turnos = [...pedidos.flatMap((p) => [dice(p), dice("Claro.", "asistente")]).slice(0, -1), dice(respuesta, "asistente")];
    return tituloDelDocumento(turnos, turnos.at(-1)!.id);
  };

  it("el título con que empieza la respuesta", () => {
    expect(de("## Comparación de **dos casas**\n\nLa de Escazú…", "compáralas")).toBe("Comparación de dos casas");
    expect(de("Aquí está el informe:\n\n# Informe de Escazú\n\n## Precio\n…", "hazme un informe")).toBe("Informe de Escazú");
  });

  it("sin título, lo que se preguntó: el de una parte de adentro no es el de todo", () => {
    expect(de("Así va tu negocio:\n\n- Ganado…", "¿Cómo va el mes?")).toBe("Cómo va el mes");
    expect(de("Esto es lo que tienes hoy:\n\n### Visitas de hoy (3)\n- 8:00…", "¿Por dónde empiezo hoy?")).toBe("Por dónde empiezo hoy");
  });

  it("«sí» y «hola» no dicen de qué trata: busca lo de antes", () => {
    expect(de("Listo, en una tabla: …", "¿Quién está cerca de cerrar?", "sí, dale")).toBe("Quién está cerca de cerrar");
    expect(de("¡Hola! …", "Hola Patty")).toBe("Documento");
  });

  it("uno larguísimo se corta en una palabra", () => {
    const t = de("Claro: …", "Necesito que me ayudes a escribirle a la dueña del apartamento de Rohrmoser para bajarle el precio sin que se moleste");
    expect(t).toBe("Necesito que me ayudes a escribirle a la dueña del apartamento de…");
  });

  it("es la pregunta de esa respuesta y no una de después", () => {
    const turnos = [dice("¿Cómo va el mes?"), dice("Así va…", "asistente"), dice("¿Qué casas están paradas?"), dice("Estas…", "asistente")];
    expect(tituloDelDocumento(turnos, turnos[1]!.id)).toBe("Cómo va el mes");
  });
});

describe("con cuál abre", () => {
  const ahora = Date.UTC(2026, 11, 23, 18, 0);
  const lista = [
    { id: "nueva", titulo: "Hoy", cuando: new Date(ahora - 60_000).toISOString() },
    { id: "vieja", titulo: "Ayer", cuando: new Date(ahora - FRESCA_MS - 60_000).toISOString() },
  ];
  it("la de esta pestaña, si es de hace un rato", () => expect(conCualAbre(lista, "nueva", ahora)).toBe("nueva"));
  it("una pestaña nueva sigue la última que se usó", () => expect(conCualAbre(lista, null, ahora)).toBe("nueva"));
  it("si en esta pestaña se tocó «Nueva», empieza de cero", () => expect(conCualAbre(lista, "", ahora)).toBeNull());
  it("la de ayer no se abre sola: empieza en la bienvenida, con la línea de hoy", () => {
    expect(conCualAbre(lista, "vieja", ahora)).toBeNull();
    expect(conCualAbre(lista.slice(1), null, ahora)).toBeNull();
  });
  it("una que ya no está en la lista no se abre", () => expect(conCualAbre(lista, "borrada", ahora)).toBe("nueva"));
});

describe("lo que había antes de tener lista", () => {
  it("la conversación vieja pasa a la lista con sus mensajes, una sola vez", () => {
    const nav = navegador();
    const viejos = [
      { autor: "corredor", texto: "¿Cómo va el mes?", hora: "2026-12-20T15:00:00.000Z" },
      { autor: "asistente", texto: "Van dos cierres.", hora: "2026-12-20T15:00:09.000Z" },
      { autor: "quién sabe", texto: 3 },
    ];
    nav.setItem(`chat-patty:${A}`, JSON.stringify(viejos));
    pasarLoViejo(nav, A);
    pasarLoViejo(nav, A);
    const lista = leerLista(nav, A);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ titulo: "¿Cómo va el mes?", cuando: "2026-12-20T15:00:09.000Z" });
    const turnos = leerTurnos(nav, A, lista[0]!.id);
    expect(textos(turnos)).toEqual(["¿Cómo va el mes?", "Van dos cierres."]);
    // Cada mensaje necesita su nombre propio: sin él no se podría unir con lo de otra pestaña.
    expect(new Set(turnos.map((t) => t.id)).size).toBe(2);
    expect(nav.getItem(`chat-patty:${A}`)).toBeNull();
  });
  it("vacía o rota, se quita sin dejar una conversación vacía", () => {
    for (const crudo of ["[]", "{roto", '"x"', "[3]"]) {
      const nav = navegador();
      nav.datos.set(`chat-patty:${A}`, crudo);
      pasarLoViejo(nav, A);
      expect(leerLista(nav, A)).toEqual([]);
      expect(nav.getItem(`chat-patty:${A}`)).toBeNull();
    }
  });
});

describe("lo guardado se revisa antes de usarlo", () => {
  it("una lista o unos mensajes mal formados no rompen el chat", () => {
    const nav = navegador();
    const c = agregarTurno(nav, A, null, dice("Hola"));
    nav.datos.set(claves(A).lista, JSON.stringify([{ id: c.id, titulo: "Hola", cuando: "no es fecha" }, { id: 4 }, null, "x"]));
    expect(leerLista(nav, A).map((x) => x.id)).toEqual([c.id]);
    nav.datos.set(claves(A).lista, '{"no":"lista"}');
    expect(leerLista(nav, A)).toEqual([]);
    nav.datos.set(claves(A).turnos(c.id), "{roto");
    expect(leerTurnos(nav, A, c.id)).toEqual([]);
  });
  it("una tarjeta de herramienta solo con un tipo conocido", () => {
    const nav = navegador();
    const c = agregarTurno(nav, A, null, dice("Post de Instagram", "asistente", { tarjeta: { tipo: "post", texto: "post de Escazú", porPalabras: true } }));
    expect(leerTurnos(nav, A, c.id)[0]!.tarjeta).toEqual({ tipo: "post", texto: "post de Escazú", porPalabras: true });
    nav.datos.set(claves(A).turnos(c.id), JSON.stringify([{ id: "x", autor: "asistente", texto: "a", tarjeta: { tipo: "borrar-todo", texto: "" } }]));
    expect(leerTurnos(nav, A, c.id)[0]!.tarjeta).toBeUndefined();
  });
  it("cambiar un mensaje no toca los demás ni lo que escribió otra pestaña", () => {
    const nav = navegador();
    const tarjeta = dice("Abrí las fotos.", "asistente", { tarjeta: { tipo: "fotos", texto: "" } });
    const c = agregarTurno(nav, A, null, dice("Fotos de Escazú"));
    const con = agregarTurno(nav, A, c.id, tarjeta, c.turnos);
    agregarTurno(nav, A, c.id, dice("desde la otra"), con.turnos);
    const r = cambiarTurno(nav, A, c.id, tarjeta.id, { texto: "Listo: 5 fotos.", tarjeta: { tipo: "fotos", texto: "", cerrada: true } }, con.turnos);
    expect(textos(r)).toEqual(["Fotos de Escazú", "Listo: 5 fotos.", "desde la otra"]);
    expect(r[1]!.tarjeta!.cerrada).toBe(true);
  });
});

describe("cuando el navegador no tiene lugar", () => {
  const mini = `data:image/jpeg;base64,${"A".repeat(4000)}`;
  const conFoto = (t: string) => dice(t, "corredor", { adjuntos: [{ tipo: "imagen", nombre: "foto.jpg", miniatura: mini }] });

  it("suelta primero las miniaturas viejas y no pierde mensajes", () => {
    const nav = navegador(9_500);
    const una = agregarTurno(nav, A, null, conFoto("Vieja"));
    const dos = agregarTurno(nav, A, null, conFoto("Nueva"));
    const tres = agregarTurno(nav, A, dos.id, conFoto("Otra"), dos.turnos);
    expect(textos(leerTurnos(nav, A, tres.id))).toEqual(["Nueva", "Otra"]);
    expect(textos(leerTurnos(nav, A, una.id))).toEqual(["Vieja"]);
    expect(leerTurnos(nav, A, una.id)[0]!.adjuntos![0]!.miniatura).toBeUndefined();
    // La recién mandada conserva su miniatura.
    expect(leerTurnos(nav, A, tres.id).at(-1)!.adjuntos![0]!.miniatura).toBe(mini);
  });

  it("si ni así cabe, suelta la conversación más vieja, nunca la que se está usando", () => {
    const nav = navegador(2_600);
    const relleno = "x".repeat(700);
    const una = agregarTurno(nav, A, null, dice(`uno ${relleno}`));
    const dos = agregarTurno(nav, A, null, dice(`dos ${relleno}`));
    const tres = agregarTurno(nav, A, null, dice(`tres ${relleno}`));
    expect(leerTurnos(nav, A, tres.id)).toHaveLength(1);
    expect(leerLista(nav, A).map((c) => c.id)).toEqual([tres.id, dos.id]);
    expect(nav.getItem(claves(A).turnos(una.id))).toBeNull();
  });

  it("sin nada de lugar, lo escrito sigue a la vista aunque no se recuerde", () => {
    const nav = navegador(0);
    const c = agregarTurno(nav, A, null, dice("Uno"));
    const d = agregarTurno(nav, A, c.id, dice("Dos"), c.turnos);
    expect(textos(d.turnos)).toEqual(["Uno", "Dos"]);
    expect(leerLista(nav, A)).toEqual([]);
  });
});

describe("la casa a medias", () => {
  const casa = {
    ficha: { ...FICHA_VACIA, operacion: "venta" as const, zona: "Escazú" },
    mensajes: [{ autor: "corredor" as const, texto: "Casa en Escazú" }],
    tarjeta: null,
  };

  it("se guarda con la conversación donde se está cargando y si quedó en pausa", () => {
    const nav = navegador();
    guardarCasa(nav, A, { ...casa, conversacion: "c1", pausada: true });
    expect(leerCasa(nav, A)).toMatchObject({ ...casa, conversacion: "c1", pausada: true });
    guardarCasa(nav, A, null);
    expect(leerCasa(nav, A)).toBeNull();
  });
  it("la que guardó la versión de antes también sirve, y queda en pausa hasta que se toque Seguir", () => {
    const nav = navegador();
    nav.datos.set(claves(A).casa, JSON.stringify(casa));
    expect(leerCasa(nav, A)).toMatchObject({ ...casa, pausada: true });
  });
  it("mal formada, se descarta", () => {
    const nav = navegador();
    nav.datos.set(claves(A).casa, JSON.stringify({ ficha: "x" }));
    expect(leerCasa(nav, A)).toBeNull();
  });
  it("recuerda cuántas fotos se mandaron y cómo quedó", () => {
    const nav = navegador();
    guardarCasa(nav, A, { ...casa, conversacion: "c1", fotos: 4, resumen: ["Casa en Escazú", "en venta"] });
    expect(leerCasa(nav, A)).toMatchObject({ fotos: 4, resumen: ["Casa en Escazú", "en venta"] });
    nav.datos.set(claves(A).casa, JSON.stringify({ ...casa, fotos: "muchas", resumen: 3 }));
    expect(leerCasa(nav, A)).not.toHaveProperty("fotos");
  });
});

describe("cuándo fue", () => {
  const ahora = new Date(2026, 11, 23, 15, 30);
  const el = (mes: number, dia: number, hora = 9, ano = 2026) => new Date(ano, mes - 1, dia, hora, 41).toISOString();

  it("en la lista: la hora si es de hoy, ayer, el día de esta semana o la fecha", () => {
    expect(cuandoFue(el(12, 23), ahora)).toMatch(/^9:41/);
    // Anoche tarde es ayer aunque hayan pasado pocas horas.
    expect(cuandoFue(el(12, 22, 23), new Date(2026, 11, 23, 0, 20))).toBe("ayer");
    expect(cuandoFue(el(12, 19), ahora)).toBe("sábado");
    expect(cuandoFue(el(12, 12), ahora)).toMatch(/^12 dic/);
    expect(cuandoFue(el(12, 28, 9, 2025), ahora)).toContain("2025");
  });
  it("entre mensajes: Hoy, Ayer o el día completo", () => {
    expect(diaDeMensaje(el(12, 23), ahora)).toBe("Hoy");
    expect(diaDeMensaje(el(12, 22), ahora)).toBe("Ayer");
    expect(diaDeMensaje(el(12, 14), ahora)).toBe("lunes 14 de diciembre");
  });
  it("con el reloj del aparato atrasado, un mensaje «de mañana» se dice de hoy", () => {
    expect(diaDeMensaje(el(12, 24), ahora)).toBe("Hoy");
  });
});
