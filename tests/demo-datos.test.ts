import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TIPOS_ACTIVIDAD } from "../lib/crm/actividades";
import { ETAPAS, MOTIVOS_PERDIDA } from "../lib/crm/perfil";
import { armarPropuestas, paresResueltos, parPropuesta } from "../lib/crm/propuestas";
import { ZONAS_CONOCIDAS } from "../lib/agenda/zonas";
import { minutosLocales } from "../lib/agenda/tiempo";
import { leerSenales } from "../lib/encuentra24/senales";
import { HORARIO, bloqueosDemo, citasDemo, horaPropuesta, visitasDemo } from "../lib/panel/demo/agenda";
import { HOST_FOTOS_DEMO, casasDemo } from "../lib/panel/demo/casas";
import { chatsDemo, conversacionesDemo, mensajesDemo } from "../lib/panel/demo/chats";
import { actividadesDemo, clientesDemo, contactosDemo } from "../lib/panel/demo/clientes";
import { TOPE_IA_MES_DEMO, anunciosDemo, conocidosDemo, conocimientoDemo, correosDemo, duenosDemo, marcasDemo, planDemo, usoDemo } from "../lib/panel/demo/negocio";
import { ID_DEMO, ZONA_DEMO, reloj, type Reloj } from "../lib/panel/demo/tiempo";

// La cuenta de demo sin red ni base: las filas que se guardan salen de funciones puras de `ahora`. Se revisan en muchos
// momentos (la rehace un cron a las 3 a. m., pero también a mano): días de semana, domingos y principio y fin de mes.

const HORA = 3_600_000;
const DIA = 24 * HORA;
const momentos: number[] = [];
for (let d = 0; d < 120; d++) momentos.push(Date.UTC(2026, 10, 20 + d, 9)); // 3:00 a. m., cuatro meses seguidos
for (const h of [0, 5, 13, 15, 16.8, 22]) momentos.push(Date.UTC(2026, 11, 23) + h * HORA, Date.UTC(2027, 1, 28) + h * HORA, Date.UTC(2027, 2, 1) + h * HORA);
const enCada = (revisar: (r: Reloj, cuando: string) => void) => momentos.forEach((m) => revisar(reloj(m), new Date(m).toISOString()));

function todo(r: Reloj) {
  const chats = chatsDemo(r);
  const { mensajes, correcciones } = mensajesDemo(chats);
  return {
    casas: casasDemo(r), contactos: contactosDemo(r, () => r.a(-1, 9)), chats, conversaciones: conversacionesDemo(chats), mensajes, correcciones,
    citas: citasDemo(r, new Set(chats.map((c) => c.cliente))), bloqueos: bloqueosDemo(r), anuncios: anunciosDemo(r), duenos: duenosDemo(r),
    conocidos: conocidosDemo(), conocimiento: conocimientoDemo(r), correos: correosDemo(r), plan: planDemo(r), actividades: actividadesDemo(r), marcas: marcasDemo(r), uso: usoDemo(r),
  };
}
const r = reloj(Date.UTC(2026, 11, 23, 16, 50)); // miércoles 23 de diciembre, 10:50 a. m. en Costa Rica
const demo = todo(r);
const cuenta = <T>(filas: T[], de: (f: T) => string) => filas.reduce<Record<string, number>>((m, f) => ({ ...m, [de(f)]: (m[de(f)] ?? 0) + 1 }), {});

describe("datos de la cuenta de demo", () => {
  it("es determinista: sin azar en el código, los mismos ids otro día y las mismas filas en el mismo momento", () => {
    const carpeta = new URL("../lib/panel/demo/", import.meta.url);
    for (const archivo of readdirSync(carpeta)) expect(readFileSync(new URL(archivo, carpeta), "utf8"), archivo).not.toMatch(/Math\.random|randomUUID|Date\.now/);
    expect(todo(r)).toEqual(demo);
    const ids = (d: ReturnType<typeof todo>) => [d.casas, d.contactos, d.conversaciones, d.mensajes, d.citas, d.anuncios, d.duenos, d.conocimiento].map((filas) => filas.map((f) => f.id));
    const otroDia = todo(reloj(Date.UTC(2027, 4, 2, 9)));
    expect(ids(otroDia)).toEqual(ids(demo));
    const todos = ids(demo).flat();
    expect(new Set(todos).size).toBe(todos.length);
    for (const id of todos) expect(id).toMatch(/^00000000-0000-4000-8000-0000000d\d{4}$/);
    expect(demo.casas[0].id).toBe("00000000-0000-4000-8000-0000000d0101");
    expect(demo.contactos[25].id).toBe("00000000-0000-4000-8000-0000000d0226");
  });

  it("solo usa teléfonos que no existen y correos de ejemplo", () => {
    const telefonos = [...demo.contactos.map((c) => c.telefono), ...demo.duenos.map((d) => d.telefono), ...demo.conocidos.map((c) => c.telefono)].filter((t) => t !== null);
    for (const t of telefonos) expect(t).toMatch(/^\+506880000\d{2}$/);
    expect(new Set(telefonos).size).toBe(telefonos.length);
    for (const c of demo.contactos) if (c.email) expect(c.email).toMatch(/@example\.com$/);
    // En los textos no hay teléfonos ni direcciones de otra parte.
    const textos = [
      ...demo.mensajes.map((m) => m.contenido),
      ...demo.actividades.flat().map((x) => x.texto),
      ...demo.conocimiento.map((k) => `${k.tema} ${k.respuesta ?? ""}`),
      ...demo.duenos.map((d) => `${d.titulo} ${d.descripcion ?? ""} ${d.notas ?? ""} ${d.url}`),
      ...demo.anuncios.map((x) => `${JSON.stringify(x.texto_preparado)} ${x.url ?? ""}`),
    ];
    for (const t of textos) {
      expect(t).not.toMatch(/\b[2-8]\d{3}[- ]?\d{4}\b(?!-)/);
      for (const [, host] of t.matchAll(/https:\/\/([^/\s"]+)/g)) expect([HOST_FOTOS_DEMO, "www.encuentra24.com"]).toContain(host);
    }
  });

  it("tiene 14 casas en todos los estados, con una sin fotos, una sin precio y una sin descripción", () => {
    expect(demo.casas.map((c) => c.codigo)).toEqual(Array.from({ length: 14 }, (_, i) => `DEMO-${String(i + 1).padStart(2, "0")}`));
    const estados = cuenta(demo.casas, (c) => c.estado);
    expect(Object.keys(estados).sort()).toEqual(["activa", "alquilada", "inactiva", "reservada", "vendida"]);
    expect(estados.activa).toBeGreaterThanOrEqual(7);
    expect(demo.casas.filter((c) => c.fotos.length === 0)).toHaveLength(1);
    expect(demo.casas.filter((c) => c.precio === null)).toHaveLength(1);
    expect(demo.casas.filter((c) => !c.descripcion)).toHaveLength(1);
    expect(demo.casas.filter((c) => c.moneda === "CRC").length).toBeGreaterThanOrEqual(2);
    for (const c of demo.casas) {
      expect(ZONAS_CONOCIDAS, c.codigo).toContain(c.zona);
      expect(c.fotos.map((f) => f.orden)).toEqual(c.fotos.map((_, i) => i + 1));
      for (const f of c.fotos) expect(new URL(f.url).host).toBe(HOST_FOTOS_DEMO);
    }
    const fotos = demo.casas.flatMap((c) => c.fotos.map((f) => f.url));
    expect(new Set(fotos).size).toBe(fotos.length);
    // Todas tienen las mismas columnas (una que falte quedaría en null al guardarlas juntas).
    expect(new Set(demo.casas.map((c) => Object.keys(c).sort().join())).size).toBe(1);
  });

  it("tiene 26 clientes repartidos por etapa, con cierres en meses distintos y seguimientos vencidos, de hoy y próximos", () => {
    expect(cuenta(demo.contactos, (c) => c.etapa)).toEqual({ nuevo: 5, interesado: 7, visita: 4, negociando: 3, cerrado: 4, perdido: 3 });
    for (const c of demo.contactos) expect(ETAPAS).toContain(c.etapa);
    expect(new Set(demo.contactos.map((c) => Object.keys(c).sort().join())).size).toBe(1);
    const hoy = r.fecha(0);
    const seguimientos = demo.contactos.flatMap((c) => (c.seguimiento_fecha ? [c.seguimiento_fecha] : []));
    expect([seguimientos.filter((f) => f < hoy).length, seguimientos.filter((f) => f === hoy).length, seguimientos.filter((f) => f > hoy).length]).toEqual([2, 2, 3]);
    enCada((reloj, cuando) => {
      for (const [i, c] of clientesDemo(reloj).entries()) {
        const quien = `cliente ${i + 1}, ${cuando}`;
        expect(c.etapaDesde.getTime(), quien).toBeGreaterThanOrEqual(c.creado.getTime());
        expect(c.etapaDesde.getTime(), quien).toBeLessThanOrEqual(reloj.ahora);
        expect(!!c.cierre, quien).toBe(c.etapa === "cerrado");
        if (c.etapa === "perdido") expect(MOTIVOS_PERDIDA, quien).toContain(c.motivo);
      }
      const meses = clientesDemo(reloj).flatMap((c) => (c.cierre ? [new Date(c.cierre.cuando.getTime() - 6 * HORA).toISOString().slice(0, 7)] : []));
      expect(new Set(meses).size, cuando).toBe(4);
      const haceCinco = new Date(reloj.ahora - 6 * HORA);
      haceCinco.setUTCDate(1);
      haceCinco.setUTCMonth(haceCinco.getUTCMonth() - 5);
      for (const m of meses) expect(m >= haceCinco.toISOString().slice(0, 7), cuando).toBe(true);
    });
  });

  it("los chats respetan las reglas de la tabla y van en orden, sin nada en el futuro ni de madrugada", () => {
    expect(demo.chats).toHaveLength(21);
    expect(demo.mensajes.length).toBeLessThan(380);
    for (const c of demo.chats) {
      expect(c.lineas.length, `chat ${c.cliente}`).toBeGreaterThanOrEqual(2);
      expect(c.lineas.length, `chat ${c.cliente}`).toBeLessThanOrEqual(25);
    }
    for (const m of demo.mensajes) expect(m.direccion === "entrante", m.id).toBe(m.autor === "cliente");
    expect(new Set(demo.mensajes.map((m) => Object.keys(m).sort().join())).size).toBe(1);
    const borradores = cuenta(demo.mensajes.filter((m) => m.estado_borrador && Date.parse(m.created_at) > r.ahora - 30 * DIA), (m) => String(m.estado_borrador));
    expect(borradores.pendiente).toBe(3);
    expect(borradores.aprobado + borradores.corregido + borradores.descartado).toBeGreaterThanOrEqual(15);
    expect(demo.mensajes.filter((m) => m.estado_entrega === "fallido")).toHaveLength(1);
    expect(demo.conversaciones.filter((c) => c.estado === "escalada")).toHaveLength(2);
    expect(demo.conversaciones.filter((c) => c.control === "corredor")).toHaveLength(1);
    // Cada corrección cuelga de un mensaje corregido y al revés.
    expect(demo.correcciones).toHaveLength(5);
    expect(demo.correcciones.map((c) => c.mensaje_id).sort()).toEqual(demo.mensajes.filter((m) => m.estado_borrador === "corregido").map((m) => m.id).sort());
    enCada((reloj, cuando) => {
      const clientes = clientesDemo(reloj);
      for (const chat of chatsDemo(reloj)) {
        const donde = `chat ${chat.cliente}, ${cuando}`;
        const veces = chat.lineas.map((l) => l.cuando.getTime());
        expect(veces, donde).toEqual([...veces].sort((x, y) => x - y));
        expect(veces[0], donde).toBeGreaterThanOrEqual(clientes[chat.cliente - 1].creado.getTime());
        expect(veces[veces.length - 1], donde).toBeLessThanOrEqual(reloj.ahora);
        for (const l of chat.lineas) {
          const m = minutosLocales(l.cuando, ZONA_DEMO);
          expect(m >= 7 * 60 && m <= 21 * 60 + 10, `${donde}: ${m} min`).toBe(true);
        }
      }
    });
  });

  it("los tres borradores por aprobar se pueden enviar: el cliente escribió hace menos de 24 horas y la hora propuesta está libre", () => {
    enCada((reloj, cuando) => {
      const pendientes = chatsDemo(reloj).filter((c) => c.lineas.some((l) => l.borrador === "pendiente"));
      expect(pendientes.map((c) => c.cliente), cuando).toEqual([1, 4, 9]);
      for (const c of pendientes) {
        const ultimo = c.lineas.filter((l) => l.autor === "cliente").at(-1)!.cuando.getTime();
        // Con la demo hecha a las 3 a. m., se puede contestar hasta pasadas las 7 p. m.
        expect(reloj.ahora - ultimo, cuando).toBeLessThan(13 * HORA);
      }
      const libre = horaPropuesta(reloj);
      const choca = [...visitasDemo(reloj), ...bloqueosDemo(reloj).map((b) => ({ inicio: new Date(b.inicio), fin: new Date(b.fin) }))].some((v) => v.inicio < libre.fin && libre.inicio < v.fin);
      expect(choca, cuando).toBe(false);
    });
  });

  it("40 visitas dentro del horario, sin encimarse entre ellas ni con lo apartado, sea cual sea el día", () => {
    const porEstado = cuenta(demo.citas, (c) => c.estado);
    expect(demo.citas).toHaveLength(40);
    expect([porEstado.no_asistio, porEstado.cancelada]).toEqual([4, 4]);
    const deHoy = demo.citas.filter((c) => new Date(Date.parse(c.inicio) - 6 * HORA).toISOString().slice(0, 10) === r.fecha(0));
    expect(deHoy.map((c) => Date.parse(c.fin) < r.ahora)).toEqual([true, false, false]);
    enCada((reloj, cuando) => {
      const visitas = [...visitasDemo(reloj)].sort((x, y) => x.inicio.getTime() - y.inicio.getTime());
      visitas.forEach((v, i) => {
        const donde = `visita ${v.n}, ${cuando}`;
        if (i > 0) expect(v.inicio.getTime(), donde).toBeGreaterThanOrEqual(visitas[i - 1].fin.getTime());
        expect(v.creada.getTime(), donde).toBeLessThan(Math.min(v.inicio.getTime(), reloj.ahora));
        const dia = new Date(v.inicio.getTime() - 6 * HORA).getUTCDay();
        const [de, a] = [minutosLocales(v.inicio, ZONA_DEMO), minutosLocales(v.fin, ZONA_DEMO)];
        const enMinutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
        expect(HORARIO.some((f) => f.dia === dia && enMinutos(f.de) <= de && a <= enMinutos(f.a)), donde).toBe(true);
        const pasada = v.fin.getTime() < reloj.ahora;
        if (!pasada) expect(["agendada", "confirmada"], donde).toContain(v.estado);
      });
      const vivas = visitas.filter((v) => v.estado === "agendada" || v.estado === "confirmada");
      for (const b of bloqueosDemo(reloj)) for (const v of vivas) expect(v.inicio < new Date(b.fin) && new Date(b.inicio) < v.fin, `${b.motivo}, ${cuando}`).toBe(false);
      expect(visitas.filter((v) => v.fin.getTime() < reloj.ahora - DIA && (v.estado === "agendada" || v.estado === "confirmada")).length, cuando).toBeLessThanOrEqual(1);
    });
  });

  it("la Historia es de cada cliente, va en orden y nunca es del futuro", () => {
    const total = demo.actividades.flat().length;
    expect(total).toBeGreaterThanOrEqual(65);
    expect(total).toBeLessThanOrEqual(90);
    enCada((reloj, cuando) => {
      const clientes = clientesDemo(reloj);
      actividadesDemo(reloj).forEach((filas, i) => {
        const veces = filas.map((f) => Date.parse(f.created_at));
        expect(veces, `cliente ${i + 1}, ${cuando}`).toEqual([...veces].sort((x, y) => x - y));
        for (const f of filas) {
          expect(TIPOS_ACTIVIDAD).toContain(f.tipo);
          expect(f.texto.length).toBeLessThanOrEqual(500);
          expect(Date.parse(f.created_at), `${f.texto}, ${cuando}`).toBeLessThanOrEqual(reloj.ahora);
          expect(Date.parse(f.created_at), `${f.texto}, ${cuando}`).toBeGreaterThanOrEqual(clientes[i].creado.getTime());
        }
      });
    });
  });

  it("anuncios, dueños, dudas y propuestas cubren los estados que muestra el panel", () => {
    expect(cuenta(demo.anuncios, (a) => a.estado)).toEqual({ activo: 3, vencido: 1, borrador: 1, pausado: 1 });
    expect(demo.anuncios.filter((a) => a.estado === "activo").map((a) => a.vence_en)).toEqual([r.fecha(20), r.fecha(2), r.fecha(12)]);
    for (const a of demo.anuncios) {
      expect(a.referencia).toMatch(/^[A-Z0-9]{4,10}$/);
      expect(!!a.url && !!a.e24_id, a.referencia).toBe(a.estado !== "borrador");
      const casa = demo.casas.find((c) => c.id === a.propiedad_id)!;
      expect(a.texto_preparado.orden_fotos.length).toBeLessThanOrEqual(casa.fotos.length);
    }
    expect(Object.keys(cuenta(demo.duenos, (d) => d.estado_contacto)).sort()).toEqual(["captado", "contactado", "descartado", "nuevo", "publicada", "respondio", "visitada"]);
    expect(demo.duenos).toHaveLength(14);
    for (const d of demo.duenos) expect(leerSenales(d.senales).fotos, d.titulo).toEqual([]);
    const sinUbicacion = demo.conocimiento.filter((k) => !k.tema.startsWith("Ubicación "));
    expect([sinUbicacion.filter((k) => k.estado === "activo").length, sinUbicacion.filter((k) => k.estado === "pendiente").length]).toEqual([12, 4]);
    for (const k of demo.conocimiento) expect(k.estado === "activo", k.tema).toBe(k.respuesta !== null);
    expect(new Set(demo.marcas.map((m) => m.clave)).size).toBe(demo.marcas.length);
  });

  it("el gasto del mes deja la Energía entre 55 % y 75 %, bajo todos los topes, y cada mes es la suma de sus días", () => {
    enCada((reloj, cuando) => {
      const { diario, mensual } = usoDemo(reloj);
      expect(diario).toHaveLength(45);
      expect(diario.at(-1)!.dia, cuando).toBe(reloj.fecha(0));
      expect(mensual).toHaveLength(6);
      const gasto = (f: { costo_claude_usd: number; costo_imagenes_usd: number; costo_audio_usd: number }) => f.costo_claude_usd + f.costo_imagenes_usd + f.costo_audio_usd;
      const queda = 100 - (gasto(mensual[0]) / TOPE_IA_MES_DEMO) * 100;
      expect(queda, cuando).toBeGreaterThanOrEqual(55);
      expect(queda, cuando).toBeLessThanOrEqual(75);
      for (const d of diario) expect(gasto(d), `${d.dia}, ${cuando}`).toBeLessThan(10);
      for (const m of mensual) expect(m.mensajes_entrantes + m.mensajes_salientes, `${m.mes}, ${cuando}`).toBeLessThan(900);
      const delMes = diario.filter((d) => d.dia >= mensual[0].mes);
      if (delMes.length === reloj.hoy) {
        expect(delMes.reduce((s, d) => s + d.mensajes, 0), cuando).toBe(mensual[0].mensajes_entrantes + mensual[0].mensajes_salientes);
        expect(delMes.reduce((s, d) => s + gasto(d), 0), cuando).toBeCloseTo(gasto(mensual[0]), 3);
      }
    });
  });

  it("deja casas nuevas para proponerles a varios clientes", () => {
    expect(demo.casas.filter((c) => r.ahora - Date.parse(c.created_at) <= 10 * DIA)).toHaveLength(3);
    // Lo mismo que ven Inicio y Revisar: sin los pares ya propuestos o descartados.
    const resueltos = paresResueltos(demo.marcas.map((m) => m.clave), ID_DEMO);
    expect(resueltos.size).toBe(demo.marcas.length);
    const ultimoDe = (contacto: string) => {
      const chat = demo.conversaciones.find((c) => c.contacto_id === contacto);
      return demo.mensajes.filter((m) => m.conversacion_id === chat?.id && m.autor === "cliente").at(-1)?.created_at ?? null;
    };
    const propuestas = armarPropuestas({
      casas: demo.casas.map((c) => ({ ...c, foto: c.fotos[0]?.url ?? null })),
      clientes: demo.contactos.map((c) => ({ ...c, ultimo_mensaje_cliente_at: ultimoDe(c.id) })),
      resueltos,
      ahora: new Date(r.ahora),
    });
    expect(propuestas.length).toBeGreaterThanOrEqual(5);
    expect(new Set(propuestas.map((p) => p.casa.id)).size).toBe(3);
    // Unas se pueden mandar desde el panel (escribió hace menos de 24 horas) y otras no.
    expect(new Set(propuestas.map((p) => p.ventana.abierta)).size).toBe(2);
    for (const p of propuestas) expect(resueltos.has(parPropuesta(p.cliente.id, p.casa.id)), p.casa.codigo).toBe(false);
  });
});
