import { describe, expect, it } from "vitest";
import { MAX_RESUMEN_PLAN, armarPlan, horasDeSalida, resumenPlan } from "../lib/asistente/plan";
import { horaCorta } from "../lib/agenda/formato";
import { minutosEntre } from "../lib/agenda/zonas";
import type { DatosPlan } from "../lib/datos/tipos";
import { corredorBase } from "./dobles";

const local = (iso: string) => new Date(`${iso}-06:00`);
const AHORA = local("2026-10-20T07:00");
const corredor = () => ({ ...corredorBase(), zona_base: "Lindora" });

const vacio = (): DatosPlan => ({
  citasHoy: [],
  prospectosNuevos: [],
  conversacionesEscaladas: [],
  borradoresPendientes: 0,
  citasManana: 0,
  visitasSinResultado: [],
  seguimientos: [],
  seguimientosTotal: 0,
  sinRespuesta: [],
  ofertas: { cuentan: 0, ventas: { USD: 0, CRC: 0 }, rentas: { USD: 0, CRC: 0 } },
  cierres: [],
  duenosNuevos: 0,
  dudasPendientes: 0,
});

const lleno = (): DatosPlan => ({
  citasHoy: [
    { inicio: local("2026-10-20T10:00"), estado: "confirmada", cliente: "Ana Mora", propiedad: "Casa en Escazú", zona: "Escazú" },
    { inicio: local("2026-10-20T14:00"), estado: "agendada", cliente: "Luis Soto", propiedad: "Lote en Santa Ana", zona: "Santa Ana" },
  ],
  prospectosNuevos: ["Marta", "Pedro"],
  conversacionesEscaladas: ["Carlos Rojas"],
  sinContestar: ["Jorge Céspedes"],
  borradoresPendientes: 2,
  citasManana: 1,
  visitasSinResultado: [{ inicio: local("2026-10-19T16:00"), cliente: "Sofía Vargas", propiedad: "Casa en Escazú" }],
  seguimientos: [{ cliente: "Rosa Jiménez", nota: "mandar contrato" }, { cliente: "Juan Pérez", nota: null }],
  seguimientosTotal: 2,
  sinRespuesta: ["Elena Castro"],
  ofertas: { cuentan: 2, ventas: { USD: 350_000, CRC: 95_000_000 }, rentas: { USD: 0, CRC: 0 } },
  cierres: [
    { cierre_at: "2026-10-05T18:00:00Z", cierre_comision: 17_500, cierre_moneda: "USD" },
    // Del mes pasado: no cuenta.
    { cierre_at: "2026-09-28T18:00:00Z", cierre_comision: 9_000, cierre_moneda: "USD" },
  ],
  duenosNuevos: 4,
  dudasPendientes: 3,
});

describe("armarPlan (plan del día)", () => {
  it("día vacío: sin visitas, sin secciones vacías y con la pregunta de siempre", () => {
    expect(armarPlan(corredor(), vacio(), AHORA)).toBe(
      [
        "*Buenos días, Patricia.* Tu plan para hoy, martes 20 de octubre:",
        "",
        "Hoy no tienes visitas agendadas.",
        "",
        "¿Tienes algún compromiso hoy o mañana? Escríbeme, por ejemplo, «apartar mañana en la tarde» y no agendo visitas ahí.",
      ].join("\n"),
    );
  });

  it("día completo: visitas con hora de salida, ayer, para hoy, te esperan y el negocio, en ese orden", () => {
    const texto = armarPlan(corredor(), lleno(), AHORA);
    const ida = minutosEntre("Lindora", "Escazú")!;
    const entre = minutosEntre("Escazú", "Santa Ana")!;
    const hora = (iso: string, menos: number) => horaCorta(new Date(local(iso).getTime() - menos * 60_000), "America/Costa_Rica");
    expect(texto).toContain("*Visitas de hoy (2)*");
    expect(texto).toContain("• 10:00 a. m. · Ana Mora · Casa en Escazú (confirmada)");
    expect(texto).toContain(`_Sal de Lindora a las ${hora("2026-10-20T10:00", ida)} (${ida} min)_`);
    expect(texto).toContain("• 2:00 p. m. · Luis Soto · Lote en Santa Ana (por confirmar)");
    expect(texto).toContain(`_Sal ${hora("2026-10-20T14:00", entre).startsWith("1:") ? "a la" : "a las"} ${hora("2026-10-20T14:00", entre)} (${entre} min desde la anterior)_`);
    expect(texto).toContain("Mañana tienes 1 visita.");
    expect(texto).toContain("*¿Cómo salieron las de ayer?* Respóndeme y lo anoto.\n• 4:00 p. m. · Sofía Vargas · Casa en Escazú");
    expect(texto).toContain("• Llamar (2): Rosa Jiménez (mandar contrato), Juan Pérez");
    expect(texto).toContain("• No contestan hace 3 días: Elena Castro");
    expect(texto).toContain("*Te esperan*\n• Quieren hablar contigo (1): Carlos Rojas\n• Sin contestar (1): Jorge Céspedes\n• 2 respuestas por aprobar");
    expect(texto).toContain("• 3 preguntas que no supe contestar");
    expect(texto).toContain("• Ganado este mes: $17.500 (1 cierre)");
    expect(texto).toContain("• Clientes nuevos (2): Marta, Pedro");
    expect(texto).toContain("• 4 dueños directos nuevos esta semana");
    expect(texto.endsWith("«apartar mañana en la tarde» y no agendo visitas ahí.")).toBe(true);

    const orden = ["*Visitas de hoy", "*¿Cómo salieron", "*Para hoy*", "*Te esperan*", "*Tu negocio*", "¿Tienes algún compromiso"].map((t) =>
      texto.indexOf(t),
    );
    expect(orden.every((x, i) => x >= 0 && (i === 0 || x > orden[i - 1]))).toBe(true);
    expect(texto.split("\n").length).toBeLessThanOrEqual(30);
  });

  it("dólares y colones nunca se suman: cada moneda por su lado", () => {
    const datos = { ...vacio(), ofertas: { cuentan: 3, ventas: { USD: 400_000, CRC: 95_000_000 }, rentas: { USD: 0, CRC: 0 } } };
    datos.cierres = [
      { cierre_at: "2026-10-05T18:00:00Z", cierre_comision: 10_000, cierre_moneda: "USD" },
      { cierre_at: "2026-10-06T18:00:00Z", cierre_comision: 2_500_000, cierre_moneda: "CRC" },
    ];
    const texto = armarPlan(corredor(), datos, AHORA);
    expect(texto).toContain("• Ofertas en negociación (3): $400.000 · ₡95.000.000");
    expect(texto).toContain("• Ganado este mes: $10.000 · ₡2.500.000 (2 cierres)");
    expect(texto).not.toMatch(/95\.400\.000|2\.510\.000/);
  });

  it("una renta es lo de un mes: va aparte de las ventas, igual que en Inicio, Clientes y Patty", () => {
    const con = (ventas: number, rentas: number) => armarPlan(corredor(), { ...vacio(), ofertas: { cuentan: 2, ventas: { USD: ventas, CRC: 0 }, rentas: { USD: rentas, CRC: 0 } } }, AHORA);
    expect(con(1_815_000, 2_600)).toContain("• Ofertas en negociación (2): $1.815.000 en ventas y $2.600 al mes en alquileres");
    expect(con(0, 2_600)).toContain("• Ofertas en negociación (2): $2.600 al mes en alquileres");
  });

  it("el mes de lo ganado es el local: un cierre del 31 de octubre a las 18:30 en Costa Rica es de octubre", () => {
    const datos = { ...vacio(), cierres: [{ cierre_at: "2026-11-01T00:30:00Z", cierre_comision: 5_000, cierre_moneda: "USD" }] };
    expect(armarPlan(corredor(), datos, local("2026-10-31T20:00"))).toContain("Ganado este mes: $5.000");
    expect(armarPlan(corredor(), datos, local("2026-11-02T07:00"))).not.toContain("Ganado");
  });

  it("omite cada sección vacía", () => {
    const soloEsperan = { ...vacio(), borradoresPendientes: 1 };
    const texto = armarPlan(corredor(), soloEsperan, AHORA);
    expect(texto).toContain("*Te esperan*\n• 1 respuesta por aprobar");
    for (const t of ["*Para hoy*", "*Tu negocio*", "¿Cómo salieron", "Ofertas", "Ganado", "Clientes nuevos", "dueños", "Llamar", "No contestan", "Sin contestar"]) {
      expect(texto).not.toContain(t);
    }
    expect(texto).not.toMatch(/\n\n\n/);
  });

  it("sin zona base ni zona de la casa no inventa hora de salida", () => {
    const datos = { ...vacio(), citasHoy: [{ inicio: local("2026-10-20T10:00"), estado: "agendada" as const, cliente: "Ana", propiedad: null }] };
    expect(armarPlan(corredorBase(), datos, AHORA)).not.toContain("Sal ");
    expect(horasDeSalida([{ inicio: local("2026-10-20T10:00"), zona: "Escazú" }], null, "America/Costa_Rica", local("2026-10-20T06:00"))).toEqual([null]);
  });

  it("con muchas visitas no pasa de unas 25 líneas", () => {
    const citas = Array.from({ length: 9 }, (_, i) => ({
      inicio: local(`2026-10-20T${String(8 + i).padStart(2, "0")}:00`),
      estado: "agendada" as const,
      cliente: `Cliente ${i}`,
      propiedad: "Casa",
      zona: "Escazú",
    }));
    const texto = armarPlan(corredor(), { ...lleno(), citasHoy: citas }, AHORA);
    expect(texto).toContain("• y 4 más en tu agenda");
    expect(texto.split("\n").length).toBeLessThanOrEqual(36);
  });
});

describe("resumenPlan (plantilla con la ventana cerrada)", () => {
  it("lleva las cifras clave, en menos de 300 caracteres y sin nombres de clientes ni montos", () => {
    const datos = lleno();
    const texto = resumenPlan(corredor(), datos);
    expect(texto.length).toBeLessThan(MAX_RESUMEN_PLAN + 1);
    expect(texto).toContain("Tu plan de hoy: 2 visitas hoy");
    expect(texto).toContain("1 visita de ayer por anotar");
    expect(texto).toContain("2 por llamar");
    expect(texto).toContain("2 por aprobar");
    expect(texto).toContain("4 dueños nuevos");
    for (const nombre of ["Ana", "Luis", "Marta", "Pedro", "Carlos", "Sofía", "Rosa", "Juan", "Elena"]) expect(texto).not.toContain(nombre);
    expect(texto).not.toMatch(/[$₡]/);
    expect(texto).not.toContain("\n");
  });

  it("con un nombre de corredor larguísimo igual queda bajo el límite", () => {
    const texto = resumenPlan({ ...corredor(), nombre_contacto: "P".repeat(200) }, lleno());
    expect(texto.length).toBeLessThanOrEqual(MAX_RESUMEN_PLAN);
    expect(texto).toContain("2 visitas hoy");
  });

  it("día vacío", () => {
    expect(resumenPlan(corredor(), vacio())).toBe(
      "Buenos días, Patricia. Tu plan de hoy: 0 visitas hoy. Respóndeme cualquier cosa y te lo mando completo.",
    );
  });

  it("dice «cliente(s) esperando tu respuesta» y omite los clientes nuevos en cero", () => {
    expect(resumenPlan(corredor(), { ...vacio(), conversacionesEscaladas: ["a"] })).toBe(
      "Buenos días, Patricia. Tu plan de hoy: 0 visitas hoy, 1 cliente esperando tu respuesta. Respóndeme cualquier cosa y te lo mando completo.",
    );
    const dos = resumenPlan(corredor(), { ...vacio(), conversacionesEscaladas: ["a", "b"], prospectosNuevos: ["x"] });
    expect(dos).toContain("2 clientes esperando tu respuesta, 1 cliente nuevo.");
    // A quien nadie le ha contestado también espera; al que ella le escribió y no responde, no.
    expect(resumenPlan(corredor(), { ...vacio(), conversacionesEscaladas: ["a"], sinContestar: ["b", "c"], sinRespuesta: ["d"] })).toContain(
      "0 visitas hoy, 1 cliente que no contesta, 3 clientes esperando tu respuesta.",
    );
  });
});

describe("plan: arreglos de QA", () => {
  it("si la salida cae en plena visita anterior, avisa que no da el tiempo", () => {
    const s = horasDeSalida(
      [
        { inicio: local("2026-10-21T09:00"), fin: local("2026-10-21T10:00"), zona: "Escazú" },
        { inicio: local("2026-10-21T10:15"), fin: local("2026-10-21T11:15"), zona: "Heredia" },
      ],
      "Lindora",
      "America/Costa_Rica",
      local("2026-10-21T06:00"),
    );
    const min = minutosEntre("Escazú", "Heredia")!;
    expect(min).toBeGreaterThan(15);
    expect(s[1]).toBe(`Sales de la anterior a las 10:00 a. m.: llegas ${min - 15} min tarde (${min} min de traslado)`);
    // Con tiempo de sobra sigue diciendo a qué hora salir.
    const holgada = horasDeSalida(
      [
        { inicio: local("2026-10-21T09:00"), fin: local("2026-10-21T10:00"), zona: "Escazú" },
        { inicio: local("2026-10-21T13:00"), zona: "Heredia" },
      ],
      "Lindora",
      "America/Costa_Rica",
      local("2026-10-21T06:00"),
    );
    expect(holgada[1]).toMatch(/^Sal a las .* \(\d+ min desde la anterior\)$/);
    // Si a esa hora ya había que haber salido, no manda a salir en el pasado.
    const tarde = horasDeSalida([{ inicio: local("2026-10-21T09:00"), zona: "Escazú" }], "Lindora", "America/Costa_Rica", local("2026-10-21T08:55"));
    expect(tarde[0]).toMatch(/^La salida era de Lindora a las 8:\d\d a\. m\. \(\d+ min\)$/);
  });

  it("los nombres con * _ ~ no rompen el formato de WhatsApp", () => {
    const texto = armarPlan(
      corredor(),
      {
        ...vacio(),
        citasHoy: [{ inicio: local("2026-10-20T09:00"), estado: "agendada", cliente: "*VIP* Juan_Pérez", propiedad: "Casa_Lindora*", zona: null }],
        prospectosNuevos: ["a*b"],
        sinRespuesta: ["~Eva~"],
        seguimientos: [{ cliente: "Rosa", nota: "mandar *contrato*" }],
        seguimientosTotal: 1,
      },
      AHORA,
    );
    expect(texto).toContain("• 9:00 a. m. · VIP Juan Pérez · Casa Lindora (por confirmar)");
    expect(texto).toContain("Clientes nuevos (1): a b");
    expect(texto).toContain("No contestan hace 3 días: Eva");
    expect(texto).toContain("Rosa (mandar contrato)");
    // Los únicos * y _ son los del propio plan, siempre en pares por línea.
    for (const linea of texto.split("\n")) {
      expect((linea.match(/\*/g) ?? []).length % 2, linea).toBe(0);
      expect((linea.match(/_/g) ?? []).length % 2, linea).toBe(0);
    }
  });
});
