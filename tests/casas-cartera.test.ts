import { describe, expect, it } from "vitest";
import type { FilaVisita } from "../lib/crm/cartera";
import { GRUPOS_CASAS, ordenarPorImportancia, totalesCasas, type FilaActividad, type FilaAnuncio, type FilaCasaCompleta, type FilaDueno } from "../lib/crm/casas";
import { AHORA, ZONA, anuncio, armar, casa, cliente, dia, hace, una, visita } from "./casas-base";

describe("desde cuándo está en venta", () => {
  it("cuenta desde su primer anuncio publicado y dice que es de Encuentra24", () => {
    const c = una({ anuncios: [anuncio({ id: "a2", estado: "vencido", publicado_en: dia(60), vence_en: dia(30) }), anuncio()] });
    expect(c.publicada).toMatchObject({ dias: 60, desde: "2026-10-24", fuente: "encuentra24", texto: "En Encuentra24 desde el 24 de octubre" });
    expect(c.enPanel).toMatchObject({ dias: 100 });
  });

  it("sin anuncio publicado cuenta desde que entró al panel y no lo hace pasar por otra cosa", () => {
    const c = una({ anuncios: [anuncio({ estado: "borrador", url: null, publicado_en: null, vence_en: null })] });
    expect(c.publicada).toMatchObject({ dias: 100, fuente: "panel" });
    expect(c.publicada.texto).toBe("En el panel desde el 14 de septiembre");
  });

  it("una casa del sitio avisa que esa fecha es cuando llegó, no cuando salió a la venta", () => {
    expect(una({ casas: [casa({ codigo: "DP-AB12CD" })] })).toMatchObject({ delSitio: true, publicada: { texto: "Llegó de tu sitio el 14 de septiembre: allá puede llevar más" } });
  });

  it("si el anuncio ya no está puesto, lo dice", () => {
    expect(una({ anuncios: [anuncio({ estado: "pausado" })] }).publicada.texto).toBe("Se publicó el 3 de diciembre; hoy no está en Encuentra24");
  });

  it("usa el día de Costa Rica, no el de Londres", () => {
    // 20 de diciembre a las 8:00 p. m. en Costa Rica ya es 21 en UTC.
    expect(una({ casas: [casa({ created_at: "2026-12-21T02:00:00Z" })] }).enPanel).toMatchObject({ desde: "2026-12-20", dias: 3 });
  });

  it("en una vendida cuenta hasta el día del cierre", () => {
    const c = una({
      casas: [casa({ estado: "vendida" })],
      clientes: [cliente("c1", { etapa: "cerrado", cierre_propiedad_id: "k1", cierre_precio: 480_000, cierre_comision: 24_000, cierre_at: hace(30) })],
    });
    expect(c.enPanel.dias).toBe(70);
    expect(c.cierre).toMatchObject({ dias: 70, clienteId: "c1", precio: 480_000, moneda: "USD", comision: 24_000, rebaja: 4 });
  });
});

describe("precio por metro", () => {
  it("divide entre los metros construidos y, en lotes y fincas, entre los de terreno", () => {
    expect(una().porM2).toMatchObject({ valor: 2000, texto: "$2.000 por m²", base: "construccion" });
    expect(una({ casas: [casa({ tipo: "lote", precio: 340_000, m2_terreno: 2400, m2_construccion: null })] }).porM2).toMatchObject({ valor: 141.67, texto: "$142 por m²", base: "terreno" });
  });

  it("en alquiler lo dice por mes y con decimales si es una cifra chica", () => {
    expect(una({ casas: [casa({ operacion: "alquiler", precio: 2800, m2_construccion: 145 })] }).porM2.texto).toBe("$19,31 por m² al mes");
  });

  it("sin precio o sin metros no inventa: dice qué falta", () => {
    expect(una({ casas: [casa({ precio: null })] }).porM2).toMatchObject({ valor: null, texto: null, nota: "Falta el precio" });
    expect(una({ casas: [casa({ m2_construccion: null })] }).porM2).toMatchObject({ valor: null, nota: "Faltan los metros de construcción" });
    expect(una({ casas: [casa({ tipo: "lote", m2_terreno: 0 })] }).porM2.nota).toBe("Faltan los metros de terreno");
  });

  // $ por m²: k1 2.000; las otras 1.600, 1.800, 2.400 y 10.000 (pausada, no cuenta).
  const otras = [
    casa({ id: "k2", precio: 400_000, zona: "Heredia" }),
    casa({ id: "k3", precio: 450_000, zona: "Heredia" }),
    casa({ id: "k4", precio: 600_000, zona: "Alajuela" }),
    casa({ id: "k5", precio: 2_500_000, estado: "inactiva" }),
  ];

  it("la compara con la del medio de sus otras casas en oferta y dice cuántas son", () => {
    expect(una({ casas: [casa(), ...otras] }).porM2.comparacion).toMatchObject({
      mediana: 1800,
      cuantas: 3,
      pct: 11,
      donde: null,
      raro: false,
      texto: "11 % arriba de tus otras 3 casas en venta",
    });
  });

  it("con dos parecidas no compara", () => {
    const c = una({ casas: [casa(), ...otras.slice(0, 2)] });
    expect(c.porM2.comparacion).toBeNull();
    expect(c.porM2.nota).toBe("No tienes con qué comparar todavía");
  });

  it("no mezcla dólares con colones, ventas con alquileres ni casas con lotes", () => {
    const distintas = [casa({ id: "k2", moneda: "CRC" }), casa({ id: "k3", operacion: "alquiler", precio: 2000 }), casa({ id: "k4", tipo: "apartamento" }), casa({ id: "k5" })];
    expect(una({ casas: [casa(), ...distintas] }).porM2.comparacion).toBeNull();
  });

  it("si en su zona hay tres o más, compara solo con esas", () => {
    const zona = ["k6", "k7", "k8"].map((id) => casa({ id, precio: 550_000 }));
    expect(una({ casas: [casa(), ...otras, ...zona] }).porM2.comparacion).toMatchObject({ mediana: 2200, cuantas: 3, donde: "Escazú", texto: "9 % abajo de tus otras 3 casas en venta en Escazú" });
  });

  it("una diferencia enorme casi siempre es un dato malo: manda a revisarlo", () => {
    const c = armar({ casas: [casa({ precio: 200_000 }), ...otras.slice(0, 3)] })[0]!;
    expect(c.porM2.comparacion).toMatchObject({ pct: -56, raro: true, texto: "56 % abajo de tus otras 3 casas en venta: revisa el precio o los metros" });
  });
});

describe("quiénes la quieren", () => {
  const visitas = [visita("v1", "c2", 5, "realizada"), visita("v2", "c3", 6, "realizada"), visita("v3", "c5", 9, "realizada"), visita("v4", "c6", 7, "cancelada")];
  const clientes = [
    cliente("c1", { propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: "440000" }),
    // Sin casa anotada: cuenta la que fue a ver.
    cliente("c2"),
    // Fue a verla, pero le interesa otra.
    cliente("c3", { propiedad_interes_id: "k2" }),
    // Llegó por el anuncio y no hay nada más anotado.
    cliente("c4", { anuncio_id: "a1", created_at: hace(5) }),
    cliente("c5", { etapa: "perdido", motivo_perdida: "No le alcanzó el dinero" }),
    cliente("c6", { propiedad_interes_id: "k2" }),
  ];
  const c = una({ casas: [casa(), casa({ id: "k2" })], clientes, visitas, anuncios: [anuncio()] });

  it("cada cliente cuenta en una sola casa: la anotada o, si no hay, la que visitó o la del anuncio", () => {
    expect(c.interesados.map((x) => x.id)).toEqual(["c1", "c2", "c4"]);
    expect(c.interesados[0]).toMatchObject({ nombre: "Cliente c1", etapa: "negociando", oferta: { monto: 440_000 } });
  });

  it("los que la vieron y quieren otra van aparte; una visita cancelada no cuenta", () => {
    expect(c.tambien.map((x) => x.id)).toEqual(["c3"]);
  });

  it("los perdidos llevan su motivo", () => {
    expect(c.perdidos).toEqual([expect.objectContaining({ id: "c5", motivo: "No le alcanzó el dinero" })]);
  });

  it("cuenta los contactos que trajo el anuncio, en total y en 30 días", () => {
    const viejo = cliente("c7", { anuncio_id: "a1", etapa: "perdido", created_at: hace(45) });
    const con = una({ casas: [casa(), casa({ id: "k2" })], clientes: [...clientes, viejo], visitas, anuncios: [anuncio()] });
    expect(con.contactos).toMatchObject({ total: 2, dias30: 1, texto: "2 escribieron por WhatsApp desde el anuncio, 1 en los últimos 30 días" });
  });

  it("de un anuncio recién puesto dice que es pronto; de uno viejo sin nadie, cuánto lleva", () => {
    expect(una({ anuncios: [anuncio({ publicado_en: dia(4) })] }).contactos.texto).toBe("Nadie ha escrito todavía: lleva 4 días publicado");
    expect(una({ anuncios: [anuncio()] }).contactos.texto).toBe("Nadie ha escrito por WhatsApp desde el anuncio en 20 días");
    expect(una().contactos.texto).toBeNull();
  });
});

describe("ofertas", () => {
  it("ordena de mayor a menor en cada moneda y solo compara con el precio en la misma moneda", () => {
    const c = una({
      clientes: [
        cliente("c1", { propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 440_000 }),
        cliente("c2", { propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 460_000 }),
        cliente("c3", { propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 230_000_000, oferta_moneda: "CRC" }),
        cliente("c4", { propiedad_interes_id: "k1", etapa: "perdido", oferta_monto: 490_000 }),
      ],
    });
    expect(c.ofertas.map((o) => o.clienteId)).toEqual(["c2", "c1", "c3"]);
    expect(c.ofertas[0]).toMatchObject({ pctDelPrecio: 92, texto: "$460.000, 8 % menos que el precio" });
    expect(c.ofertas[2]).toMatchObject({ pctDelPrecio: null, texto: "₡230.000.000" });
    expect(c.mejoresOfertas.map((o) => o.clienteId)).toEqual(["c2", "c3"]);
  });

  it("toma la fecha de la Historia y dice si falta contestarla", () => {
    const con = (x: Parameters<typeof cliente>[1], actividades: FilaActividad[]) =>
      una({ clientes: [cliente("c1", { propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 440_000, ...x })], actividades }).ofertas[0]!;
    const oferta: FilaActividad = { contacto_id: "c1", tipo: "oferta", texto: "Oferta de $440.000,00 por Casa en Escazú", created_at: hace(2) };
    // Nada después de la oferta: falta contestarle.
    expect(con({ etapa_at: hace(2), ultima_actividad_at: hace(2) }, [oferta])).toMatchObject({ desde: hace(2), pendiente: true });
    // Ya hablaron después: está en camino.
    expect(con({ etapa_at: hace(2), ultima_actividad_at: hace(1) }, [oferta]).pendiente).toBe(false);
    // Quedó quieta.
    expect(con({ etapa_at: hace(9), ultima_actividad_at: hace(5) }, [{ ...oferta, created_at: hace(9) }]).pendiente).toBe(true);
    // Con un recordatorio para después, ya hay plan.
    expect(con({ etapa_at: hace(9), ultima_actividad_at: hace(9), seguimiento_fecha: "2026-12-26" }, [{ ...oferta, created_at: hace(9) }]).pendiente).toBe(false);
  });
});

describe("visitas", () => {
  it("separa hechas, por venir, sin anotar, no llegó y canceladas", () => {
    const c = una({
      clientes: ["c1", "c2", "c3"].map((id) => cliente(id, { propiedad_interes_id: "k1" })),
      visitas: [
        visita("v1", "c1", 40, "realizada"),
        visita("v2", "c1", 10, "realizada"),
        visita("v3", "c2", 1, "confirmada"),
        visita("v4", "c2", -5, "agendada"),
        visita("v5", "c1", -1, "confirmada"),
        visita("v6", "c3", 3, "no_asistio"),
        visita("v7", "c3", 8, "cancelada"),
      ],
    });
    expect(c.visitas).toMatchObject({
      hechas: 2,
      hechas30: 1,
      vienen: 2,
      sinAnotar: 1,
      noLlego: 1,
      canceladas: 1,
      proxima: { id: "v5", clienteId: "c1", cliente: "Cliente c1", confirmada: true },
      ultima: { id: "v2" },
      porAnotar: { id: "v3" },
      texto: "2 hechas · 2 por venir · 1 sin anotar",
    });
  });

  it("la que está pasando ahora no se pierde: cuenta como la que viene", () => {
    const ahora = { ...visita("v1", "c1", 0, "confirmada"), inicio: hace(0, 0.5), fin: hace(0, -0.5) };
    expect(una({ clientes: [cliente("c1")], visitas: [ahora] }).visitas).toMatchObject({ vienen: 1, sinAnotar: 0, proxima: { id: "v1" } });
  });

  it("sin visitas lo dice", () => {
    expect(una().visitas.texto).toBe("Sin visitas");
  });
});

describe("el anuncio", () => {
  const con = (x: Partial<FilaAnuncio>, k: Partial<FilaCasaCompleta> = {}) => una({ casas: [casa(k)], anuncios: [anuncio(x)] }).anuncio;

  it("dice en qué está y cuándo vence", () => {
    expect(con({})).toMatchObject({ situacion: "publicado", faltan: 10, texto: "Vence el 2 de enero", vence_en: "2027-01-02", id: "a1" });
    expect(con({ vence_en: dia(-2) })).toMatchObject({ situacion: "por_vencer", faltan: 2, texto: "Vence en 2 días" });
    expect(con({ vence_en: dia(3) })).toMatchObject({ situacion: "vencido", texto: "Venció el 20 de diciembre" });
    expect(con({ estado: "vencido", vence_en: dia(3) }).situacion).toBe("vencido");
    expect(con({ vence_en: null })).toMatchObject({ situacion: "publicado", faltan: null, texto: "En Encuentra24" });
  });

  it("uno pausado con la fecha pasada no está vencido, y uno sin publicar no tiene días", () => {
    expect(con({ estado: "pausado", vence_en: dia(3) })).toMatchObject({ situacion: "pausado", faltan: null, texto: "Anuncio pausado" });
    expect(con({ estado: "borrador", url: null, publicado_en: null, vence_en: null })).toMatchObject({ situacion: "preparado", dias: null, texto: "Escrito, sin publicar" });
  });

  it("con varios manda el que está puesto; los eliminados no cuentan", () => {
    const c = una({ anuncios: [anuncio({ id: "a0", estado: "pausado" }), anuncio({ id: "a2", estado: "borrador", publicado_en: null }), anuncio(), anuncio({ id: "a3", estado: "eliminado" })] });
    expect(c.anuncio.id).toBe("a1");
    expect(una({ anuncios: [anuncio({ estado: "eliminado" })] }).anuncio.situacion).toBe("ninguno");
  });

  it("con solo el enlace en la ficha cuenta como publicada", () => {
    expect(una({ casas: [casa({ url_e24: "https://www.encuentra24.com/x" })] }).anuncio).toMatchObject({ situacion: "solo_enlace", id: null, url: "https://www.encuentra24.com/x" });
    expect(una().anuncio).toMatchObject({ situacion: "ninguno", texto: "Sin anuncio" });
  });
});

describe("qué le falta", () => {
  it("usa las mismas reglas que «Revisar mis casas» y deja las sugerencias aparte", () => {
    const c = una({ casas: [casa({ fotos: 4, mejoradas: 0, precio: null, descripcion: "Linda" })], conSitio: true });
    expect(c.falta).toEqual(["Solo 4 fotos (mejor 6 o más)", "Sin precio", "Descripción muy corta"]);
    expect(c.sugerencias).toEqual(["Fotos sin mejorar con IA", "No está en el sitio web"]);
    expect(una().falta).toEqual([]);
  });
});

describe("a quién más le sirve", () => {
  const busca = { operacion: "venta" as const, zonas: ["Escazú"], presupuesto_max: 600_000, moneda: "USD" as const };
  const clientes = [
    cliente("c1", { busca, propiedad_interes_id: "k1" }),
    cliente("c2", { busca }),
    cliente("c3", { busca }),
    cliente("c4", { busca }),
    cliente("c5", { busca, etapa: "perdido" }),
    cliente("c6", { busca: { operacion: "alquiler" } }),
  ];

  it("no cuenta a quien ya la quiere, ni a los perdidos, ni a quien ya dijo que no", () => {
    const c = una({ clientes, propuestas: { hechas: new Set(["c2:k1"]), descartadas: new Set(["c4:k1"]) } });
    expect(c.sirve).toEqual({ total: 2, sinProponer: 1 });
  });

  it("lo que dice la Historia también cuenta como propuesta o como un no", () => {
    const actividades: FilaActividad[] = [
      { contacto_id: "c2", tipo: "mensaje", texto: "Le propuse Casa en Escazú (P-001)", created_at: hace(60) },
      { contacto_id: "c3", tipo: "mensaje", texto: "No le interesó Casa en Escazú (P-001)", created_at: hace(60) },
    ];
    expect(una({ clientes, actividades, propuestas: { hechas: new Set(), descartadas: new Set() } }).sirve).toEqual({ total: 2, sinProponer: 1 });
  });

  it("si no se pudo leer qué se propuso, no afirma que nadie la conoce", () => {
    expect(una({ clientes, propuestas: null }).sirve).toEqual({ total: 3, sinProponer: null });
  });

  it("una vendida no se le ofrece a nadie", () => {
    expect(una({ casas: [casa({ estado: "vendida" })], clientes }).sirve).toEqual({ total: 0, sinProponer: 0 });
  });
});

describe("movimiento y ritmo", () => {
  it("cuenta lo que hace un cliente, no lo que hace ella", () => {
    const actividades: FilaActividad[] = [
      { contacto_id: "c1", tipo: "oferta", texto: "Oferta de $440.000,00 por Casa en Escazú", created_at: hace(4) },
      { contacto_id: "c1", tipo: "mensaje", texto: "Le propuse Casa en Escazú (P-001)", created_at: hace(1) },
    ];
    const clientes = [cliente("c1", { propiedad_interes_id: "k1" })];
    expect(una({ clientes, actividades }).movimiento).toMatchObject({ dias: 4, que: "oferta", texto: "Última oferta hace 4 días" });
    expect(una({ clientes, visitas: [visita("v1", "c1", 11, "realizada"), visita("v2", "c1", 2, "cancelada"), visita("v3", "c1", 3, "no_asistio")] }).movimiento).toMatchObject({
      dias: 11,
      que: "visita",
      texto: "Última visita hace 11 días",
    });
    expect(una({ clientes: [cliente("c1", { anuncio_id: "a1", created_at: hace(6) })], anuncios: [anuncio()] }).movimiento).toMatchObject({ dias: 6, que: "interesado", texto: "Último interesado hace 6 días" });
  });

  it("si nunca pasó nada, cuenta desde que entró", () => {
    expect(una().movimiento).toEqual({ dias: 100, ultimo: null, que: null, texto: "Nadie ha preguntado en 100 días" });
  });

  it("fría: más de 30 días, sin visitas en 30, sin nada por venir y sin oferta", () => {
    expect(una().ritmo).toBe("fria");
    expect(una({ casas: [casa({ created_at: hace(20) })] }).ritmo).toBeNull();
    const clientes = [cliente("c1", { propiedad_interes_id: "k1" })];
    expect(una({ clientes, visitas: [visita("v1", "c1", 40, "realizada")] })).toMatchObject({ ritmo: "fria", situacion: { texto: "Quieta: 40 días sin visitas" } });
    expect(una({ clientes, visitas: [visita("v1", "c1", 12, "realizada")] }).ritmo).toBeNull();
    // Una visita de ayer sin anotar casi seguro se hizo: no es momento de decir que está fría.
    expect(una({ clientes, visitas: [visita("v1", "c1", 1, "agendada")] }).ritmo).toBeNull();
    expect(una({ casas: [casa({ estado: "reservada" })] }).ritmo).toBeNull();
  });

  it("se mueve: visita por venir, oferta o alguien nuevo en 14 días", () => {
    const de = (x: Parameters<typeof cliente>[1], visitas: FilaVisita[] = []) => una({ clientes: [cliente("c1", { propiedad_interes_id: "k1", ...x })], visitas }).ritmo;
    expect(de({}, [visita("v1", "c1", -3, "agendada")])).toBe("se_mueve");
    expect(de({ oferta_monto: 400_000, etapa: "negociando" })).toBe("se_mueve");
    expect(de({ created_at: hace(6) })).toBe("se_mueve");
    expect(de({ created_at: hace(40) })).toBe("fria");
  });
});

describe("el dueño", () => {
  it("sale solo si se sabe: el que se captó en Dueños directos", () => {
    const dueno: FilaDueno = { id: "d1", propiedad_id: "k1", nombre_anunciante: "Rosa Mora", telefono: null, notas: null, url: "https://www.encuentra24.com/y", estado_contacto: "publicada" };
    expect(una({ duenos: [dueno] }).dueno).toEqual({ id: "d1", nombre: "Rosa Mora", telefono: null, notas: null, url: "https://www.encuentra24.com/y" });
    expect(una().dueno).toBeNull();
  });
});

describe("reserva y venta", () => {
  it("la reserva sale de la Historia; si no se anotó, del que va más adelante", () => {
    const reservada = [casa({ estado: "reservada" })];
    const clientes = [cliente("c1", { propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 450_000 }), cliente("c2", { propiedad_interes_id: "k1" })];
    const nota: FilaActividad = { contacto_id: "c2", tipo: "nota", texto: "Reservó Casa en Escazú (P-001) hasta el 15 de enero de 2027", created_at: hace(3) };
    expect(una({ casas: reservada, clientes, actividades: [nota] }).reserva).toMatchObject({ clienteId: "c2", anotada: true, desde: hace(3), hasta: "2027-01-15", vencida: false });
    expect(una({ casas: reservada, clientes }).reserva).toMatchObject({ clienteId: "c1", anotada: false, hasta: null });
    expect(una({ casas: reservada }).reserva).toMatchObject({ clienteId: null });
    // Una reserva vieja no cuenta si la casa volvió a estar en oferta.
    expect(una({ clientes, actividades: [nota] }).reserva).toBeNull();
  });

  it("si pasó a otra persona, vale la de ahora aunque lo de la anterior se anotara después", () => {
    const reservada = [casa({ estado: "reservada" })];
    const clientes = [cliente("c1", { propiedad_interes_id: "k1" }), cliente("c2", { propiedad_interes_id: "k1" })];
    const nota = (contacto_id: string, texto: string, dias: number): FilaActividad => ({ contacto_id, tipo: "nota", texto: `${texto} Casa en Escazú (P-001)`, created_at: hace(dias) });
    const [marco, ana, solto] = [nota("c1", "Reservó", 5), nota("c2", "Reservó", 2), nota("c1", "Se quitó la reserva de", 1)];
    expect(una({ casas: reservada, clientes, actividades: [marco, ana, solto] }).reserva).toMatchObject({ clienteId: "c2", anotada: true });
    // Quien la soltó y la volvió a reservar.
    expect(una({ casas: reservada, clientes, actividades: [marco, { ...solto!, created_at: hace(3) }, nota("c1", "Reservó", 0)] }).reserva).toMatchObject({ clienteId: "c1", desde: hace(0) });
    expect(una({ casas: reservada, clientes, actividades: [marco, solto] }).reserva).toMatchObject({ clienteId: null, anotada: false });
  });

  it("sin precio de cierre en la misma moneda no calcula rebaja", () => {
    const c = una({ casas: [casa({ estado: "vendida" })], clientes: [cliente("c1", { etapa: "cerrado", cierre_propiedad_id: "k1", cierre_precio: 250_000_000, cierre_moneda: "CRC", cierre_at: hace(2) })] });
    expect(c.cierre).toMatchObject({ moneda: "CRC", rebaja: null });
    expect(una({ casas: [casa({ estado: "vendida" })] }).cierre).toBeNull();
  });
});

describe("los totales", () => {
  const casas = [
    casa({ id: "k1" }),
    casa({ id: "k2", moneda: "CRC", precio: 185_000_000 }),
    casa({ id: "k3", operacion: "alquiler", precio: 2800 }),
    casa({ id: "k4", estado: "reservada", precio: 700_000 }),
    casa({ id: "k5", precio: null }),
    casa({ id: "k6", estado: "inactiva" }),
    casa({ id: "k7", estado: "vendida" }),
    casa({ id: "k8", estado: "vendida" }),
    casa({ id: "k9", estado: "alquilada", operacion: "alquiler", precio: 900 }),
  ];
  const clientes = [
    cliente("c1", { etapa: "cerrado", cierre_propiedad_id: "k7", cierre_precio: 480_000, cierre_at: hace(60) }),
    cliente("c2", { etapa: "cerrado", cierre_propiedad_id: "k9", cierre_precio: 900, cierre_at: "2025-12-30T12:00:00Z" }),
  ];
  const t = totalesCasas(armar({ casas, clientes }), { ahora: AHORA, zona: ZONA });

  it("cuenta por estado y suma sin mezclar monedas ni rentas con ventas", () => {
    expect(t).toMatchObject({
      total: 9,
      enOferta: 5,
      activas: 4,
      reservadas: 1,
      pausadas: 1,
      cerradas: 3,
      enVenta: { USD: 1_200_000, CRC: 185_000_000 },
      enAlquiler: { USD: 2800, CRC: 0 },
      sinPrecio: 1,
      // 5 % de cada venta y un mes de renta.
      comisionPosible: { USD: 62_800, CRC: 9_250_000 },
    });
  });

  it("vendidas este año: por la fecha del cierre; las que no lo tienen anotado van aparte", () => {
    expect(t).toMatchObject({ vendidasAnio: 1, alquiladasAnio: 0, sinAnotar: 1 });
  });

  it("la que cerró otro corredor no es una venta sin anotar", () => {
    const marcas = new Map([["k8", { marca: "cerro.otro_corredor" as const, desde: hace(3) }]]);
    const con = totalesCasas(armar({ casas, clientes, marcas }), { ahora: AHORA, zona: ZONA });
    expect(con).toMatchObject({ cerradas: 3, vendidasAnio: 1, sinAnotar: 0, grupos: { cierre: 0 } });
  });

  it("cada grupo cuenta lo mismo que su lista", () => {
    const lista = armar({ casas, clientes });
    for (const g of GRUPOS_CASAS) expect(t.grupos[g.id]).toBe(lista.filter(g.es).length);
    expect(t.grupos.fria).toBe(4);
    expect(t.grupos.cierre).toBe(1);
  });
});

describe("el orden de la lista", () => {
  it("primero con oferta, luego la visita más cercana, luego las frías y después las demás; al final pausadas y vendidas", () => {
    const casas = [
      casa({ id: "vendida", estado: "vendida" }),
      casa({ id: "pausada", estado: "inactiva" }),
      casa({ id: "fria" }),
      casa({ id: "nueva", created_at: hace(3) }),
      casa({ id: "visita2" }),
      casa({ id: "visita1" }),
      casa({ id: "oferta" }),
    ];
    const clientes = [cliente("c1", { propiedad_interes_id: "oferta", etapa: "negociando", oferta_monto: 1_000_000 }), cliente("c2"), cliente("c3")];
    const visitas = [visita("v1", "c2", -5, "agendada", "visita2"), visita("v2", "c3", -1, "agendada", "visita1")];
    expect(ordenarPorImportancia(armar({ casas, clientes, visitas })).map((c) => c.id)).toEqual(["oferta", "visita1", "visita2", "fria", "nueva", "pausada", "vendida"]);
  });
});
