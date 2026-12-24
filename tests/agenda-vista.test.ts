import { describe, expect, it } from "vitest";
import { rutaDelDia } from "@/lib/agenda/ruta";
import { cuadriculaMes, semanaDe } from "@/lib/agenda/tiempo";
import { minutosEntre } from "@/lib/agenda/zonas";
import { resumenMes } from "@/lib/agenda/resumen-mes";
import type { EstadoCita } from "@/lib/datos/tipos";
import type { VisitaAgenda, VisitaAnterior } from "@/lib/panel/agenda-datos";
import { dondeMasEsta } from "@/lib/panel/agenda-otras";
import {
  TITULOS_LISTA,
  VER,
  camino,
  comoMoverse,
  comoSalio,
  cuantasEn,
  cuantoLibre,
  diaDelMesVecino,
  encabezadoDelDia,
  enlaceAgenda,
  enlaceNueva,
  entraEn,
  estadoDeVisita,
  datosDeCasa,
  filaDeLista,
  filtrar,
  hechosDelDia,
  horasALaVista,
  leerPedido,
  marcaDeHora,
  noDaTiempo,
  nombreDeLista,
  nombreDeMes,
  otrasPestanas,
  plantones,
  ponerEnElDia,
  rangoDe,
  rato,
  ratosLibres,
  rutaEnMaps,
  sinPartir,
  sinMitad,
  sinRatosLibres,
  tiraDeDias,
  tituloDeDia,
  tituloDePestana,
  tituloDeSemana,
  trozoDelDia,
  vecesQueSeEnseno,
  verQue,
  yaVino,
} from "@/lib/panel/agenda-vista";

// Las reglas de la pantalla de la agenda. Hoy es miércoles 23 de diciembre de 2026, 1:10 p. m. en Costa Rica.

const CR = "America/Costa_Rica";
const HOY = "2026-12-23";
const local = (iso: string) => new Date(`${iso}-06:00`);
const AHORA = local("2026-12-23T13:10");
const corredor = { zona_horaria: CR, zona_base: "Lindora" as string | null, duracion_visita_min: 60, margen_visitas_min: 30, anticipacion_min_horas: 3 };
const horarios = [1, 2, 3, 4, 5, 6].flatMap((d) => [
  { dia_semana: d, hora_inicio: "08:00:00", hora_fin: "12:00:00" },
  { dia_semana: d, hora_inicio: "13:00:00", hora_fin: "17:00:00" },
]);

const casa = (zona: string | null, canton: string | null = null): VisitaAgenda["casa"] => ({
  id: "60000000-0000-4000-8000-000000000001",
  codigo: "DP-000123",
  titulo: `Casa en ${zona ?? "algún lado"}`,
  operacion: "venta",
  precio: 350_000,
  moneda: "USD",
  habitaciones: 3,
  banos: 2.5,
  zona,
  canton,
  estado: "activa",
  portada: null,
});
const visita = (id: string, cuando: string, zona: string | null | false, estado: EstadoCita = "confirmada", minutos = 60, extra: Partial<VisitaAgenda> = {}): VisitaAgenda => ({
  id,
  inicio: local(cuando).toISOString(),
  fin: new Date(local(cuando).getTime() + minutos * 60_000).toISOString(),
  estado,
  notas: null,
  cliente: { id: "c1", nombre: "Laura Mora", telefono: "+50688000001", etapa: "visita", busca: {}, notas: null, oferta_monto: null, oferta_moneda: "USD" },
  casa: zona === false ? null : casa(zona),
  chat: null,
  escribio: null,
  comoFue: null,
  antes: [],
  ...extra,
});
const ruta = (visitas: VisitaAgenda[], fecha = HOY, ahora = AHORA, extra: Partial<Parameters<typeof rutaDelDia<VisitaAgenda>>[0]> = {}) =>
  rutaDelDia({ fecha, visitas, horarios, apartado: [], corredor, ahora, ...extra });

describe("La dirección", () => {
  it("sin nada abre Mi día de hoy, y los nombres de siempre valen", () => {
    expect(leerPedido({}, HOY)).toEqual({ vista: "dia", fecha: HOY, fechaMala: false, visita: null, ver: null, mes: null, casa: null, todo: false });
    for (const vista of ["dia", "semana", "mes", "lista"]) expect(leerPedido({ vista }, HOY).vista).toBe(vista);
    expect(leerPedido({ vista: "calendario" }, HOY).vista).toBe("dia");
  });
  it("una fecha que no existe se dice y se muestra hoy; una lejísimos tampoco tumba la pantalla", () => {
    for (const fecha of ["2026-02-31", "ayer", "9999-12-31", "2026-12-5"]) expect(leerPedido({ fecha }, HOY), fecha).toMatchObject({ fecha: HOY, fechaMala: true });
    expect(leerPedido({ fecha: "2026-12-31" }, HOY)).toMatchObject({ fecha: "2026-12-31", fechaMala: false });
    expect(leerPedido({ fecha: "" }, HOY).fechaMala).toBe(false);
  });
  it("lo que no tiene forma de código, de mes o de pestaña se ignora, y si algo viene repetido vale el primero", () => {
    const casaId = "60000000-0000-4000-8000-000000000001";
    expect(leerPedido({ visita: "1 or 1=1", casa: "DP-1", mes: "2026-13", ver: "todas" }, HOY)).toMatchObject({ visita: null, casa: null, mes: null, ver: null });
    expect(leerPedido({ vista: ["lista", "dia"], ver: "pasadas", mes: "2026-12", casa: casaId, todo: "si" }, HOY)).toMatchObject({ vista: "lista", ver: "pasadas", mes: "2026-12", casa: casaId, todo: true });
  });
  it("los enlaces solo llevan lo que se eligió y se vuelven a leer igual", () => {
    expect(enlaceAgenda({ vista: "dia", fecha: "2026-12-24" })).toBe("/panel/agenda?vista=dia&fecha=2026-12-24");
    const href = enlaceAgenda({ vista: "lista", ver: "pasadas", mes: "2026-12", estado: "no_asistio", casa: null, todo: false });
    expect(href).toBe("/panel/agenda?vista=lista&ver=pasadas&mes=2026-12&estado=no_asistio");
    expect(leerPedido(Object.fromEntries(new URL(href, "https://x.example").searchParams), HOY)).toMatchObject({ vista: "lista", ver: "pasadas", mes: "2026-12" });
    expect(enlaceNueva(local("2026-12-24T08:00"), CR)).toBe("/panel/agenda/nueva?fecha=2026-12-24&hora=08:00");
  });
});

describe("Fechas para leer", () => {
  it("el día, con Ayer, Hoy y Mañana, y el año solo si es otro", () => {
    expect(tituloDeDia(HOY, HOY, CR)).toBe("Hoy, miércoles 23 de diciembre");
    expect(tituloDeDia("2026-12-24", HOY, CR)).toBe("Mañana, jueves 24 de diciembre");
    expect(tituloDeDia("2026-12-22", HOY, CR)).toBe("Ayer, martes 22 de diciembre");
    expect(tituloDeDia("2026-12-28", HOY, CR)).toBe("Lunes 28 de diciembre");
    expect(tituloDeDia("2027-01-04", HOY, CR)).toBe("Lunes 4 de enero de 2027");
    // Donde el mes ya se ve arriba.
    expect(["2026-12-23", "2026-12-26", "2027-01-04"].map((d) => tituloDeDia(d, HOY, CR, false))).toEqual(["Hoy, miércoles 23", "Sábado 26", "Lunes 4"]);
  });
  it("la semana, dentro de un mes, entre dos y entre dos años", () => {
    expect(tituloDeSemana(semanaDe(HOY), HOY)).toBe("Del 21 al 27 de diciembre");
    expect(tituloDeSemana(semanaDe("2026-12-02"), HOY)).toBe("Del 30 de noviembre al 6 de diciembre");
    expect(tituloDeSemana(semanaDe("2026-12-31"), HOY)).toBe("Del 28 de diciembre al 3 de enero de 2027");
  });
  it("el mes y el de al lado: al volver al de hoy se queda en hoy", () => {
    expect(nombreDeMes("2026-12")).toBe("diciembre de 2026");
    expect(diaDelMesVecino("2026-12", 1, HOY)).toBe("2027-01-01");
    expect(diaDelMesVecino("2026-01", -1, HOY)).toBe("2025-12-01");
    expect(diaDelMesVecino("2026-11", 1, HOY)).toBe(HOY);
  });
  it("las flechas mueven la semana o el mes, y «Hoy» solo sale si no se está viendo", () => {
    const de = (q: Record<string, string>) => comoMoverse(leerPedido(q, HOY), HOY, CR);
    expect(de({})).toEqual({
      titulo: "Hoy, miércoles 23 de diciembre",
      antes: { href: "/panel/agenda?vista=dia&fecha=2026-12-22", nombre: "Día anterior" },
      despues: { href: "/panel/agenda?vista=dia&fecha=2026-12-24", nombre: "Día siguiente" },
      hoy: null,
    });
    // El domingo, «mañana» está en la otra semana: igual queda a un toque.
    expect(de({ fecha: "2026-12-27" }).despues!.href).toBe("/panel/agenda?vista=dia&fecha=2026-12-28");
    expect(de({ fecha: "2026-12-24" }).hoy).toBe("/panel/agenda?vista=dia&fecha=2026-12-23");
    expect(de({ vista: "semana", fecha: "2026-12-27" })).toMatchObject({
      titulo: "Del 21 al 27 de diciembre",
      antes: { href: "/panel/agenda?vista=semana&fecha=2026-12-20", nombre: "Semana anterior" },
      despues: { href: "/panel/agenda?vista=semana&fecha=2027-01-03", nombre: "Semana siguiente" },
      hoy: null,
    });
    expect(de({ vista: "mes", fecha: "2026-11-05" })).toMatchObject({ titulo: "Noviembre de 2026", despues: { href: "/panel/agenda?vista=mes&fecha=2026-12-23" }, hoy: "/panel/agenda?vista=mes&fecha=2026-12-23" });
    expect(de({ vista: "lista", fecha: "2026-11-05" })).toEqual({ titulo: "Hoy, miércoles 23 de diciembre", antes: null, despues: null, hoy: null });
  });
  it("la pestaña del navegador dice qué día se ve, si no es el de hoy", () => {
    const de = (q: Record<string, string>) => tituloDePestana(leerPedido(q, HOY), HOY, CR);
    expect([{}, { vista: "semana" }, { vista: "mes" }, { vista: "lista", ver: "pasadas" }].map((q) => de(q as Record<string, string>))).toEqual(["Mi día · Agenda", "Semana · Agenda", "Mes · Agenda", "Todas las visitas"]);
    expect(de({ fecha: "2026-12-24" })).toBe("Mañana, jueves 24 de diciembre · Agenda");
    expect(de({ vista: "semana", fecha: "2026-12-24" })).toBe("Semana · Agenda");
    expect(de({ vista: "mes", fecha: "2027-01-05" })).toBe("Enero de 2027 · Agenda");
  });
  it("qué días se leen para cada vista", () => {
    const de = (q: Record<string, string>) => rangoDe(leerPedido(q, HOY), HOY);
    expect(de({ fecha: "2026-12-31" })).toEqual({ desde: "2026-12-31", hasta: "2026-12-31" });
    expect(de({ vista: "semana", fecha: "2026-12-31" })).toEqual({ desde: "2026-12-28", hasta: "2027-01-03" });
    expect(de({ vista: "mes", fecha: "2028-02-10" })).toEqual({ desde: "2028-02-01", hasta: "2028-02-29" });
    expect(de({ vista: "lista", mes: "2026-12" })).toEqual({ desde: "2026-12-01", hasta: "2026-12-31" });
    expect(de({ vista: "lista" })).toEqual({ desde: "2026-09-24", hasta: "2028-01-27" });
    expect(de({ vista: "lista", todo: "si" }).desde).toBe("2021-12-24");
  });
  it("los ratos cortos y las marcas de la semana", () => {
    expect([0, 25, 60, 80, 120].map(rato)).toEqual(["0 min", "25 min", "1 h", "1 h 20 min", "2 h"]);
    expect([0, 8 * 60, 12 * 60, 15 * 60].map(marcaDeHora)).toEqual(["12 a. m.", "8 a. m.", "12 p. m.", "3 p. m."]);
  });
  it("la tira de días dice cuántas visitas hay y cuál es hoy", () => {
    const tira = tiraDeDias(semanaDe(HOY).map((fecha, i) => ({ fecha, visitas: i })), HOY);
    expect(tira.map((d) => `${d.corto} ${d.numero}`)).toEqual(["lun 21", "mar 22", "mié 23", "jue 24", "vie 25", "sáb 26", "dom 27"]);
    expect(tira.filter((d) => d.esHoy).map((d) => d.fecha)).toEqual([HOY]);
  });
});

describe("Una visita", () => {
  const como = (estado: EstadoCita, cuando: string) => estadoDeVisita(visita("a", cuando, "Escazú", estado), AHORA);
  it("cada estado con su palabra y su color; al terminar, lo que falta es anotar", () => {
    expect(como("agendada", "2026-12-23T16:00")).toEqual({ tono: "ambar", texto: "Por confirmar" });
    expect(como("confirmada", "2026-12-23T16:00")).toEqual({ tono: "verde", texto: "Confirmada" });
    expect(como("agendada", "2026-12-23T13:00")).toEqual({ tono: "verde", texto: "Ahora" });
    expect(como("confirmada", "2026-12-23T08:00")).toEqual({ tono: "morado", texto: "Falta anotar" });
    expect(como("realizada", "2026-12-23T08:00")).toEqual({ tono: "gris", texto: "Se hizo" });
    expect(como("no_asistio", "2026-12-23T08:00")).toEqual({ tono: "rojo", texto: "No llegó" });
    expect(como("cancelada", "2026-12-23T16:00")).toEqual({ tono: "gris", texto: "Cancelada" });
  });
  it("los datos de la casa en una línea; lo que no se sabe no va", () => {
    expect(datosDeCasa(casa("Escazú")!)).toBe("Escazú · DP-000123 · $350.000 · 3\u00a0cuartos · 2½\u00a0baños");
    expect(datosDeCasa({ ...casa(null, "Santa Ana")!, operacion: "alquiler", moneda: "CRC", precio: 850_000, habitaciones: 1, banos: null })).toBe("Santa Ana · DP-000123 · ₡850.000\u00a0al\u00a0mes · 1\u00a0cuarto");
    expect(datosDeCasa({ ...casa(null)!, precio: null, habitaciones: 0, banos: 0 })).toBe("DP-000123");
  });
  it("lo que busca, sin partir una cifra al pasar de renglón", () => {
    expect(sinPartir("Compra · casa · Escazú · hasta $1.150.000 · 3 cuartos")).toBe("Compra · casa · Escazú · hasta\u00a0$1.150.000 · 3\u00a0cuartos");
    expect(sinPartir("")).toBe("");
  });
  const antes = (estado: EstadoCita, cuando: string, comoFue: string | null = null, titulo: string | null = "Villa en Lindora"): VisitaAnterior => ({ id: cuando, inicio: local(cuando).toISOString(), estado, casa: titulo, comoFue });
  it("cuántas veces ha venido y qué dijo de la última; las que no hizo no cuentan", () => {
    expect(yaVino([], CR)).toBeNull();
    expect(yaVino([antes("no_asistio", "2026-12-15T10:00")], CR)).toBeNull();
    expect(yaVino([antes("cancelada", "2026-12-15T10:00"), antes("realizada", "2026-12-12T10:00", "Le encantó la cocina")], CR)).toBe("Segunda visita. El 12 de diciembre vio Villa en Lindora: Le encantó la cocina");
    expect(yaVino([antes("realizada", "2026-12-12T10:00", null, null), antes("realizada", "2026-12-02T10:00")], CR)).toBe("Tercera visita. El 12 de diciembre vio una casa");
    expect(yaVino(Array.from({ length: 10 }, () => antes("realizada", "2026-12-12T10:00")), CR)).toMatch(/^Visita número 11\./);
  });
  it("cuántas veces seguidas no ha llegado", () => {
    expect(plantones([])).toBe(0);
    expect(plantones([antes("no_asistio", "2026-12-15T10:00"), antes("cancelada", "2026-12-14T10:00"), antes("no_asistio", "2026-12-12T10:00"), antes("realizada", "2026-12-01T10:00")])).toBe(2);
    expect(plantones([antes("realizada", "2026-12-15T10:00"), antes("no_asistio", "2026-12-12T10:00")])).toBe(0);
  });
});

describe("Mi día en una línea", () => {
  const hechos = (visitas: VisitaAgenda[], fecha = HOY, ahora = AHORA) => hechosDelDia(ruta(visitas, fecha, ahora), ahora, CR);
  const dia = [visita("a", "2026-12-23T08:00", "Curridabat"), visita("b", "2026-12-23T14:00", "Río Oro"), visita("c", "2026-12-23T16:00", "Escazú", "agendada")];

  it("cuántas, a qué hora salir, qué falta y a qué hora se vuelve", () => {
    // Antes de la hora de salir a Río Oro.
    const ahora = local("2026-12-23T12:30");
    const [n, sal, confirmar, anotar, vuelve] = hechos(dia, HOY, ahora);
    expect([n, confirmar, anotar]).toEqual(["3 visitas", "1 sin confirmar", "1 sin anotar"]);
    const m = minutosEntre("Escazú", "Lindora")!;
    expect(vuelve).toBe(`vuelves cerca de las 5:${String(m).padStart(2, "0")} p. m.`);
    // A la misma hora que dice la frase de Inicio y del plan.
    const frase = ruta(dia, HOY, ahora).siguiente!.salida!;
    expect(frase).toContain(sal!.replace("sal a ", ""));
  });
  it("si la hora de salir ya pasó, lo dice en vez de mandar a salir antes", () => {
    const { salir } = ruta([dia[2]!]).paradas[0]!.traslado!;
    const [justoAntes, despues] = [new Date(salir.getTime() - 60_000), new Date(salir.getTime() + 60_000)];
    expect(hechos([dia[2]!], HOY, justoAntes)[1]).toMatch(/^sal a las \d+:\d\d p\. m\.$/);
    expect(hechos([dia[2]!], HOY, despues)[1]).toBe(hechos([dia[2]!], HOY, justoAntes)[1]!.replace("sal", "la salida era"));
    const texto = (ahora: Date) => camino(ruta([dia[2]!], HOY, ahora).paradas[0]!, "Lindora", ahora)!.texto;
    expect(texto(justoAntes)).toMatch(/^Sal de Lindora a las \d+:\d\d p\. m\. \(\d+ min\)$/);
    expect(texto(despues)).toBe(texto(justoAntes).replace("Sal", "La salida era"));
  });
  it("de un día que pasó dice cómo salió, y cuenta lo mismo que la tira: todas menos las canceladas", () => {
    const pasado = [
      visita("a", "2026-12-21T08:00", "Escazú", "realizada"),
      visita("b", "2026-12-21T10:00", "Escazú", "realizada"),
      visita("c", "2026-12-21T13:00", "Escazú", "no_asistio"),
      visita("d", "2026-12-21T15:00", "Escazú", "confirmada"),
      visita("e", "2026-12-21T16:00", "Escazú", "cancelada"),
    ];
    expect(hechos(pasado, "2026-12-21")).toEqual(["4 visitas", "2 se hicieron", "1 no llegó", "1 sin anotar"]);
    expect(resumenMes(pasado, "2026-12", AHORA, CR).porDia["2026-12-21"]!.visitas).toBe(4);
    expect(encabezadoDelDia(ruta(pasado, "2026-12-21"), CR).visitas).toBe(4);
  });
  it("la que viene de la noche anterior se muestra, pero ya se contó en su día", () => {
    const [anoche, tarde] = [visita("a", "2026-12-30T23:30", false, "agendada", 90), visita("b", "2026-12-31T14:00", "Curridabat", "agendada")];
    expect(ruta([anoche, tarde], "2026-12-31").paradas).toHaveLength(2);
    expect(hechos([anoche, tarde], "2026-12-31").slice(0, 1)).toEqual(["1 visita"]);
    expect(hechos([anoche, tarde], "2026-12-31")).toContain("1 sin confirmar");
    expect(hechos([anoche], "2026-12-30")).toEqual(["1 visita", "1 sin confirmar"]);
    // Sola, no se dice «Sin visitas» con ella debajo.
    expect(hechos([anoche], "2026-12-31")).toEqual(["Sin más visitas"]);
    // En la semana se dice igual.
    expect(encabezadoDelDia(ruta([anoche], "2026-12-31"), CR).cuenta).toBe("Sin más visitas");
    expect(encabezadoDelDia(ruta([anoche, tarde], "2026-12-31"), CR).cuenta).toBe("1 visita");
  });
  it("sin visitas, y sin hora de salida si no se sabe la zona", () => {
    expect(hechos([], "2026-12-26")).toEqual(["Sin visitas"]);
    expect(hechos([visita("a", "2026-12-24T10:00", null)], "2026-12-24")).toEqual(["1 visita"]);
  });
});

describe("El camino entre visitas", () => {
  const de = (visitas: VisitaAgenda[], extra = {}, fecha = "2026-12-31") => ruta(visitas, fecha, AHORA, extra).paradas;
  it("dice la frase de Inicio; si no da tiempo lo marca y dice entre qué zonas", () => {
    const [primera, segunda] = de([visita("a", "2026-12-31T14:00", "Curridabat"), visita("b", "2026-12-31T15:15", "Escazú")]);
    expect(camino(primera!, "Lindora", AHORA)).toEqual({ texto: primera!.salida, mal: false, arreglo: null });
    expect(noDaTiempo(primera!)).toBeNull();
    expect(camino(segunda!, "Lindora", AHORA)).toMatchObject({ mal: true, texto: expect.stringContaining("min tarde") });
    expect(noDaTiempo(segunda!)).toBe(`No da tiempo entre Curridabat y Escazú: llegarías unos ${segunda!.traslado!.tarde} min tarde.`);
  });
  it("de lo que no se sabe dice qué falta y dónde se arregla, nunca 0 minutos", () => {
    const [sinCasa] = de([visita("a", "2026-12-31T10:00", false)]);
    expect(camino(sinCasa!, "Lindora", AHORA)).toEqual({ texto: "No sé cuánto se tarda: la visita no tiene casa.", mal: false, arreglo: { href: "/panel/agenda/visita/a", texto: "Elegir la casa" } });
    const [sinZona] = de([visita("a", "2026-12-31T10:00", null)]);
    expect(camino(sinZona!, "Lindora", AHORA)?.arreglo).toEqual({ href: "/panel/propiedades/60000000-0000-4000-8000-000000000001", texto: "Poner la zona" });
    const [sinBase] = de([visita("a", "2026-12-31T10:00", "Escazú")], { corredor: { ...corredor, zona_base: null } });
    expect(camino(sinBase!, null, AHORA)?.arreglo).toEqual({ href: "/panel/agenda/horario", texto: "Decir de dónde sales" });
    // Lo que falta es de la visita de antes, que ya tiene su propio aviso.
    const [, despues] = de([visita("a", "2026-12-31T10:00", null), visita("b", "2026-12-31T14:00", "Escazú")]);
    expect(camino(despues!, "Lindora", AHORA)).toMatchObject({ texto: expect.stringContaining("la visita de antes"), arreglo: null });
  });
  it("de las que ya pasaron dice cuánto fue, y no pide arreglar nada", () => {
    const [hecha] = de([visita("a", "2026-12-23T08:00", "Curridabat", "realizada")], {}, HOY);
    expect(camino(hecha!, "Lindora", AHORA)).toEqual({ texto: `${minutosEntre("Lindora", "Curridabat")} min desde Lindora`, mal: false, arreglo: null });
    const [vieja] = de([visita("a", "2026-12-23T08:00", null, "realizada")], {}, HOY);
    expect(camino(vieja!, "Lindora", AHORA)).toBeNull();
  });
  it("la que viene de ayer no tiene camino", () => {
    const [p] = de([visita("a", "2026-12-30T23:30", "Escazú", "confirmada", 90)]);
    expect(p!.vieneDeAyer).toBe(true);
    expect(camino(p!, "Lindora", AHORA)).toBeNull();
  });
  it("todo el día en Google Maps: desde la zona base, una parada por zona y solo las que faltan", () => {
    const dia = [visita("a", "2026-12-23T08:00", "Curridabat"), visita("b", "2026-12-23T14:00", "Río Oro"), visita("c", "2026-12-23T15:30", "Río Oro"), visita("d", "2026-12-23T17:00", "Escazú")];
    const q = new URL(rutaEnMaps(ruta(dia).paradas, "Lindora", AHORA)!).searchParams;
    expect(Object.fromEntries(q)).toMatchObject({ origin: "Lindora, Costa Rica", waypoints: "Río Oro, Costa Rica", destination: "Escazú, Costa Rica" });
    expect(rutaEnMaps(ruta([dia[0]!]).paradas, "Lindora", AHORA)).toBeNull();
    expect(new URL(rutaEnMaps(ruta([dia[3]!]).paradas, null, AHORA)!).searchParams.has("origin")).toBe(false);
    // De una zona que no se conoce no se dice la hora de salir: tampoco se le manda a Google, que buscaría cualquier cosa parecida.
    expect(new URL(rutaEnMaps(ruta([dia[3]!]).paradas, "mi casa", AHORA)!).searchParams.has("origin")).toBe(false);
  });
});

describe("Ratos libres", () => {
  it("dice de qué hora a qué hora, cuánto es, y agenda en la primera hora que de verdad se puede", () => {
    const [manana, tarde] = ratosLibres(ruta([], "2026-12-24"), "Lindora", CR);
    expect([manana!.texto, manana!.dura]).toEqual(["De 8:00\u00a0a.\u00a0m. a 12:00\u00a0p.\u00a0m.", "4 horas"]);
    expect(manana).toMatchObject({ href: "/panel/agenda/nueva?fecha=2026-12-24&hora=08:00", ojo: null });
    expect(tarde!.href).toBe("/panel/agenda/nueva?fecha=2026-12-24&hora=13:00");
    expect(cuantoLibre(ruta([], "2026-12-24").huecos)).toBe("8 horas libres");
  });
  it("cuánto suman es lo mismo que dice cada uno: hora y media no es una hora", () => {
    const libre = (...minutos: number[]) => cuantoLibre(minutos.map((m) => ({ desde: AHORA, hasta: new Date(AHORA.getTime() + m * 60_000), horas: [], faltaZona: false })));
    expect([libre(60), libre(90), libre(45), libre(150, 75), libre()]).toEqual(["1 hora libre", "1 h 30 min libres", "45 min libres", "3 h 45 min libres", null]);
  });
  it("nunca ofrece una hora que ya pasó", () => {
    // Son las 8:30 y agenda con 3 horas de anticipación: la primera es a las 12 o después.
    const r = ruta([], HOY, local("2026-12-23T08:30"));
    for (const l of ratosLibres(r, "Lindora", CR)) expect(l.href >= "/panel/agenda/nueva?fecha=2026-12-23&hora=11:30").toBe(true);
    expect(ratosLibres(ruta([]), "Lindora", CR)).toEqual([]);
  });
  it("si el camino no alcanza para todas las zonas dice para cuáles, y avisa si falta la zona de una visita", () => {
    // Entre las dos de Escazú no da tiempo de ir a Jacó y volver.
    const r = ruta([visita("a", "2026-12-24T08:00", "Escazú"), visita("b", "2026-12-24T11:30", "Escazú"), visita("c", "2026-12-24T16:00", "Jacó")], "2026-12-24");
    expect(ratosLibres(r, "Lindora", CR)[0]).toMatchObject({ href: "/panel/agenda/nueva?fecha=2026-12-24&hora=10:00", ojo: "Alcanza si la casa queda por Lindora o Escazú" });
    const sinZona = ruta([visita("a", "2026-12-24T10:00", null)], "2026-12-24");
    expect(ratosLibres(sinZona, "Lindora", CR).some((l) => l.ojo === "Puede que no alcance: falta la zona de una visita")).toBe(true);
  });
  // Antes decía siempre que no había horario, aunque lo hubiera y solo se hubiera pasado la hora.
  it("si no hay, dice por qué", () => {
    const por = (fecha: string) => sinRatosLibres({ fecha, hoy: HOY, horarios, asistente: "Patty" });
    expect(por("2026-12-27")).toBe("Ese día no recibes visitas: Patty no las ofrece.");
    expect(por(HOY)).toBe("Hoy ya no queda tiempo para otra visita.");
    expect(por("2026-12-24")).toBe("Ese día ya está lleno.");
  });
});

describe("La semana", () => {
  it("lo que cruza la medianoche se corta en cada día, y va aparte para no estirar la semana", () => {
    const v = visita("a", "2026-12-30T23:30", "Escazú", "confirmada", 90);
    expect(trozoDelDia(v, "2026-12-30", CR)).toEqual({ desde: 1410, hasta: 1440 });
    expect(trozoDelDia(v, "2026-12-31", CR)).toEqual({ desde: 0, hasta: 60 });
    expect(trozoDelDia(v, "2027-01-01", CR)).toBeNull();
    for (const fecha of ["2026-12-30", "2026-12-31"]) expect(ponerEnElDia([v], fecha, CR)).toEqual({ trozos: [], aparte: [v] });
    // Termina justo a medianoche: del día siguiente ya no es.
    expect(trozoDelDia(visita("b", "2026-12-30T23:00", "Escazú"), "2026-12-31", CR)).toBeNull();
  });
  const lugares = (visitas: VisitaAgenda[], otros?: { desde: number; hasta: number }[]) => ponerEnElDia(visitas, "2026-12-24", CR, otros).trozos.map((t) => [t.visita.id, t.tira ? "tira" : "bloque", `${t.carril + 1} de ${t.tira ? t.tiras : t.carriles}`]);
  it("dos que se cruzan van lado a lado; las que no, ocupan todo el ancho", () => {
    const [a, b, c] = [visita("a", "2026-12-24T09:00", "Escazú", "no_asistio"), visita("b", "2026-12-24T09:30", "Escazú"), visita("c", "2026-12-24T11:00", "Escazú")];
    expect(ponerEnElDia([c, b, a], "2026-12-24", CR).trozos.map((t) => [t.desde, t.hasta])).toEqual([[540, 600], [570, 630], [660, 720]]);
    expect(lugares([c, b, a])).toEqual([["a", "bloque", "1 de 2"], ["b", "bloque", "2 de 2"], ["c", "bloque", "1 de 1"]]);
  });
  it("una cancelada no le quita ancho a la que se agendó en su lugar, ni tapa el «+» de una hora libre o lo apartado", () => {
    const cancelada = visita("cancelada", "2026-12-24T09:00", "Escazú", "cancelada");
    expect(lugares([cancelada, visita("nueva", "2026-12-24T09:00", "Escazú")])).toEqual([["nueva", "bloque", "1 de 1"], ["cancelada", "tira", "1 de 1"]]);
    expect(lugares([cancelada], [{ desde: 480, hasta: 720 }])).toEqual([["cancelada", "tira", "1 de 1"]]);
    // Sin nada en su lugar (un día que ya pasó) se ve completa; y dos canceladas de la misma hora caben las dos.
    expect(lugares([cancelada], [{ desde: 600, hasta: 720 }])).toEqual([["cancelada", "bloque", "1 de 1"]]);
    expect(lugares([cancelada, { ...cancelada, id: "otra" }, visita("nueva", "2026-12-24T09:30", "Escazú")])).toEqual([["cancelada", "tira", "1 de 2"], ["otra", "tira", "2 de 2"], ["nueva", "bloque", "1 de 1"]]);
  });
  it("en un bloque chico la hora va sin «a. m.»: la columna ya lo dice", () => {
    expect(["9:30\u00a0a.\u00a0m.", "12:05 p. m.", "Hasta la 1:00 a. m."].map(sinMitad)).toEqual(["9:30", "12:05", "Hasta la 1:00"]);
  });
  it("se dibuja desde su primera hora hasta la última, en horas enteras, y se estira si hay algo afuera", () => {
    expect(horasALaVista(horarios, [])).toEqual({ desde: 480, hasta: 1020 });
    expect(horasALaVista(horarios, [{ desde: 7 * 60 + 15, hasta: 8 * 60 }, { desde: 18 * 60, hasta: 18 * 60 + 30 }])).toEqual({ desde: 420, hasta: 1140 });
    expect(horasALaVista([], [])).toEqual({ desde: 480, hasta: 1020 });
  });
  it("cada día dice cuántas visitas, cuánto carro y si algo no da tiempo", () => {
    const apretado = ruta([visita("a", "2026-12-31T14:00", "Curridabat"), visita("b", "2026-12-31T15:15", "Escazú")], "2026-12-31");
    expect(encabezadoDelDia(apretado, CR)).toMatchObject({ visitas: 2, noDa: true, carro: expect.stringMatching(/^\d+ (min|h)/) });
    expect(encabezadoDelDia(ruta([visita("a", "2026-12-24T10:00", "Escazú"), visita("b", "2026-12-24T14:00", null)], "2026-12-24"), CR).carro).toMatch(/^al menos /);
    expect(encabezadoDelDia(ruta([], "2026-12-26"), CR)).toEqual({ visitas: 0, cuenta: "Sin visitas", carro: null, noDa: false });
  });
});

describe("Todas", () => {
  const todas = [
    visita("viene", "2026-12-24T09:00", "Escazú"),
    visita("sin-confirmar", "2026-12-24T11:00", "Escazú", "agendada"),
    visita("ahora", "2026-12-23T13:00", "Escazú", "agendada"),
    visita("sin-anotar", "2026-12-23T08:00", "Escazú"),
    visita("hecha", "2026-12-20T09:00", "Escazú", "realizada"),
    visita("no-llego", "2026-12-19T09:00", "Escazú", "no_asistio"),
    visita("cancelada", "2026-12-28T09:00", "Escazú", "cancelada"),
  ];
  const ids = (ver: (typeof VER)[number]["id"]) => todas.filter((v) => entraEn(ver, v, AHORA)).map((v) => v.id);

  it("cada visita está en próximas, en pasadas o en canceladas, y en ninguna dos veces", () => {
    expect(ids("proximas")).toEqual(["viene", "sin-confirmar", "ahora"]);
    expect(ids("pasadas")).toEqual(["sin-anotar", "hecha", "no-llego"]);
    expect(ids("canceladas")).toEqual(["cancelada"]);
    expect(ids("sin_confirmar")).toEqual(["sin-confirmar"]);
    expect(ids("sin_anotar")).toEqual(["sin-anotar"]);
    expect(cuantasEn(todas, AHORA)).toEqual({ proximas: 3, sin_confirmar: 1, sin_anotar: 1, pasadas: 3, canceladas: 1 });
  });
  it("las cifras del mes son las mismas que salen al abrir cada una", () => {
    const mes = resumenMes(todas, "2026-12", AHORA, CR);
    const salio = (s: string) => todas.filter((v) => entraEn("pasadas", v, AHORA) && comoSalio(v, AHORA) === s).length;
    expect([mes.hechas, mes.noLlegaron, mes.canceladas, mes.sinAnotar, mes.porConfirmar]).toEqual([salio("realizada"), salio("no_asistio"), ids("canceladas").length, ids("sin_anotar").length, ids("sin_confirmar").length]);
  });
  it("abre en la pestaña pedida o en la primera que tenga algo", () => {
    const nada = { proximas: 0, sin_confirmar: 0, sin_anotar: 0, pasadas: 0, canceladas: 0 };
    expect(verQue(null, nada)).toBe("proximas");
    expect(verQue(null, { ...nada, pasadas: 2 })).toBe("pasadas");
    expect(verQue("canceladas", { ...nada, pasadas: 2 })).toBe("canceladas");
  });
  it("cuántas veces se ha enseñado una casa", () => {
    expect(vecesQueSeEnseno(todas, AHORA)).toBe("Se ha enseñado 1 vez · 1 vez no llegaron · 3 por venir");
    expect(vecesQueSeEnseno([], AHORA)).toBe("Todavía no se ha enseñado");
  });
  it("se busca por nombre sin tildes, teléfono o código, y se filtra por zona y por cómo salió", () => {
    const con = [
      visita("a", "2026-12-20T09:00", "Escazú", "realizada", 60, { cliente: { ...todas[0]!.cliente, nombre: "Sofía Méndez" } }),
      visita("b", "2026-12-21T09:00", "Curridabat", "no_asistio"),
      visita("c", "2026-12-22T09:00", "Escazú"),
      visita("d", "2026-12-24T09:00", "Escazú"),
    ];
    const quedan = (f: Partial<Parameters<typeof filtrar>[1]>) => filtrar(con, { ver: "pasadas", ...f }, AHORA).map((v) => v.id);
    expect(quedan({})).toEqual(["c", "b", "a"]);
    expect(quedan({ q: "mendez" })).toEqual(["a"]);
    expect(quedan({ q: "8800 0001" })).toEqual(["c", "b", "a"]);
    expect(quedan({ q: "dp-000123 curridabat" })).toEqual(["b"]);
    expect(quedan({ zona: "Escazú", estado: "sin_anotar" })).toEqual(["c"]);
    expect(quedan({ ver: "proximas" })).toEqual(["d"]);
  });
  it("lo escrito que está en otra pestaña se dice, con las que salen al abrirla", () => {
    const de = (nombre: string) => ({ cliente: { ...todas[0]!.cliente, nombre } });
    const con = [
      visita("a", "2026-12-24T09:00", "Escazú", "confirmada", 60, de("Ana Solís")),
      visita("b", "2026-12-15T09:00", "Curridabat", "cancelada", 60, de("Ana Solís")),
      visita("c", "2026-12-23T08:00", "Escazú", "confirmada", 60, de("Natalia Quesada")),
      visita("d", "2026-12-12T09:00", "Escazú", "realizada", 60, de("Natalia Quesada")),
    ];
    const donde = (ver: (typeof VER)[number]["id"], q: string, zona: string | null = null) => dondeMasEsta(otrasPestanas(con, ver, AHORA), q, zona).map((o) => `${o.nombre} ${o.cuantas}`);
    // En «Pasadas» no hay ninguna de Ana: está en las otras dos.
    expect(donde("pasadas", "solis")).toEqual(["Próximas 1", "Canceladas 1"]);
    expect(donde("pasadas", "solis", "Escazú")).toEqual(["Próximas 1"]);
    // «Sin anotar» es parte de «Pasadas»: ahí están esa y otra más.
    expect(donde("sin_anotar", "natalia")).toEqual(["Pasadas 2"]);
    expect(donde("pasadas", "natalia")).toEqual([]);
    // Sin nada escrito no dice nada, y lo que no hay en ninguna, tampoco.
    expect(donde("pasadas", "  ")).toEqual([]);
    expect(donde("pasadas", "zutano")).toEqual([]);
  });
  it("lo que se baja se llama como lo que se está viendo", () => {
    const de = (q: Record<string, string>, codigo?: string) => nombreDeLista(leerPedido(q, HOY), "pasadas", codigo ? { codigo } : null, HOY, CR);
    expect(de({})).toBe("Visitas del miércoles 23 de diciembre");
    expect(de({ vista: "semana" })).toBe("Visitas del 21 al 27 de diciembre");
    expect(de({ vista: "mes" })).toBe("Visitas de diciembre de 2026");
    expect(de({ vista: "lista" })).toBe("Visitas pasadas");
    expect(de({ vista: "lista", mes: "2026-11" }, "DP-000123")).toBe("Visitas pasadas de noviembre de 2026 a DP-000123");
  });
  it("la lista para bajar trae una columna por título, con la fecha y el teléfono como se leen", () => {
    const fila = filaDeLista(visita("a", "2026-12-23T08:00", "Curridabat", "realizada", 45, { comoFue: "Le gustó", notas: "Trae a la mamá" }), AHORA, CR);
    expect(fila).toHaveLength(TITULOS_LISTA.length);
    expect(fila).toEqual(["23/12/2026", "8:00 a. m.", "8:45 a. m.", "Laura Mora", "+506 8800 0001", "Casa en Curridabat", "DP-000123", "Curridabat", "$350.000", "Se hizo", "Le gustó", "Trae a la mamá"]);
    expect(filaDeLista(visita("b", "2026-12-23T08:00", false), AHORA, CR).slice(5, 9)).toEqual([undefined, undefined, null, null]);
  });
});

it("la cuadrícula del mes siempre trae semanas enteras", () => {
  for (const mes of ["2026-02", "2026-12", "2027-01"]) for (const semana of cuadriculaMes(mes)) expect(semana).toHaveLength(7);
});
