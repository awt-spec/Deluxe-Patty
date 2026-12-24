import { describe, expect, it } from "vitest";
import { PERIODOS_RESULTADOS, type FilaCierre } from "@/lib/crm/resultados";
import { rangoDe, type Periodo } from "@/lib/panel/periodos";
import {
  avisoDeCasa,
  cambioDeCierres,
  cambiosDeGanado,
  cierresParaExcel,
  contraQue,
  cuandoAntes,
  cuentasDeLaAsistente,
  detalleDelTotal,
  diaCorto,
  diasHastaCerrar,
  dineroEnFrase,
  dondeSePerdieron,
  duracion,
  fraseAsistente,
  fraseCierres,
  fraseMeses,
  fraseOrigenes,
  frasePasos,
  frasePerdidos,
  fraseTrimestre,
  fraseVisitas,
  lineasDeDinero,
  listasDeResultados,
  llegaronYCerraron,
  loMasViejo,
  loQuePasaCon,
  MAXIMO_RENGLONES,
  montoCorto,
  movidasYQuietas,
  periodoConCierres,
  periodoCorto,
  periodoEnPalabras,
  porAnuncio,
  sePerdieron,
  siCierran,
  sigueNegociando,
  totalesDeCierres,
  trimestreEnPalabras,
  type ChatCorto,
  type MensajeCorto,
} from "@/lib/panel/resultados-reglas";
import { AHORA, ANUNCIO_DE, ANUNCIOS, base, cartera, cliente, CLIENTES, ZONA } from "./resultados-ejemplo";

const TIPOS = ["todos", "ventas", "alquileres"] as const;
const total = (listas: ReturnType<typeof listasDeResultados>, clave: string) => listas.find((l) => l.clave === clave)?.total ?? 0;
const quienes = (listas: ReturnType<typeof listasDeResultados>, clave: string) => listas.find((l) => l.clave === clave)?.renglones.map((x) => x.titulo) ?? [];

describe("cada cifra abre justo a los que cuenta", () => {
  for (const periodo of PERIODOS_RESULTADOS) {
    for (const tipo of TIPOS) {
      it(`${periodo}, ${tipo}`, () => {
        const b = base(periodo, tipo);
        const { r } = b;
        const listas = listasDeResultados(b);
        const n = (clave: string) => total(listas, clave);

        expect(n("cierres")).toBe(r.cierres.filas.length);
        expect(n("vendido")).toBe(r.cierres.filas.length);
        expect(n("negocian")).toBe(r.puedeEntrar.tratos.length);
        expect(n("casa-cerrada")).toBe(r.puedeEntrar.casaCerrada.length);
        expect(n("terminaron")).toBe(r.terminaron.de);
        for (const p of r.pasos) {
          expect(n(`paso-${p.paso}`)).toBe(p.n);
          if (p.paso !== "cerro") expect(n(`quedaron-${p.paso}`)).toBe(p.siguen.length + p.perdidos.length);
        }
        for (const o of r.origenes) {
          const suyos = listas.find((l) => l.clave === `origen-${o.origen}`)!.renglones.map((x) => x.detalle!.toLowerCase());
          expect([suyos.filter((d) => d.includes("llegó")).length, suyos.filter((d) => d.includes("vio una casa")).length, suyos.filter((d) => d.includes("cerró")).length]).toEqual([o.llegaron, o.vieron, o.cerraron]);
        }
        r.perdidos.motivos.forEach((m, i) => expect(n(m.motivo ? `motivo-${i}` : "sin-motivo")).toBe(m.clientes.length));
        expect(n("sin-motivo")).toBe(r.sinMotivo.length);
        expect(n("sin-comision")).toBe(r.sinComision.length);
        expect(n("no-llegaron")).toBe(r.esfuerzo.noLlegaron.n);
        for (const m of r.meses) expect(n(`mes-${m.clave}`)).toBe(m.cierres);

        // Encuentra24 abierto por anuncio suma lo mismo que su fila.
        const { filas, listas: suyas } = porAnuncio(b, ANUNCIO_DE, ANUNCIOS);
        const e24 = r.origenes.find((o) => o.origen === "anuncio");
        const suma = (k: "llegaron" | "vieron" | "cerraron") => filas.reduce((s, f) => s + f[k], 0);
        expect([suma("llegaron"), suma("vieron"), suma("cerraron")]).toEqual([e24?.llegaron ?? 0, e24?.vieron ?? 0, e24?.cerraron ?? 0]);
        expect(filas.reduce((s, f) => s + f.ganado.USD, 0)).toBe(e24?.ganado.USD ?? 0);
        expect(total(suyas, "anuncios")).toBe(filas.length);
      });
    }
  }

  it("cada renglón dice por qué está ahí y lleva a su ficha", () => {
    const listas = listasDeResultados(base("anio"));
    const uno = (clave: string, titulo: string) => listas.find((l) => l.clave === clave)!.renglones.find((x) => x.titulo === titulo);
    expect(uno("origen-anuncio", "Valeria")).toMatchObject({ href: "/panel/clientes/Valeria", detalle: "Llegó el 5 dic, vio una casa y cerró el 21 dic", etapa: "cerrado" });
    expect(uno("cierres", "Esteban")).toMatchObject({ detalle: "30 nov · Casa vendida-2", derecha: "$12.400" });
    expect(uno("terminaron", "Lucía")).toMatchObject({ detalle: "10 nov · No le alcanzó el dinero", etapa: "perdido" });
    expect(uno("no-llegaron", "Mario")).toMatchObject({ href: "/panel/agenda/visita/v2", detalle: "8 dic · Casa grande" });
    expect(uno("quedaron-negocio", "Lucía")!.detalle).toBe("Se perdió el 10 nov");
    // Sin nombre, sale su teléfono.
    expect(quienes(listas, "paso-llego")).toContain("+506 8800 0001");
  });

  it("lo que puede entrar va de lo más seguro a lo menos, con su comisión", () => {
    const l = listasDeResultados(base("mes")).find((x) => x.clave === "negocian")!;
    expect(l.apoyo).toBe("Tu comisión si cierran todos: $57.800 y ₡8.600.000. Es de hoy y cuenta uno por casa.");
    expect(l.renglones.map((x) => [x.titulo, x.derecha, x.detalle])).toEqual([
      ["Andrea", "₡8.600.000", "Casa reservada · Casi seguro: la casa ya está reservada"],
      ["Robert", "$55.000", "Casa grande · Ofrece $1.100.000 · 12 % menos"],
      ["Sofía", "$2.800", "Casa apto · Sin oferta todavía · pide $2.800 al mes"],
    ]);
  });

  it("si la casa que negocia está pausada, el renglón lo dice", () => {
    const b = base("mes");
    const trato = b.r.puedeEntrar.tratos.find((t) => t.cliente.id === "Robert")!;
    for (const [estado, dice] of [["inactiva", "Esa casa está pausada"], ["activa", null]] as const) {
      const t = { ...trato, casa: { ...trato.casa!, estado } };
      expect(avisoDeCasa(t)).toBe(dice);
      const l = listasDeResultados({ ...b, r: { ...b.r, puedeEntrar: { ...b.r.puedeEntrar, tratos: [t] } } }).find((x) => x.clave === "negocian")!;
      expect(l.renglones[0]!.detalle).toBe(dice ? `Casa grande · ${dice}` : "Casa grande · Ofrece $1.100.000 · 12 % menos");
    }
    expect(avisoDeCasa({ ...trato, casa: null })).toBeNull();
  });

  it("quien negocia una casa que ya se vendió o se alquiló no suma: sale aparte, con lo que falta hacer", () => {
    const irene = cliente("Irene", { etapa: "negociando", propiedad_interes_id: "vendida", oferta_monto: 380_000 });
    const pedro = cliente("Pedro", { etapa: "negociando", busca: { operacion: "alquiler" }, propiedad_interes_id: "alquilada" });
    const con = base("mes", "todos", [...CLIENTES, irene, pedro]);
    const listas = listasDeResultados(con);
    expect(quienes(listas, "negocian")).toEqual(["Andrea", "Robert", "Sofía"]);
    expect(listas.find((l) => l.clave === "casa-cerrada")).toMatchObject({
      total: 2,
      apoyo: "No suman aquí. Abre cada ficha y di si cerró, si se perdió o cuál otra casa quiere.",
      renglones: [
        { titulo: "Irene", href: "/panel/clientes/Irene", detalle: "Casa vendida · ya se vendió" },
        { titulo: "Pedro", href: "/panel/clientes/Pedro", detalle: "Casa alquilada · ya se alquiló" },
      ],
    });
    expect(con.r.puedeEntrar.casaCerrada.map(sigueNegociando)).toEqual(["sigue negociando Casa vendida, que ya se vendió", "sigue negociando Casa alquilada, que ya se alquiló"]);
    // Son tres los negocios que pueden cerrar, aunque negocien cinco.
    expect(siCierran(con.r.puedeEntrar)).toBe("Si cierran los 3 negocios abiertos");
    // Solo quedan ellos: nada por entrar, pero no es que nadie negocie.
    const soloIrene = base("mes", "todos", [irene]);
    expect(quienes(listasDeResultados(soloIrene), "casa-cerrada")).toEqual(["Irene"]);
    expect(siCierran(soloIrene.r.puedeEntrar)).toBe("Lo que negocian ya se vendió o se alquiló");
    expect(siCierran(base("mes", "todos", CLIENTES.filter((c) => c.etapa !== "negociando")).r.puedeEntrar)).toBe("Nadie está negociando hoy");
    // Al que le falta el precio no se le puede sacar la comisión: la cifra lo dice.
    const sinPrecio = (...quienes: string[]) => base("mes", "todos", CLIENTES.map((c) => (quienes.includes(c.id) ? { ...c, propiedad_interes_id: null, oferta_monto: null } : c))).r.puedeEntrar;
    expect(siCierran(sinPrecio("Sofía"))).toBe("Si cierran los 3 negocios abiertos (1 sin precio)");
    expect(siCierran(sinPrecio("Robert", "Marco", "Andrea", "Sofía"))).toBe("A los 4 negocios abiertos les falta el precio");
  });

  it("cuando nadie se perdió lo dice con palabras, no con un cero", () => {
    expect([sePerdieron({ cerraron: 4, de: 4 }), sePerdieron({ cerraron: 1, de: 2 }), sePerdieron({ cerraron: 0, de: 3 })]).toEqual(["Ninguno se perdió", "1 se perdió", "3 se perdieron"]);
  });

  it("las visitas que pasaron y nadie anotó se cuentan aparte; las que vienen, no", () => {
    const b = base("mes");
    const v = (id: string, inicio: string, estado: string) => ({ id, contacto_id: "Robert", propiedad_id: "grande", inicio, estado });
    b.visitas = [v("x1", "2026-12-28T16:00:00Z", "confirmada"), v("x2", "2026-12-20T16:00:00Z", "confirmada"), v("x3", "2026-12-18T16:00:00Z", "cancelada"), v("x4", "2026-11-20T16:00:00Z", "agendada")];
    expect(listasDeResultados(b).find((l) => l.clave === "sin-anotar")).toMatchObject({ total: 1, renglones: [{ href: "/panel/agenda/visita/x2" }] });
  });

  it("los que terminaron salen del más reciente al más viejo", () => {
    expect(quienes(listasDeResultados(base("anio")), "terminaron")).toEqual(["Valeria", "Nadia", "Mario", "Esteban", "Lucía", "Paola", "Carlos"]);
  });

  it("de una lista larga van los primeros y se dice cuántos son", () => {
    const muchos = Array.from({ length: 140 }, (_, i) => cliente(`C${i}`));
    const llegaron = listasDeResultados(base("mes", "todos", muchos)).find((l) => l.clave === "paso-llego")!;
    expect([llegaron.total, llegaron.renglones.length]).toEqual([140, MAXIMO_RENGLONES]);
  });

  it("el anuncio lleva el nombre de su casa; el que ya no existe no se pierde", () => {
    const { filas, listas } = porAnuncio(base("anio"), ANUNCIO_DE, ANUNCIOS);
    expect(filas.map((f) => [f.nombre, f.llegaron, f.cerraron])).toEqual([
      ["Casa alquilada", 1, 1],
      ["Casa grande con vista", 1, 0],
      ["Sin saber por cuál anuncio", 1, 0],
    ]);
    expect(listas[0]!.renglones[0]).toMatchObject({ href: "#lista-anuncio-a1", detalle: "1 llegó, 1 vio una casa y 1 cerró", derecha: "$3.400" });
    expect(quienes(listas, "anuncio-ninguno")).toEqual(["Mario"]);
  });
});

describe("el periodo en palabras", () => {
  const dicho = (p: Periodo, ahora = AHORA) => periodoEnPalabras(rangoDe(p, ahora, ZONA), ZONA, "2026-07-07T18:00:00Z");
  it("dice qué días son, en la zona del corredor", () => {
    expect(PERIODOS_RESULTADOS.map((p) => dicho(p))).toEqual([
      "Del 1 al 23 de diciembre de 2026",
      "Noviembre de 2026",
      "Del 1 de octubre al 23 de diciembre de 2026",
      "Del 1 de enero al 23 de diciembre de 2026",
      "Todo 2025",
      "Desde el 7 de julio de 2026",
    ]);
    expect(periodoEnPalabras(rangoDe("todo", AHORA, ZONA), ZONA, null)).toBe("Desde que empezaste");
    // 1 de diciembre a las 4 a. m. en UTC: en Costa Rica todavía es 30 de noviembre.
    expect(dicho("mes", new Date("2026-12-01T04:00:00Z"))).toBe("Del 1 al 30 de noviembre de 2026");
    expect(dicho("mes", new Date("2026-12-01T18:00:00Z"))).toBe("Solo el 1 de diciembre de 2026");
  });
  it("corto, para el nombre del archivo", () => {
    expect(PERIODOS_RESULTADOS.map((p) => periodoCorto(rangoDe(p, AHORA, ZONA), ZONA))).toEqual(["diciembre de 2026", "noviembre de 2026", "octubre a diciembre de 2026", "2026", "2025", "todo"]);
  });
  it("contra qué se compara, corto y con el año solo donde hace falta", () => {
    expect(PERIODOS_RESULTADOS.map((p) => contraQue(rangoDe(p, AHORA, ZONA), ZONA))).toEqual(["que 1–23 nov", "que en octubre", "que 1 jul – 23 sep", "que a esta fecha en 2025", "que en 2024", undefined]);
    expect((["mes", "mes_pasado", "anio"] as const).map((p) => cuandoAntes(base(p)))).toEqual(["1–23 nov", "En octubre", "A esta fecha en 2025"]);
    expect(trimestreEnPalabras(AHORA, ZONA)).toBe("Octubre, noviembre y diciembre");
    expect(trimestreEnPalabras(new Date("2027-01-01T03:00:00Z"), ZONA)).toBe("Octubre, noviembre y diciembre");
  });
  it("lo ganado se compara por moneda, y contra qué se dice una sola vez", () => {
    // Del 1 de octubre al 23 de diciembre contra julio, agosto y septiembre, cuando cerró Carlos.
    expect(cambiosDeGanado(base("trimestre")).map((c) => [c.texto, c.contra])).toEqual([
      ["$2.800 menos", undefined],
      ["₡4.800.000 más", "que 1 jul – 23 sep"],
    ]);
    // Con las dos iguales, "igual" a secas no diría de cuál moneda se habla.
    const iguales = base("trimestre");
    iguales.r.ganado.antes = { ...iguales.r.ganado.montos };
    expect(cambiosDeGanado(iguales).map((c) => c.texto)).toEqual(["igual en dólares", "igual en colones"]);
  });
  it("no compara con un tiempo en que todavía no había nada guardado", () => {
    expect(cambiosDeGanado(base("anio"))).toEqual([]);
    expect(cambioDeCierres(base("anio"))).toBeNull();
    expect(cambioDeCierres(base("mes_pasado"))).toMatchObject({ contra: "que en octubre" });
    const conUnoViejo = base("anio", "todos", [...CLIENTES, cliente("Vieja", { created_at: "2025-03-01T18:00:00Z" })]);
    expect(cambiosDeGanado(conUnoViejo).map((c) => c.contra)).toEqual([undefined, "que a esta fecha en 2025"]);
    expect(cambioDeCierres(conUnoViejo)).toMatchObject({ texto: "4 más", contra: "que a esta fecha en 2025" });
  });
  it("de un periodo sin cierres lleva a uno que tenga alguno, y si no hay ninguno, a ninguna parte", () => {
    expect((["mes_pasado", "anio", "todo"] as const).map((p) => periodoConCierres(base(p, "alquileres")))).toEqual(["anio", "todo", null]);
    const sinCierres = CLIENTES.filter((c) => c.etapa !== "cerrado");
    expect((["mes", "anio", "todo"] as const).map((p) => periodoConCierres(base(p, "todos", sinCierres)))).toEqual([null, null, null]);
  });

  it("lo más viejo que hay es el primer cliente o el primer cierre", () => {
    expect(loMasViejo(cartera())).toBe("2026-07-07T18:00:00Z");
    expect(loMasViejo([])).toBeNull();
  });
  it("un día suelto lleva el año solo si no es el de hoy", () => {
    expect(diaCorto("2026-12-21T18:00:00Z", AHORA, ZONA)).toBe("21 dic");
    expect(diaCorto("2025-03-02T18:00:00Z", AHORA, ZONA)).toBe("2 mar 2025");
  });
});

describe("dinero", () => {
  it("cada moneda en su renglón, nunca sumadas", () => {
    expect(lineasDeDinero({ USD: 34_400, CRC: 4_800_000 })).toEqual(["$34.400", "₡4.800.000"]);
    expect(lineasDeDinero({ USD: 0, CRC: 4_800_000 })).toEqual(["₡4.800.000"]);
    expect(dineroEnFrase({ USD: 0, CRC: 0 })).toBe("$0");
    // Al centavo, como en la ficha del cliente: el 5 % de $348.750.
    expect(dineroEnFrase({ USD: 17_437.5, CRC: 4_800_000 })).toBe("$17.437,50 y ₡4.800.000");
  });
  it("encima de una barra angosta, exacto mientras cabe", () => {
    expect([montoCorto(18_600, "USD"), montoCorto(125_000, "USD"), montoCorto(4_800_000, "CRC"), montoCorto(850_000, "CRC")]).toEqual(["$18.600", "$125 mil", "₡4,8 M", "₡850 mil"]);
  });
  it("los totales de los cierres van por moneda y la renta no se suma con lo vendido", () => {
    expect(totalesDeCierres(base("anio").r.cierres.filas)).toEqual([
      { moneda: "USD", cierres: 3, vendido: 620_000, rentas: 3_400, comision: 34_400, sinComision: 0 },
      { moneda: "CRC", cierres: 1, vendido: 96_000_000, rentas: 0, comision: 4_800_000, sinComision: 0 },
    ]);
  });

  it("al pie de los cierres dice cuántos van sin comisión, salvo que sean todos: eso va en lugar del monto", () => {
    const sinComision = (...quienes: string[]) => totalesDeCierres(base("anio", "todos", CLIENTES.map((c) => (quienes.includes(c.id) ? { ...c, cierre_comision: null } : c))).r.cierres.filas).map(detalleDelTotal);
    expect(sinComision()).toEqual([["3 cierres", "$620.000 vendidos", "$3.400 al mes en alquileres"], ["1 cierre", "₡96.000.000 vendidos"]]);
    expect(sinComision("Carlos", "Paola")).toEqual([["3 cierres", "$620.000 vendidos", "$3.400 al mes en alquileres", "1 sin comisión anotada"], ["1 cierre", "₡96.000.000 vendidos"]]);
  });
});

describe("una conclusión por bloque, solo si los números alcanzan", () => {
  const { r } = base("anio");
  const mes = base("mes").r;

  it("con tres meses de ingresos, cuál fue el mejor", () => {
    expect(fraseMeses(r.meses)).toBe("Tu mejor mes en dólares fue agosto: $18.600.");
    expect(fraseMeses(r.meses.filter((m) => m.nombre !== "agosto"))).toBeNull();
  });
  it("cómo queda el trimestre si solo cierra lo casi seguro", () => {
    expect(fraseTrimestre(r.trimestre)).toBe("Si solo cierra lo casi seguro, el trimestre queda en $15.800 y ₡13.400.000.");
    expect(fraseTrimestre({ ...r.trimestre, casiSeguro: { USD: 0, CRC: 0 } })).toBeNull();
  });
  it("cuánto bajan las ventas, con tres o más; la renta no cuenta", () => {
    expect(fraseCierres(r.cierres.filas)).toBe("Tus ventas cierran cerca de 2,8\u00a0% por debajo de lo que piden.");
    expect(fraseCierres(mes.cierres.filas)).toBeNull();
    const enLista = r.cierres.filas.map((f): FilaCierre => ({ ...f, diferencia: 0 }));
    expect(fraseCierres(enLista)).toBe("Tus ventas cierran más o menos en lo que piden.");
  });
  it("de dónde sale el dinero, si uno trajo la mitad o más", () => {
    expect(fraseOrigenes(r.origenes, r.cierres.filas)).toBe("Tus recomendados trajeron el 90\u00a0% de lo ganado en dólares.");
    expect(fraseOrigenes(mes.origenes, mes.cierres.filas)).toBeNull();
  });
  it("cuántos de los que llegaron ya cerraron, sin sonar a que no hubo cierres", () => {
    expect([[0, 0], [1, 0], [1, 1], [11, 0], [11, 1], [26, 4]].map(([a, b]) => llegaronYCerraron(a!, b!))).toEqual([
      "Nadie llegó en este periodo",
      "Llegó 1 y no ha cerrado",
      "Llegó 1 y cerró",
      "De 11 que llegaron, ninguno ha cerrado",
      "De 11 que llegaron, cerró 1",
      "De 26 que llegaron, cerraron 4",
    ]);
  });

  it("dónde se quedan, con diez que llegaron y cinco que se quedaron", () => {
    expect(frasePasos(mes.pasos)).toBeNull(); // en diciembre llegaron ocho
    expect(frasePasos(r.pasos)).toBe("Donde más se quedan es negociando, sin cerrar: 5 de 9.");
    const lleno = { llego: 14, vio: 5, negocio: 3, cerro: 4 };
    const quedarse = (n: number) => Array.from({ length: n }, () => cartera()[0]!);
    const pasos = r.pasos.map((p) => ({ ...p, n: { llego: 26, vio: 12, negocio: 7, cerro: 4 }[p.paso], siguen: quedarse(p.paso === "cerro" ? 0 : lleno[p.paso] - 1), perdidos: quedarse(p.paso === "cerro" ? 0 : 1) }));
    expect(frasePasos(pasos)).toBe("Donde más se quedan es antes de ver una casa: 14 de 26.");
  });
  it("el motivo que más se repite sale de las cuentas; sin uno claro, nada", () => {
    expect(frasePerdidos(r.perdidos)).toBeNull();
    const seis = Array.from({ length: 6 }, (_, i) => cliente(`P${i}`, { etapa: "perdido", motivo_perdida: i < 4 ? "Ya no contesta" : "Compró con otro", etapa_at: "2026-12-10T18:00:00Z" }));
    expect(frasePerdidos(base("mes", "todos", seis).r.perdidos)).toBe("Lo que más se repite es «Ya no contesta»: 4 de 6.");
  });
  it("los que no llegan a la visita, si son bastantes", () => {
    expect(fraseVisitas({ n: 4, de: 24 })).toBe("No llegó 1 de cada 6: confirmar el día antes ayuda.");
    expect(fraseVisitas({ n: 1, de: 24 })).toBeNull();
    expect(fraseVisitas({ n: 2, de: 5 })).toBeNull();
  });
  it("días hasta cerrar: el del medio con tres casos; con menos, los de cada uno", () => {
    expect(diasHastaCerrar(r.esfuerzo.dias.ventas)).toEqual({ valor: "34 días", nota: "El del medio de 3; van de 31 a 38" });
    expect(diasHastaCerrar(r.esfuerzo.dias.alquileres)).toEqual({ valor: "16 días", nota: "Un solo cierre" });
    expect(diasHastaCerrar({ casos: [16, 20], mediana: null })).toEqual({ valor: "16 y 20 días", nota: "2 cierres" });
    expect(diasHastaCerrar({ casos: [], mediana: null })).toBeNull();
  });
  it("hasta dónde habían llegado los que se perdieron", () => {
    expect(dondeSePerdieron({ llego: 1, vio: 0, negocio: 0 })).toBe("Sin ver una casa");
    expect(dondeSePerdieron({ llego: 2, vio: 0, negocio: 1 })).toBe("2 sin ver una casa y 1 negociando");
  });
});

describe("lo que hizo la asistente", () => {
  let n = 0;
  const mensaje = (chat: string, cuando: string, campos: Partial<MensajeCorto> = {}): MensajeCorto => ({ conversacion_id: chat, direccion: "entrante", autor: "cliente", created_at: cuando, estado_borrador: null, estado_entrega: null, ...campos });
  const suya = (chat: string, cuando: string, estado_borrador: string | null = "aprobado", campos: Partial<MensajeCorto> = {}) => mensaje(chat, cuando, { direccion: "saliente", autor: "asistente", estado_borrador, ...campos });
  const chat = (id: string, primero: string | null): ChatCorto => ({ id, contacto_id: `cliente-${id}`, primero });
  const cuentas = (mensajes: MensajeCorto[], chats: ChatCorto[] = []) => cuentasDeLaAsistente({ mensajes, chats, tramo: rangoDe("mes", AHORA, ZONA), zona: ZONA });

  it("cuenta lo que salió: ni borradores, ni lo que no llegó", () => {
    const a = cuentas([
      mensaje("a", "2026-12-10T16:00:00Z"),
      suya("a", "2026-12-10T16:05:00Z"),
      suya("a", "2026-12-10T16:06:00Z", "corregido"),
      suya("a", "2026-12-10T16:07:00Z", "descartado"),
      suya("a", "2026-12-10T16:08:00Z", "pendiente"),
      suya("a", "2026-12-10T16:09:00Z", null),
      suya("a", "2026-12-10T16:10:00Z", null, { estado_entrega: "fallido" }),
      suya("a", "2026-12-10T16:11:00Z", "aprobado", { estado_entrega: "fallido" }),
      suya("a", "2026-11-10T16:10:00Z"),
      mensaje("a", "2026-12-10T17:00:00Z", { direccion: "saliente", autor: "corredor" }),
    ]);
    expect(a).toMatchObject({ enviados: 3, recibidos: 1, sinCambios: 1, corregidas: 1, descartadas: 1, esperando: 1, solas: 1, pctSinCambios: null });
    expect(fraseAsistente(a, "Patty")).toBeNull();
  });

  it("con quince revisadas ya dice cuántas de cada diez", () => {
    const quince = Array.from({ length: 15 }, (_, i) => suya("a", `2026-12-10T16:${String(i + 10)}:00Z`, i < 13 ? "aprobado" : "corregido"));
    const a = cuentas(quince);
    expect(a.pctSinCambios).toBe(87);
    expect(fraseAsistente(a, "Patty")).toBe("De cada 10 respuestas de Patty que revisaste, 9 salieron sin cambios.");
    expect(cuentas(quince.slice(1)).pctSinCambios).toBeNull();
  });

  it("primera respuesta: solo quienes escribieron por primera vez en el periodo; la mediana, desde cinco", () => {
    const cinco = [5, 10, 13, 20, 98].flatMap((min) => {
      const id = `n${n++}`;
      const t0 = Date.parse("2026-12-10T16:00:00Z");
      return [{ c: chat(id, new Date(t0).toISOString()), m: [mensaje(id, new Date(t0).toISOString()), suya(id, new Date(t0 + min * 60_000).toISOString())] }];
    });
    const viejo = [mensaje("viejo", "2026-12-10T16:00:00Z")];
    const callado = [mensaje("callado", "2026-12-11T16:00:00Z")];
    const a = cuentas([...cinco.flatMap((x) => x.m), ...viejo, ...callado], [...cinco.map((x) => x.c), chat("viejo", "2026-10-01T16:00:00Z"), chat("callado", "2026-12-11T16:00:00Z"), chat("sin-mensajes", null)]);
    expect(a.primera).toEqual({ nuevos: 6, contestados: 5, enUnaHora: 4, mediana: 13, masLenta: 98, sinRespuesta: ["cliente-callado"] });
    const pocos = cuentas(cinco.slice(0, 2).flatMap((x) => x.m), cinco.slice(0, 2).map((x) => x.c));
    expect(pocos.primera).toMatchObject({ contestados: 2, mediana: null, enUnaHora: 2 });
  });

  it("el que escribió el último día cuenta aunque se le contestara al día siguiente", () => {
    const noviembre = rangoDe("mes_pasado", AHORA, ZONA);
    const a = cuentasDeLaAsistente({ mensajes: [mensaje("a", "2026-12-01T05:00:00Z"), suya("a", "2026-12-01T06:30:00Z")], chats: [chat("a", "2026-12-01T05:00:00Z")], tramo: noviembre, zona: ZONA });
    // La respuesta salió en diciembre: no suma en lo que mandó en noviembre.
    expect([a.primera.contestados, a.primera.masLenta, a.enviados]).toEqual([1, 90, 0]);
  });

  it("fuera de horario: de noche, de madrugada o en domingo, una vez por chat y día", () => {
    const a = cuentas([
      mensaje("a", "2026-12-11T02:00:00Z"), // jueves 10, 8 p. m.
      mensaje("a", "2026-12-11T02:30:00Z"),
      suya("a", "2026-12-11T02:40:00Z"),
      mensaje("b", "2026-12-13T18:00:00Z"), // domingo a mediodía
      suya("b", "2026-12-13T20:00:00Z"), // dos horas después
      mensaje("c", "2026-12-10T18:00:00Z"), // jueves a mediodía
    ]);
    expect(a.fuera).toEqual({ veces: 2, contestadas: 1 });
  });

  it("los tiempos se dicen como se dicen", () => {
    expect([0.2, 13, 60, 98, 1500, 3000, 4400].map(duracion)).toEqual(["1 min", "13 min", "1 h", "1 h 38 min", "25 h", "2 días", "3 días"]);
  });
});

describe("las casas que se mueven y las quietas", () => {
  const casa = (titulo: string, campos: { hechas30?: number; vienen?: number; ofertas?: number; interesados?: number; ritmo?: "fria" | "se_mueve"; dias?: number; operacion?: "venta" | "alquiler"; enOferta?: boolean }) =>
    ({
      id: titulo,
      titulo,
      operacion: campos.operacion ?? "venta",
      enOferta: campos.enOferta ?? true,
      ritmo: campos.ritmo ?? null,
      movimiento: { dias: campos.dias ?? 0, texto: "", ultimo: null, que: null },
      interesados: Array(campos.interesados ?? 0),
      ofertas: Array(campos.ofertas ?? 0),
      visitas: { hechas30: campos.hechas30 ?? 0, vienen: campos.vienen ?? 0 },
    }) as unknown as Parameters<typeof movidasYQuietas>[0][number];
  const CASAS = [casa("A", { hechas30: 1 }), casa("B", { hechas30: 2, vienen: 2, ofertas: 1, interesados: 5 }), casa("C", { ritmo: "fria", dias: 40 }), casa("D", { ritmo: "fria", dias: 90 }), casa("E", { vienen: 1, operacion: "alquiler" }), casa("F", { hechas30: 9, enOferta: false })];

  it("por visitas de 30 días y las que vienen; las quietas, por los días que llevan", () => {
    const { movidas, quietas, enOferta } = movidasYQuietas(CASAS, "todos");
    expect([movidas.map((c) => c.titulo), quietas.map((c) => c.titulo), enOferta]).toEqual([["B", "A", "E"], ["D", "C"], 5]);
    expect(movidasYQuietas(CASAS, "alquileres").movidas.map((c) => c.titulo)).toEqual(["E"]);
  });
  it("dice qué pasa con cada una", () => {
    expect(loQuePasaCon(CASAS[1]!)).toBe("2 visitas en 30 días, 2 por venir, 1 oferta y 5 interesados");
    expect(loQuePasaCon(CASAS[0]!)).toBe("1 visita en 30 días");
  });
});

describe("los cierres para Excel", () => {
  it("una fila por cierre, con coma decimal y la fecha del día en que cerró en su zona", () => {
    const { titulos, filas } = cierresParaExcel(base("anio").r.cierres.filas, ZONA);
    expect(filas).toHaveLength(4);
    expect(Object.fromEntries(titulos.map((t, i) => [t, filas[1]![i]]))).toEqual({
      Fecha: "30/11/2026",
      Cliente: "Esteban",
      Teléfono: "+506 8800 0001",
      Casa: "Casa vendida-2",
      Código: "C-vendida-2",
      "Venta o alquiler": "Venta",
      Moneda: "Dólares",
      "Precio de lista (hoy)": "255000",
      "Precio final": "248000",
      "Diferencia %": "-2,75",
      "Comisión anotada": "12400",
      "Comisión %": "5",
      "Días desde que llegó": 31,
      "De dónde vino": "Recomendado",
    });
  });
  it("lo que no se sabe va vacío, no en cero", () => {
    const sinDatos = CLIENTES.map((c) => (c.id === "Valeria" ? { ...c, cierre_precio: null, cierre_comision: null, cierre_propiedad_id: null } : c));
    const { titulos, filas } = cierresParaExcel(base("mes", "todos", sinDatos).r.cierres.filas, ZONA);
    const fila = Object.fromEntries(titulos.map((t, i) => [t, filas[0]![i]]));
    expect([fila["Precio final"], fila["Comisión anotada"], fila["Diferencia %"], fila.Casa]).toEqual([null, null, null, undefined]);
  });
});
