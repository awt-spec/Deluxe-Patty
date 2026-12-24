import { describe, expect, it } from "vitest";
import { aQuienLlamar, lugarDeAnuncio, type ClienteQueBusca, type DuenoParaLlamar } from "@/lib/panel/duenos-llamar";

// "A quién llamar hoy": el orden lo da el código, con su motivo en palabras (informe de captación, 5.1 punto 2).

const ahora = new Date("2026-12-23T18:00:00Z");
const hace = (dias: number) => new Date(ahora.getTime() - dias * 86_400_000).toISOString();

const dueno = (id: string, estado_contacto: string, dias: number, extra: Partial<DuenoParaLlamar> = {}): DuenoParaLlamar => ({
  id,
  estado_contacto,
  estado_at: hace(dias),
  created_at: hace(dias),
  url: "https://www.encuentra24.com/costa-rica-es/bienes-raices-venta-de-propiedades-casas/x/1",
  titulo: "Casa",
  zona: "Escazú",
  nombre_anunciante: "Ana Mora",
  telefono: "+50688881234",
  puntaje: 90,
  propiedad_id: null,
  ...extra,
});
const cliente = (zonas: string[], extra: Partial<ClienteQueBusca> = {}): ClienteQueBusca => ({ etapa: "interesado", busca: { operacion: "venta", zonas }, ...extra });
const motivos = (duenos: DuenoParaLlamar[], clientes: ClienteQueBusca[] = []) => aQuienLlamar(duenos, clientes, ahora).map((x) => x.motivo);
const ids = (duenos: DuenoParaLlamar[], clientes: ClienteQueBusca[] = []) => aQuienLlamar(duenos, clientes, ahora, { tope: 20 }).map((x) => x.dueno.id);

describe("el orden", () => {
  it("quien contestó, quien ya enseñó la casa, quien firmó, los nuevos y los que no contestan; dentro de cada uno, el que más espera", () => {
    const todos = [
      dueno("contactado-9", "contactado", 9),
      dueno("nuevo", "nuevo", 8),
      dueno("firmo", "captado", 2),
      dueno("visitada-6", "visitada", 6),
      dueno("respondio-1", "respondio", 1),
      dueno("visitada-9", "visitada", 9),
      dueno("respondio-12", "respondio", 12),
      dueno("contactado-20", "contactado", 20),
    ];
    expect(ids(todos)).toEqual(["respondio-12", "respondio-1", "visitada-9", "visitada-6", "firmo", "nuevo", "contactado-20", "contactado-9"]);
    expect(aQuienLlamar(todos, [], ahora)).toHaveLength(5);
  });

  it("lo que todavía no toca no sale: visitada ayer, escrito hace 4 días, firmada con casa, publicada, descartada", () => {
    expect(ids([dueno("a", "visitada", 2), dueno("b", "contactado", 4), dueno("c", "captado", 5, { propiedad_id: "p1" }), dueno("d", "publicada", 9), dueno("e", "descartado", 9)])).toEqual([]);
  });

  it("un nuevo sube si tus clientes buscan ahí y si es reciente; baja si no hay cómo saber quién es", () => {
    const lista = [
      dueno("puntaje", "nuevo", 8, { puntaje: 92, zona: "Moravia" }),
      dueno("con-demanda", "nuevo", 8, { puntaje: 80, zona: "Escazú" }),
      dueno("reciente", "nuevo", 1, { puntaje: 84, zona: "Moravia" }),
      dueno("sin-datos", "nuevo", 8, { puntaje: 99, zona: "Moravia", telefono: null, nombre_anunciante: null }),
      dueno("sin-revisar", "nuevo", 1, { puntaje: null, zona: "Moravia" }),
    ];
    // 80+15=95, 84+10=94, 92, 99−15=84, 0+10.
    expect(ids(lista, [cliente(["Escazú"])])).toEqual(["con-demanda", "reciente", "puntaje", "sin-datos", "sin-revisar"]);
  });
});

describe("el motivo, en palabras", () => {
  it("de los que ya van avanzados", () => {
    expect(motivos([dueno("a", "respondio", 12), dueno("b", "visitada", 6), dueno("c", "captado", 1), dueno("d", "contactado", 9)])).toEqual([
      "Contestó hace 12 días y no has ido a ver la casa",
      "La visitaste hace 6 días: proponle firmar",
      "Firmó: pásala a Mis casas",
      "Le escribiste hace 9 días: escríbele otra vez",
    ]);
    expect(motivos([dueno("a", "respondio", 0)])).toEqual(["Contestó hoy: acuerden cuándo vas a ver la casa"]);
    expect(motivos([dueno("a", "respondio", 1)])).toEqual(["Contestó ayer y no has ido a ver la casa"]);
  });

  it("de los nuevos: qué tan seguro es, cuántos clientes buscan ahí y si falta con qué escribirle; nunca el número", () => {
    expect(motivos([dueno("a", "nuevo", 8)], [cliente(["Escazú"]), cliente(["Escazú", "Santa Ana"])])).toEqual(["Muy probable que sea el dueño · 2 clientes tuyos buscan en Escazú"]);
    expect(motivos([dueno("a", "nuevo", 1, { puntaje: 71 })], [cliente(["Escazú"])])).toEqual(["Probable que sea el dueño · 1 cliente tuyo busca en Escazú · encontrado ayer"]);
    expect(motivos([dueno("a", "nuevo", 8, { puntaje: 40, telefono: null, nombre_anunciante: "  " })])).toEqual(["Puede que sea el dueño · sin teléfono ni nombre: escríbele desde el anuncio"]);
    expect(motivos([dueno("a", "nuevo", 0, { puntaje: null })])).toEqual(["Sin revisar · encontrado hoy"]);
  });
});

describe("qué clientes cuentan", () => {
  const nuevo = (zona: string, titulo = "Casa", url?: string) => [dueno("a", "nuevo", 8, { zona, titulo, ...(url ? { url } : {}) })];
  it("solo los abiertos y que compran, si la casa se vende", () => {
    const fuera = [cliente(["Escazú"], { etapa: "cerrado" }), cliente(["Escazú"], { etapa: "perdido" }), cliente(["Escazú"], { busca: null }), cliente([]), cliente(["Escazú"], { busca: { operacion: "alquiler", zonas: ["Escazú"] } })];
    expect(motivos(nuevo("Escazú"), fuera)).toEqual(["Muy probable que sea el dueño"]);
    expect(motivos(nuevo("Escazú"), [cliente(["Escazú"], { busca: { zonas: ["escazu"] } })])).toEqual(["Muy probable que sea el dueño · 1 cliente tuyo busca en Escazú"]);
    // Un anuncio de alquiler, al revés.
    const alquiler = "https://www.encuentra24.com/costa-rica-es/bienes-raices-alquiler-casas/x/1";
    expect(motivos(nuevo("Escazú", "Casa", alquiler), [cliente(["Escazú"])])).toEqual(["Muy probable que sea el dueño"]);
  });

  it("quien busca en el cantón o el distrito también busca en el barrio; al revés no se supone", () => {
    expect(motivos(nuevo("San José provincia, Escazú, San Rafael", "Casa en Guachipelín"), [cliente(["Escazú"]), cliente(["San Rafael de Escazú"])])[0]).toContain("2 clientes tuyos buscan en Escazú");
    expect(motivos(nuevo("San José provincia, Santa Ana, Pozos"), [cliente(["Santa Ana"]), cliente(["Pozos"]), cliente(["Lindora"])])[0]).toContain("2 clientes tuyos buscan en Santa Ana");
    expect(motivos(nuevo("Escazú"), [cliente(["Guachipelín"])])).toEqual(["Muy probable que sea el dueño"]);
    // Una zona que la agenda no conoce: el mismo nombre alcanza.
    expect(motivos(nuevo("San José provincia, Tibás, San Juan"), [cliente(["tibas"])])[0]).toContain("busca en Tibás");
  });
});

describe("el botón de cada uno", () => {
  const accion = (d: DuenoParaLlamar) => aQuienLlamar([d], [], ahora, { corredor: { nombre: "Deluxe Properties", nombre_contacto: "Patricia" } })[0]!.accion;
  it("abre WhatsApp con el mensaje que toca (lo manda el corredor) o el anuncio si no hay teléfono", () => {
    expect(accion(dueno("a", "respondio", 3))).toMatchObject({ tipo: "whatsapp", texto: "Escribirle por WhatsApp" });
    expect(decodeURIComponent((accion(dueno("a", "contactado", 9)) as { href: string }).href)).toContain("Le escribí hace unos días");
    expect(accion(dueno("a", "nuevo", 1, { telefono: null }))).toEqual({ tipo: "anuncio", texto: "Escribirle desde el anuncio", href: dueno("a", "nuevo", 1).url });
    expect(accion(dueno("a", "captado", 1))).toEqual({ tipo: "mis_casas", texto: "Pasarla a Mis casas" });
  });
});

describe("dónde queda la casa del anuncio", () => {
  it("usa los nombres de la agenda y guarda cantón y distrito", () => {
    expect(lugarDeAnuncio("San José provincia, Escazú, San Rafael", "Vendo casa")).toEqual({ zona: "San Rafael de Escazú", provincia: "San José", canton: "Escazú", distrito: "San Rafael" });
    expect(lugarDeAnuncio("San José provincia, Santa Ana, Pozos", "Casa en Lindora").zona).toBe("Lindora");
    expect(lugarDeAnuncio("Lindora", null)).toMatchObject({ zona: "Lindora", canton: null });
    expect(lugarDeAnuncio("San José provincia, Tibás", null)).toMatchObject({ zona: "Tibás", provincia: "San José", canton: "Tibás", distrito: null });
    expect(lugarDeAnuncio(null, "Casa en Escazú").zona).toBe("Escazú");
    expect(lugarDeAnuncio(null, null)).toEqual({ zona: null, provincia: null, canton: null, distrito: null });
  });
});
