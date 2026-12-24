import { describe, expect, it } from "vitest";
import type { FilaUltimo } from "../lib/crm/cartera";
import type { FilaActividad } from "../lib/crm/casas";
import { anuncio, casa, cliente, dia, hace, una, visita, type Entrada } from "./casas-base";

const espera = (contacto_id: string, que: FilaUltimo["espera"] = "respuesta"): FilaUltimo => ({
  contacto_id,
  conversacion_id: `chat-${contacto_id}`,
  ultimo: { created_at: hace(0, 2), direccion: "entrante" },
  espera: que,
  escribio: hace(0, 2),
});
const oferta = (contacto_id: string, dias: number): FilaActividad => ({ contacto_id, tipo: "oferta", texto: "Oferta de $440.000,00 por Casa en Escazú", created_at: hace(dias) });
const busca = { operacion: "venta" as const, zonas: ["Escazú"], presupuesto_max: 600_000, moneda: "USD" as const };
const sigue = (e: Entrada = {}) => una(e).sigue;
const comoVa = (e: Entrada = {}) => una(e).comoVa;
const situacion = (e: Entrada = {}) => una(e).situacion;

describe("qué sigue con una casa en oferta", () => {
  // Todo pendiente a la vez: al ir resolviendo lo primero, sale lo que le sigue, en el orden acordado.
  const conOferta = cliente("c1", { nombre: "Robert Miller", propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 440_000, etapa_at: hace(2), ultima_actividad_at: hace(2) });
  const quieto = cliente("c2", { nombre: "Laura Méndez", propiedad_interes_id: "k1", etapa_at: hace(6), ultima_actividad_at: hace(5) });
  const leSirve = cliente("c3", { busca });
  const vieja = casa({ created_at: hace(100), fotos: 4 });
  const sinAnotar = visita("v1", "c2", 1, "confirmada");
  const vencido = anuncio({ estado: "vencido", publicado_en: dia(75), vence_en: dia(45) });
  const puesto = anuncio({ publicado_en: dia(75) });
  const propuestas = { hechas: new Set<string>(), descartadas: new Set<string>() };

  it("1. la oferta sin contestar", () => {
    const s = sigue({ casas: [vieja], clientes: [conOferta, quieto, leSirve], visitas: [sinAnotar], anuncios: [vencido], actividades: [oferta("c1", 2)], propuestas });
    expect(s).toEqual({
      tipo: "oferta",
      texto: "Robert Miller ofreció $440.000 hace 2 días: falta contestarle",
      boton: "Abrir su ficha",
      href: "/panel/clientes/c1",
      urgente: true,
      clienteId: "c1",
    });
  });
  it("2. la visita que pasó y nadie anotó", () => {
    expect(sigue({ casas: [vieja], clientes: [quieto, leSirve], visitas: [sinAnotar], anuncios: [vencido], propuestas })).toMatchObject({
      tipo: "resultado",
      texto: "Anota cómo te fue con Laura Méndez: la visita fue ayer",
      boton: "Anotar",
      href: "/panel/agenda/visita/v1",
      visitaId: "v1",
    });
  });
  it("3. el anuncio vencido o por vencer", () => {
    expect(sigue({ casas: [vieja], clientes: [quieto, leSirve], anuncios: [vencido], propuestas })).toMatchObject({
      tipo: "anuncio",
      texto: "El anuncio venció el 8 de noviembre",
      boton: "Renovar",
      href: "/panel/anuncios/a1",
      urgente: true,
      anuncioId: "a1",
    });
    expect(sigue({ anuncios: [anuncio({ vence_en: dia(-2) })] })).toMatchObject({ texto: "El anuncio vence en 2 días", urgente: false });
  });
  it("4. el interesado del que no se sabe nada hace 3 días", () => {
    expect(sigue({ casas: [vieja], clientes: [quieto, leSirve], anuncios: [puesto], propuestas })).toMatchObject({
      tipo: "interesado",
      texto: "Hace 5 días que no pasa nada con Laura Méndez",
      href: "/panel/clientes/c2",
      clienteId: "c2",
    });
  });
  it("5. los clientes a quienes les sirve y no se les ha ofrecido", () => {
    expect(sigue({ casas: [vieja], clientes: [leSirve], anuncios: [puesto], propuestas })).toMatchObject({
      tipo: "proponer",
      texto: "Le puede servir a 1 cliente y no se la has ofrecido",
      boton: "Ofrecérsela",
      hacer: "proponer",
      href: "/panel/propiedades/k1?hacer=proponer",
    });
  });
  it("6. lo que le falta a la ficha, primero las fotos", () => {
    expect(sigue({ casas: [{ ...vieja, precio: null }], anuncios: [puesto] })).toMatchObject({
      tipo: "falta",
      texto: "Complétala: solo 4 fotos (mejor 6 o más), sin precio",
      boton: "Subir fotos",
      hacer: "fotos",
      href: "/panel/propiedades/k1?ver=fotos#fotos",
    });
    expect(sigue({ casas: [casa({ precio: null })], anuncios: [puesto] })).toMatchObject({ texto: "Complétala: sin precio", boton: "Completar los datos", hacer: "datos", href: "/panel/propiedades/k1?ver=datos" });
  });
  it("6b. publicarla, si no tiene anuncio puesto", () => {
    expect(sigue()).toMatchObject({ tipo: "anuncio", texto: "No tiene anuncio en Encuentra24", boton: "Preparar el anuncio", hacer: "anunciar", href: "/panel/propiedades/k1?hacer=anunciar" });
    expect(sigue({ anuncios: [anuncio({ estado: "borrador", url: null, publicado_en: null, vence_en: null })] })).toMatchObject({ texto: "El anuncio está escrito y falta publicarlo", boton: "Publicarlo", href: "/panel/anuncios/a1/publicar" });
    expect(sigue({ anuncios: [anuncio({ estado: "pausado" })] })).toMatchObject({ texto: "El anuncio está pausado", href: "/panel/anuncios/a1" });
  });
  it("7. más de 60 días sin ofertas: hablar del precio con el dueño, sin proponer una cifra", () => {
    const s = sigue({ anuncios: [puesto] });
    expect(s).toMatchObject({ tipo: "precio", texto: "75 días publicada y ninguna oferta: vale la pena revisar el precio con el dueño", boton: "Informe para el dueño", hacer: "informe" });
    expect(s!.texto).not.toMatch(/[$₡%]/);
    // Con solo el enlace en la ficha no se sabe desde cuándo está publicada: se dice lo que sí se sabe.
    expect(sigue({ casas: [casa({ url_e24: "https://www.encuentra24.com/x" })] })!.texto).toBe("100 días en el panel y ninguna oferta: vale la pena revisar el precio con el dueño");
    // Hubo una oferta hace poco (de alguien que ya no sigue): todavía no toca.
    const seFue = cliente("c9", { propiedad_interes_id: "k1", etapa: "perdido" });
    expect(sigue({ clientes: [seFue], actividades: [oferta("c9", 20)], anuncios: [puesto] })).toBeNull();
    expect(sigue({ clientes: [seFue], actividades: [oferta("c9", 70)], anuncios: [puesto] })!.texto).toBe("70 días desde la última oferta: vale la pena revisar el precio con el dueño");
  });
  it("si no hay nada pendiente, la visita que viene; y si tampoco, nada", () => {
    const nueva = casa({ created_at: hace(10) });
    const viene = { ...visita("v1", "c1", -1, "agendada"), inicio: "2026-12-24T16:00:00Z", fin: "2026-12-24T17:00:00Z" };
    const base = { casas: [nueva], anuncios: [anuncio({ publicado_en: dia(8) })], clientes: [cliente("c1", { propiedad_interes_id: "k1" })] };
    expect(sigue({ ...base, visitas: [viene] })).toMatchObject({ tipo: "visita", texto: "Confirma la visita con Cliente c1: mañana, 10:00 a. m.", boton: "Ver la visita", href: "/panel/agenda/visita/v1" });
    expect(sigue({ ...base, visitas: [{ ...viene, estado: "confirmada" }] })).toMatchObject({ texto: "Visita con Cliente c1: mañana, 10:00 a. m." });
    expect(sigue(base)).toBeNull();
  });
});

describe("cada caso dice lo que es", () => {
  const con = (x: Parameters<typeof cliente>[1], e: Entrada = {}) => sigue({ anuncios: [anuncio()], clientes: [cliente("c1", { propiedad_interes_id: "k1", ...x })], ...e });

  it("una oferta con el cliente esperando respuesta lleva a su chat; una quieta dice cuánto lleva", () => {
    const conOferta = { etapa: "negociando" as const, oferta_monto: 440_000 };
    expect(con({ ...conOferta }, { chats: [espera("c1")] })).toMatchObject({ texto: "Cliente c1 espera tu respuesta y ya ofreció $440.000", boton: "Contestar", href: "/panel/conversaciones/chat-c1" });
    expect(con({ ...conOferta, etapa_at: hace(9), ultima_actividad_at: hace(6) }, { actividades: [oferta("c1", 9)] })).toMatchObject({ texto: "La oferta de Cliente c1 ($440.000) lleva 6 días sin moverse" });
    expect(con({ ...conOferta, etapa_at: hace(9), ultima_actividad_at: hace(1), seguimiento_fecha: "2026-12-22" }, { actividades: [oferta("c1", 9)] })).toMatchObject({ texto: "Toca hablar con Cliente c1 de su oferta de $440.000" });
  });

  it("entre los interesados, primero quien espera respuesta y luego a quien tocaba llamar", () => {
    const clientes = [
      cliente("c1", { propiedad_interes_id: "k1", etapa: "visita", etapa_at: hace(9), ultima_actividad_at: hace(8) }),
      cliente("c2", { propiedad_interes_id: "k1", seguimiento_fecha: "2026-12-23" }),
      cliente("c3", { propiedad_interes_id: "k1" }),
    ];
    const e = { anuncios: [anuncio()], clientes };
    expect(sigue({ ...e, chats: [espera("c3", "hablar")] })).toMatchObject({ texto: "Cliente c3 espera tu respuesta", href: "/panel/conversaciones/chat-c3" });
    expect(sigue(e)).toMatchObject({ texto: "Hoy toca llamar a Cliente c2", href: "/panel/clientes/c2" });
    expect(sigue({ ...e, clientes: [cliente("c2", { propiedad_interes_id: "k1", seguimiento_fecha: "2026-12-20" })] })).toMatchObject({ texto: "Tocaba llamar a Cliente c2 hace 3 días", urgente: true });
    expect(sigue({ ...e, clientes: [clientes[0]!, cliente("c4", { propiedad_interes_id: "k1", etapa_at: hace(4), ultima_actividad_at: hace(4) })] })).toMatchObject({ texto: "Hace 8 días que no pasa nada con Cliente c1; hay 1 más así" });
  });

  it("quien ya tiene una visita o un recordatorio por delante no se está olvidando", () => {
    const viejo = { etapa_at: hace(9), ultima_actividad_at: hace(9) };
    expect(con({ ...viejo, seguimiento_fecha: "2026-12-30" })).toBeNull();
    expect(con(viejo, { visitas: [visita("v1", "c1", -4, "confirmada")] })).toMatchObject({ tipo: "visita" });
  });

  it("un precio que no cuadra con sus otras casas se manda a revisar", () => {
    const otras = ["k2", "k3", "k4"].map((id) => casa({ id, codigo: id, precio: 450_000 }));
    expect(sigue({ casas: [casa({ precio: 150_000 }), ...otras], anuncios: [anuncio()] })).toMatchObject({ tipo: "falta", texto: "Revisa el precio o los metros: queda 67 % abajo de tus otras casas", hacer: "datos" });
  });

  it("varias visitas sin anotar: dice cuántas y empieza por la más reciente", () => {
    const visitas = [visita("v1", "c1", 3, "agendada"), visita("v2", "c1", 1, "confirmada")];
    expect(con({}, { visitas })).toMatchObject({ texto: "Faltan 2 visitas por anotar: la última, con Cliente c1, fue ayer", visitaId: "v2" });
  });
});

describe("qué sigue con una reservada", () => {
  const reservada = [casa({ estado: "reservada" })];
  const quien = cliente("c1", { nombre: "Marco Vega", propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 480_000 });
  const nota = (texto: string): FilaActividad => ({ contacto_id: "c1", tipo: "nota", texto, created_at: hace(3) });

  it("si no se sabe quién la reservó, eso primero", () => {
    expect(sigue({ casas: reservada })).toMatchObject({ tipo: "reserva", texto: "Está reservada y no dice por quién", boton: "Anotar quién", hacer: "reservar", href: "/panel/propiedades/k1?hacer=reservar" });
  });
  it("si se pasó la fecha, pregunta qué pasó", () => {
    const e = { casas: reservada, clientes: [quien], actividades: [nota("Reservó Casa en Escazú (P-001) hasta el 20 de diciembre de 2026")] };
    expect(sigue(e)).toMatchObject({ tipo: "reserva", texto: "La reserva de Marco Vega venció el 20 de diciembre: ¿firmaron o se cayó?", hacer: "vender", urgente: true, clienteId: "c1" });
    expect(situacion(e)).toEqual({ texto: "La reserva venció el 20 de diciembre", tono: "rojo" });
  });
  it("a quien la reservó no se le olvida; si todo va bien, queda anotar la venta", () => {
    const olvidado = { casas: reservada, clientes: [{ ...quien, etapa_at: hace(9), ultima_actividad_at: hace(4) }] };
    expect(sigue(olvidado)).toMatchObject({ tipo: "interesado", texto: "Hace 4 días que no pasa nada con Marco Vega, que la está negociando" });
    expect(sigue({ ...olvidado, actividades: [nota("Reservó Casa en Escazú (P-001)")] })!.texto).toBe("Hace 4 días que no pasa nada con Marco Vega, que la reservó");
    expect(sigue({ casas: reservada, clientes: [quien] })).toMatchObject({ tipo: "vender", texto: "Cuando firmen, anota la venta: se cierra todo de una vez", boton: "Ya se vendió", hacer: "vender", urgente: false });
    expect(sigue({ casas: [casa({ estado: "reservada", operacion: "alquiler" })], clientes: [quien] })).toMatchObject({ texto: "Cuando firmen, anota el alquiler: se cierra todo de una vez", boton: "Ya se alquiló" });
  });
  it("dice por quién y hasta cuándo", () => {
    const e = { casas: reservada, clientes: [quien], actividades: [nota("Reservó Casa en Escazú (P-001) hasta el 15 de enero de 2027")] };
    expect(situacion(e)).toEqual({ texto: "Reservada por Marco Vega hasta el 15 de enero", tono: "azul" });
    expect(comoVa(e)).toEqual({ texto: "Reservada por Marco Vega hasta el 15 de enero", tono: "azul" });
    // Sin anotarlo, se dice que es quien va más adelante, no que la reservó.
    expect(situacion({ casas: reservada, clientes: [quien] })).toEqual({ texto: "Reservada; negocia Marco Vega", tono: "azul" });
    expect(situacion({ casas: reservada })).toEqual({ texto: "Reservada, sin anotar por quién", tono: "ambar" });
  });
});

describe("qué sigue con una pausada, vendida o alquilada", () => {
  const de = (estado: string, x: Parameters<typeof casa>[0] = {}) => [casa({ estado, ...x })];
  const viene = [visita("v1", "c1", -3, "confirmada")];
  const comprador = cliente("c5", { nombre: "Ana Solís", etapa: "cerrado", cierre_propiedad_id: "k1", cierre_precio: 480_000, cierre_comision: 24_000, cierre_at: hace(11) });

  it("pausada: lo que quedó andando, lo que le falta y volver a ofrecerla", () => {
    expect(sigue({ casas: de("inactiva"), clientes: [cliente("c1")], visitas: viene, anuncios: [anuncio()] })).toMatchObject({ tipo: "visita", texto: "Está pausada y tiene 1 visita por venir", href: "/panel/agenda/visita/v1", urgente: true });
    expect(sigue({ casas: de("inactiva"), anuncios: [anuncio()] })).toMatchObject({ tipo: "anuncio", texto: "Está pausada y el anuncio sigue puesto en Encuentra24", href: "/panel/anuncios/a1" });
    expect(sigue({ casas: de("inactiva", { precio: null }) })).toMatchObject({ tipo: "falta", texto: "Antes de ofrecerla, complétala: sin precio" });
    expect(sigue({ casas: de("inactiva") })).toMatchObject({ tipo: "reactivar", boton: "Volver a ofrecerla", hacer: "reactivar", urgente: false });
    expect(comoVa({ casas: de("inactiva") })).toEqual({ texto: "Pausada: no se le ofrece a nadie", tono: "gris" });
    expect(situacion({ casas: de("inactiva") })).toBeNull();
    expect(situacion({ casas: de("inactiva"), clientes: [cliente("c1")], visitas: viene })).toEqual({ texto: "1 visita por venir", tono: "ambar" });
  });

  it("pausada con su motivo: dice por qué y desde cuándo", () => {
    const marcas = new Map([["k1", { marca: "pausa.dueno" as const, desde: hace(11) }]]);
    expect(una({ casas: de("inactiva"), marcas }).pausa).toEqual({ motivo: "El dueño la retiró", desde: "2026-12-12" });
    expect(comoVa({ casas: de("inactiva"), marcas })).toEqual({ texto: "Pausada desde el 12 de diciembre: el dueño la retiró", tono: "gris" });
    expect(situacion({ casas: de("inactiva"), marcas })).toEqual({ texto: "El dueño la retiró, el 12 de diciembre", tono: "gris" });
    const sinMotivo = new Map([["k1", { marca: "pausa.otro" as const, desde: hace(11) }]]);
    expect(comoVa({ casas: de("inactiva"), marcas: sinMotivo })!.texto).toBe("Pausada desde el 12 de diciembre");
    expect(situacion({ casas: de("inactiva"), marcas: sinMotivo })).toEqual({ texto: "Pausada desde el 12 de diciembre", tono: "gris" });
    // Se pausó sin decir por qué (antes de esto o desde el formulario): no se inventa una fecha.
    expect(una({ casas: de("inactiva") }).pausa).toEqual({ motivo: null, desde: null });
    // La marca de una pausa vieja no dice nada de una casa que ya volvió a estar en oferta.
    expect(una({ marcas }).pausa).toBeNull();
  });

  it("si la cerró otro corredor no hay venta que anotar, pero sí a quién ofrecerle otra", () => {
    const marcas = new Map([["k1", { marca: "cerro.otro_corredor" as const, desde: hace(3) }]]);
    const queria = cliente("c2", { nombre: "Laura Méndez", propiedad_interes_id: "k1" });
    expect(sigue({ casas: de("vendida"), marcas })).toBeNull();
    expect(sigue({ casas: de("vendida"), marcas, clientes: [queria] })).toMatchObject({ tipo: "interesado", texto: "Laura Méndez la quería: ofrécele otra" });
    expect(comoVa({ casas: de("vendida"), marcas })).toEqual({ texto: "La vendió otro corredor", tono: "gris" });
    expect(situacion({ casas: de("vendida"), marcas })).toEqual({ texto: "La vendió otro corredor, el 20 de diciembre", tono: "gris" });
    expect(situacion({ casas: de("alquilada", { operacion: "alquiler" }), marcas })!.texto).toBe("La alquiló otro corredor, el 20 de diciembre");
    // Si después se anotó la venta, vale lo anotado.
    expect(una({ casas: de("vendida"), marcas, clientes: [comprador] })).toMatchObject({ cerroOtro: null, cierre: { clienteId: "c5" } });
  });

  it("vendida sin anotar a quién: eso falta", () => {
    expect(sigue({ casas: de("vendida") })).toMatchObject({ tipo: "cierre", texto: "Falta anotar a quién y en cuánto se vendió", boton: "Anotar la venta", hacer: "vender", href: "/panel/propiedades/k1?hacer=vender" });
    expect(situacion({ casas: de("vendida") })).toEqual({ texto: "Falta anotar la venta", tono: "ambar" });
    expect(sigue({ casas: de("alquilada", { operacion: "alquiler" }) })).toMatchObject({ texto: "Falta anotar a quién y en cuánto se alquiló", boton: "Anotar el alquiler" });
  });

  it("vendida con cosas abiertas: visitas, el anuncio y a quien la quería", () => {
    const base = { casas: de("vendida"), clientes: [comprador, cliente("c1")] };
    expect(sigue({ ...base, visitas: viene })).toMatchObject({ tipo: "visita", texto: "Ya se vendió y tiene 1 visita por venir", urgente: true });
    expect(sigue({ ...base, anuncios: [anuncio()] })).toMatchObject({ tipo: "anuncio", texto: "Ya se vendió y el anuncio sigue puesto en Encuentra24" });
    const queria = cliente("c2", { nombre: "Laura Méndez", propiedad_interes_id: "k1" });
    expect(sigue({ casas: de("vendida"), clientes: [comprador, queria] })).toMatchObject({ tipo: "interesado", texto: "Laura Méndez la quería: ofrécele otra", href: "/panel/clientes/c2" });
    expect(sigue({ casas: de("vendida"), clientes: [comprador, { ...queria, seguimiento_fecha: "2026-12-26" }] })).toBeNull();
    expect(sigue({ casas: de("vendida"), clientes: [comprador, queria, cliente("c3", { propiedad_interes_id: "k1" })] })).toMatchObject({ texto: "2 clientes la querían: ofréceles otra", href: "/panel/propiedades/k1#interesados" });
  });

  it("vendida y cerrada: el resumen de cómo quedó", () => {
    const e = { casas: de("vendida"), clientes: [comprador], visitas: [visita("v1", "c5", 20, "realizada"), visita("v2", "c5", 15, "realizada")] };
    expect(sigue(e)).toBeNull();
    expect(comoVa(e)).toEqual({ texto: "Se vendió en $480.000 (4 % menos que el precio), en 89 días y con 2 visitas", tono: "verde" });
    expect(situacion(e)).toEqual({ texto: "Vendida el 12 de diciembre en $480.000", tono: "gris" });
    const alquilada = { casas: de("alquilada", { operacion: "alquiler", precio: 900 }), clientes: [{ ...comprador, cierre_precio: 900 }] };
    expect(comoVa(alquilada)!.texto).toBe("Se alquiló en $900 al mes (lo que pedía), en 89 días");
    expect(situacion(alquilada)!.texto).toBe("Alquilada el 12 de diciembre en $900 al mes");
  });
});

describe("cómo va, en una frase", () => {
  const visitas = (n: number, estado: string, desde = 5) => Array.from({ length: n }, (_, i) => visita(`${estado}${i}`, "c1", desde + i, estado));
  const c1 = [cliente("c1", { propiedad_interes_id: "k1" })];

  it("con oferta, eso manda", () => {
    const conOferta = [cliente("c1", { propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 440_000 })];
    expect(comoVa({ clientes: conOferta })).toEqual({ texto: "Ya tiene una oferta: $440.000, 12 % menos que el precio", tono: "verde" });
    const otra = cliente("c2", { propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 230_000_000, oferta_moneda: "CRC" });
    expect(comoVa({ clientes: [...conOferta, otra] })!.texto).toBe("Ya tiene 2 ofertas; las mejores, $440.000, 12 % menos que el precio, y ₡230.000.000");
    expect(comoVa({ clientes: [...conOferta, { ...otra, oferta_moneda: "USD", oferta_monto: 1000 }] })!.texto).toBe("Ya tiene 2 ofertas; la mejor, $440.000, 12 % menos que el precio");
  });

  it("sin precio o con pocas fotos, eso primero", () => {
    expect(comoVa({ casas: [casa({ fotos: 0 })] })).toEqual({ texto: "Sin fotos casi nadie pregunta: eso primero", tono: "ambar" });
    expect(comoVa({ casas: [casa({ fotos: 4 })] })!.texto).toBe("Con solo 4 fotos cuesta que pregunten: eso primero");
    expect(comoVa({ casas: [casa({ precio: null })] })!.texto).toBe("Sin precio cuesta que pregunten: eso primero");
    expect(comoVa({ casas: [casa({ precio: null, fotos: 1 })] })!.texto).toBe("Con 1 foto y sin precio cuesta que pregunten: eso primero");
  });

  it("muchas visitas y ninguna oferta: el precio, con el dueño y sin sugerir una cifra", () => {
    const e = { clientes: c1, visitas: visitas(11, "realizada") };
    expect(comoVa(e)).toEqual({ texto: "11 visitas y ninguna oferta: vale la pena revisar el precio con el dueño", tono: "ambar" });
    expect(comoVa({ ...e, visitas: visitas(4, "realizada") })!.texto).not.toMatch(/precio/);
    expect(comoVa({ ...e, actividades: [oferta("c1", 40)] })!.texto).toBe("11 visitas y ninguna oferta en pie: vale la pena revisar el precio con el dueño");
  });

  it("si se caen más de las que se hacen, a confirmarlas", () => {
    expect(comoVa({ clientes: c1, visitas: [...visitas(1, "realizada"), ...visitas(2, "no_asistio"), ...visitas(2, "cancelada")] })).toEqual({ texto: "Se te caen las visitas (4 de 5): confírmalas el día antes", tono: "ambar" });
  });

  it("nadie la ve, se mueve, es pronto o se enfrió", () => {
    expect(comoVa()).toEqual({ texto: "Nadie la está viendo: revisa la foto principal, el título y el precio", tono: "rojo" });
    const nuevos = [cliente("c1", { propiedad_interes_id: "k1", created_at: hace(3) }), cliente("c2", { propiedad_interes_id: "k1", created_at: hace(4) })];
    expect(comoVa({ clientes: nuevos, visitas: [visita("v1", "c1", -2, "agendada")] })).toEqual({ texto: "Se mueve: 1 visita por venir y 2 interesados nuevos", tono: "verde" });
    expect(comoVa({ casas: [casa({ created_at: hace(5) })] })).toEqual({ texto: "Lleva 5 días: todavía es pronto para saber", tono: "gris" });
    expect(comoVa({ casas: [casa({ created_at: hace(45) })] })).toEqual({ texto: "Se enfrió: 45 días sin visitas", tono: "ambar" });
  });

  it("lo demás: lo que falta para que avance", () => {
    expect(comoVa({ clientes: c1, visitas: visitas(1, "realizada", 20) })).toEqual({ texto: "1 interesado y ninguna visita por venir: proponle un día", tono: "azul" });
    expect(comoVa({ casas: [casa({ created_at: hace(25) })] })).toEqual({ texto: "Nadie ha preguntado en 25 días", tono: "gris" });
  });
});

describe("la línea de la lista", () => {
  const clientes = [cliente("c1", { propiedad_interes_id: "k1" })];
  const el = (inicio: string) => ({ ...visita("v1", "c1", 0, "confirmada"), inicio, fin: new Date(Date.parse(inicio) + 3_600_000).toISOString() });

  it("primero lo de hoy y mañana, luego la oferta, luego la visita de más adelante", () => {
    expect(situacion({ clientes, visitas: [el("2026-12-23T21:00:00Z")] })).toEqual({ texto: "Visita hoy, 3:00 p. m.", tono: "azul" });
    expect(situacion({ clientes, visitas: [el("2026-12-24T16:00:00Z")] })).toEqual({ texto: "Visita mañana, 10:00 a. m.", tono: "azul" });
    const conOferta = [cliente("c1", { propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 440_000 })];
    expect(situacion({ clientes: conOferta, visitas: [el("2026-12-28T16:00:00Z")] })).toEqual({ texto: "Oferta de $440.000", tono: "verde" });
    expect(situacion({ clientes: conOferta, chats: [espera("c1")] })).toEqual({ texto: "Oferta de $440.000 por contestar", tono: "rojo" });
    expect(situacion({ clientes, visitas: [el("2026-12-28T16:00:00Z")] })).toEqual({ texto: "Visita el lunes 28 de diciembre, 10:00 a. m.", tono: "azul" });
  });

  it("después lo que falta anotar, la quieta, lo que le falta, a quién le sirve y, si no, el último movimiento", () => {
    expect(situacion({ clientes, visitas: [visita("v1", "c1", 2, "agendada")] })).toEqual({ texto: "Falta anotar la visita de hace 2 días", tono: "ambar" });
    expect(situacion()).toEqual({ texto: "Quieta: 100 días sin visitas", tono: "ambar" });
    const nueva = casa({ created_at: hace(10) });
    expect(situacion({ casas: [{ ...nueva, fotos: 0, precio: null, descripcion: null }] })).toEqual({ texto: "Sin fotos y 2 cosas más por completar", tono: "ambar" });
    expect(situacion({ casas: [{ ...nueva, precio: null }] })).toEqual({ texto: "Sin precio", tono: "ambar" });
    const reciente = cliente("c1", { propiedad_interes_id: "k1", created_at: hace(3) });
    expect(situacion({ casas: [nueva], clientes: [reciente, cliente("c2", { busca }), cliente("c3", { busca })] })).toEqual({ texto: "Le sirve a 2 clientes", tono: "azul" });
    expect(situacion({ casas: [nueva], clientes: [reciente] })).toEqual({ texto: "Último interesado hace 3 días", tono: "gris" });
  });
});

it("ninguna frase trae signos de exclamación, emojis, «CRC» ni palabras de sistema", () => {
  const estados = ["activa", "reservada", "inactiva", "vendida", "alquilada"];
  const casas = estados.flatMap((estado, i) => [casa({ id: `k${i}`, estado, moneda: "CRC", precio: 90_000_000 }), casa({ id: `s${i}`, estado, precio: null, fotos: 0 })]);
  const clientes = casas.map((k, i) => cliente(`c${i}`, { propiedad_interes_id: k.id, etapa: "negociando", oferta_monto: 80_000_000, oferta_moneda: "CRC" }));
  for (const k of casas) {
    const c = una({ casas: [k, ...casas.filter((x) => x !== k)], clientes });
    for (const t of [c.sigue?.texto, c.comoVa?.texto, c.situacion?.texto, c.publicada.texto, c.movimiento.texto]) {
      expect(t ?? "").not.toMatch(/[¡!]|CRC|undefined|NaN|null|\p{Extended_Pictographic}|borrador|seguimiento|lead\b/iu);
    }
  }
});
