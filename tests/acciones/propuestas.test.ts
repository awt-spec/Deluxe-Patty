import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ID, conAlertasReales, estado, formulario, redirigeA, supabaseFalso } from "./entorno";

// Match proactivo (app/panel/propuestas-acciones.ts): Enviar, Abrir WhatsApp y "No es para este cliente".
// El envío real pasa por lib/panel/acciones con un WhatsApp falso que anota cada mensaje.

const wa = vi.hoisted(() => ({
  texto: vi.fn(async () => "wa-1"),
  imagen: vi.fn(async () => "wa-2"),
  documento: vi.fn(async () => "wa-3"),
  interactivo: vi.fn(async (_p: string, _t: string, _m: unknown) => "wa-4"),
  demo: vi.fn(async () => "demo-1"),
}));
const repo = vi.hoisted(() => ({
  actualizar: vi.fn(async () => {}),
  conInteractivo: false,
  guardados: [] as string[],
  orden: [] as string[],
  conv: { telefono: "50688880001", ultimo_mensaje_cliente_at: null as string | null, control: "asistente" },
}));

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => ({
  dependenciasPara: vi.fn((c: { activo?: boolean }) => ({
    repo: {
      conversacionConContacto: async () => ({ ...repo.conv }),
      guardarMensaje: async (m: { contenido?: string; tipo?: string }) => {
        repo.guardados.push(`${m.tipo ?? "texto"}:${m.contenido ?? ""}`);
      },
      registrarUso: async () => {},
      actualizarConversacion: repo.actualizar,
    },
    whatsapp:
      c.activo === false
        ? { texto: wa.demo, imagen: wa.demo, documento: wa.demo, ...(repo.conInteractivo ? { interactivo: wa.demo } : {}) }
        : {
            texto: wa.texto,
            imagen: wa.imagen,
            documento: wa.documento,
            ...(repo.conInteractivo ? { interactivo: wa.interactivo } : {}),
          },
    ahora: () => new Date(),
  })),
}));

const acciones = await import("@/app/panel/propuestas-acciones");

const ENVIO = "6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";
const corredor = { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica", whatsapp_phone_number_id: "PNID", nombre_contacto: "Patricia" };
const aviso = (url: string) => new URL(url, "https://x").searchParams.get("aviso");
const fotos = Array.from({ length: 6 }, (_, i) => ({ url: `https://fotos.publicas/${ID.deluxe}/casa/originales/${i}.jpg`, orden: i + 1, mejorada_url: "https://x/mejorada.jpg" }));
const TEXTO = "Hola Ana, mira esta casa.";
const pedido = (extra: Record<string, string> = {}) =>
  formulario({ contacto: ID.cliente, casa: ID.casa, texto: TEXTO, volver: "/panel", envio: ENVIO, ...extra });
const marcas = () => (estado.admin.tablas.alertas ?? []).map((a) => String(a.clave)).filter((c) => c.startsWith("propuesta"));

beforeEach(() => {
  vi.clearAllMocks();
  repo.conInteractivo = false;
  repo.guardados = [];
  repo.orden = [];
  for (const [k, f] of [["texto", wa.texto], ["imagen", wa.imagen], ["interactivo", wa.interactivo]] as const) {
    f.mockImplementation(async () => {
      repo.orden.push(k);
      return `wa-${k}`;
    });
  }
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-16T15:00:00Z"));
  repo.conv.ultimo_mensaje_cliente_at = "2026-11-16T10:00:00Z"; // ventana abierta
  const filas = () => ({
    contactos: [
      { id: ID.cliente, corredor_id: ID.deluxe, telefono: "+506 8888-0001", es_corredor: false },
      { id: ID.clienteAjeno, corredor_id: ID.otro, telefono: "+506 8888-0002", es_corredor: false },
    ],
    propiedades: [
      { id: ID.casa, corredor_id: ID.deluxe, codigo: "DP-01", titulo: "Casa en Escazú", estado: "activa", fotos },
      { id: ID.casaAjena, corredor_id: ID.otro, codigo: "XX-01", titulo: "Casa ajena", estado: "activa", fotos },
    ],
    conversaciones: [
      { id: ID.conversacion, corredor_id: ID.deluxe, contacto_id: ID.cliente, estado: "abierta", ultimo_mensaje_cliente_at: repo.conv.ultimo_mensaje_cliente_at },
      { id: ID.conversacionAjena, corredor_id: ID.otro, contacto_id: ID.clienteAjeno, estado: "abierta", ultimo_mensaje_cliente_at: repo.conv.ultimo_mensaje_cliente_at },
    ],
  });
  estado.sesion = { corredor, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: supabaseFalso(filas()) };
  estado.admin = conAlertasReales(supabaseFalso({ ...structuredClone(filas()), actividades: [] }));
});
afterEach(() => vi.useRealTimers());

const historia = () => (estado.admin.tablas.actividades ?? []).map((a) => String(a.texto));

describe("Enviar", () => {
  it("con la ventana abierta manda el texto y hasta 4 fotos originales, y deja marca y Historia", async () => {
    const url = await redirigeA(acciones.enviarPropuesta(pedido()));
    expect(wa.texto).toHaveBeenCalledTimes(1);
    expect(wa.texto).toHaveBeenCalledWith("PNID", "50688880001", TEXTO);
    expect(wa.imagen).toHaveBeenCalledTimes(4);
    const urls = wa.imagen.mock.calls.map((c) => (c as unknown as string[])[2]);
    expect(urls).toEqual(fotos.slice(0, 4).map((f) => f.url));
    expect(urls.join()).not.toContain("mejorada");
    expect(aviso(url)).toBe("Enviado con las fotos.");
    expect(marcas()).toEqual([`propuesta:${ID.deluxe}:${ID.cliente}:${ID.casa}`]);
    expect(historia()).toEqual(["Le propuse Casa en Escazú (DP-01)"]);
  });

  it("no le quita el chat a la asistente (no cambia el control de la conversación)", async () => {
    await redirigeA(acciones.enviarPropuesta(pedido()));
    expect(wa.texto).toHaveBeenCalledTimes(1);
    expect(repo.actualizar).not.toHaveBeenCalled();
  });

  it("con la ventana cerrada no manda nada y explica por qué", async () => {
    repo.conv.ultimo_mensaje_cliente_at = "2026-11-14T10:00:00Z";
    const filas = estado.sesion!.supabase.tablas;
    filas.conversaciones[0].ultimo_mensaje_cliente_at = "2026-11-14T10:00:00Z";
    const url = await redirigeA(acciones.enviarPropuesta(pedido()));
    expect(aviso(url)).toBe("Te escribió hace más de un día: WhatsApp no deja escribirle primero desde aquí. Ábrelo en tu WhatsApp.");
    expect(wa.texto).not.toHaveBeenCalled();
    expect(marcas()).toEqual([]);
    expect(historia()).toEqual([]);
  });

  it("un doble toque manda una sola vez", async () => {
    const [a, b] = await Promise.all([redirigeA(acciones.enviarPropuesta(pedido())), redirigeA(acciones.enviarPropuesta(pedido()))]);
    expect(wa.texto).toHaveBeenCalledTimes(1);
    expect(wa.imagen).toHaveBeenCalledTimes(4);
    expect([aviso(a), aviso(b)]).toContain("Enviado.");
    expect(historia()).toHaveLength(1);
  });

  it("con otro formulario no le vuelve a mandar la misma casa al mismo cliente", async () => {
    await redirigeA(acciones.enviarPropuesta(pedido()));
    const url = await redirigeA(acciones.enviarPropuesta(pedido({ envio: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d" })));
    expect(aviso(url)).toBe("Ya le propusiste esta casa a este cliente.");
    expect(wa.texto).toHaveBeenCalledTimes(1);
  });

  it("en la demo no sale nada de verdad por WhatsApp", async () => {
    estado.sesion!.corredor = { ...corredor, activo: false };
    await redirigeA(acciones.enviarPropuesta(pedido()));
    expect(wa.texto).not.toHaveBeenCalled();
    expect(wa.imagen).not.toHaveBeenCalled();
    expect(wa.demo).toHaveBeenCalledTimes(5);
  });

  it("si WhatsApp no lo acepta, no deja marca ni Historia y se puede reintentar", async () => {
    wa.texto.mockRejectedValueOnce(new Error("falló"));
    const url = await redirigeA(acciones.enviarPropuesta(pedido()));
    expect(aviso(url)).toMatch(/no aceptó/);
    expect(marcas()).toEqual([]);
    expect(historia()).toEqual([]);
    await redirigeA(acciones.enviarPropuesta(pedido()));
    expect(wa.texto).toHaveBeenCalledTimes(2);
    expect(marcas()).toHaveLength(1);
  });

  it("un mensaje vacío no se manda", async () => {
    expect(aviso(await redirigeA(acciones.enviarPropuesta(pedido({ texto: "  " }))))).toBe("El mensaje está vacío.");
    expect(wa.texto).not.toHaveBeenCalled();
  });

  it("con un cliente o una casa de otro corredor no hace nada", async () => {
    for (const extra of [{ contacto: ID.clienteAjeno }, { casa: ID.casaAjena }, { contacto: "no-es-un-id" }] as Record<string, string>[]) {
      expect(aviso(await redirigeA(acciones.enviarPropuesta(pedido(extra))))).toBe("No encontré ese cliente o esa casa.");
    }
    expect(wa.texto).not.toHaveBeenCalled();
    expect(estado.admin.escrituras).toEqual([]);
  });
});

describe("Enviar con botones de respuesta", () => {
  const ids = (i = 0) => (wa.interactivo.mock.calls[i][2] as { botones: { id: string; titulo: string }[] }).botones;

  it("manda las fotos primero y después el texto con tres botones (cuerpo = el texto editado)", async () => {
    repo.conInteractivo = true;
    const url = await redirigeA(acciones.enviarPropuesta(pedido()));
    expect(repo.orden).toEqual(["imagen", "imagen", "imagen", "imagen", "interactivo"]);
    expect(wa.texto).not.toHaveBeenCalled();
    const m = wa.interactivo.mock.calls[0][2] as { tipo: string; cuerpo: string };
    expect(wa.interactivo.mock.calls[0].slice(0, 2)).toEqual(["PNID", "50688880001"]);
    expect(m).toMatchObject({ tipo: "botones", cuerpo: TEXTO });
    expect(ids()).toEqual([
      { id: `prop:${ID.casa}:ver`, titulo: "Quiero verla" },
      { id: `prop:${ID.casa}:fotos`, titulo: "Más fotos" },
      { id: `prop:${ID.casa}:no`, titulo: "No, gracias" },
    ]);
    expect(ids().every((b) => b.id.length <= 256 && !b.id.includes(ID.cliente))).toBe(true);
    // Queda guardado el texto legible, sin botones numerados.
    expect(repo.guardados.at(-1)).toBe(`texto:${TEXTO}`);
    expect(aviso(url)).toBe("Enviado con las fotos.");
    expect(repo.actualizar).not.toHaveBeenCalled();
    expect(marcas()).toHaveLength(1);
    expect(historia()).toEqual(["Le propuse Casa en Escazú (DP-01)"]);
  });

  it("con un texto de más de 1.024 caracteres va el texto normal y después un mensaje corto con los botones", async () => {
    repo.conInteractivo = true;
    const largo = `${"Una casa muy bonita. ".repeat(60)}`.trim();
    expect(largo.length).toBeGreaterThan(1024);
    await redirigeA(acciones.enviarPropuesta(pedido({ texto: largo })));
    expect(repo.orden).toEqual(["imagen", "imagen", "imagen", "imagen", "texto", "interactivo"]);
    expect((wa.texto.mock.calls[0] as unknown as string[])[2]).toBe(largo);
    expect((wa.interactivo.mock.calls[0][2] as { cuerpo: string }).cuerpo).toBe("¿Qué te parece?");
    expect(ids()).toHaveLength(3);
  });

  it("sin enviador interactivo manda texto normal", async () => {
    await redirigeA(acciones.enviarPropuesta(pedido()));
    expect(wa.texto).toHaveBeenCalledWith("PNID", "50688880001", TEXTO);
    expect(wa.interactivo).not.toHaveBeenCalled();
  });

  it("si Meta rechaza los botones por algo permanente, manda el texto", async () => {
    repo.conInteractivo = true;
    const { ErrorWhatsApp } = await import("@/lib/whatsapp/enviar");
    wa.interactivo.mockRejectedValueOnce(new ErrorWhatsApp(400, 131009));
    const url = await redirigeA(acciones.enviarPropuesta(pedido()));
    expect(wa.texto).toHaveBeenCalledTimes(1);
    expect(wa.texto).toHaveBeenCalledWith("PNID", "50688880001", TEXTO);
    expect(aviso(url)).toBe("Enviado con las fotos.");
  });

  it("si el fallo es pasajero no se manda el texto de más: no queda marca y se puede reintentar", async () => {
    repo.conInteractivo = true;
    const { ErrorWhatsApp } = await import("@/lib/whatsapp/enviar");
    wa.interactivo.mockRejectedValueOnce(new ErrorWhatsApp(503, undefined));
    const url = await redirigeA(acciones.enviarPropuesta(pedido()));
    expect(wa.texto).not.toHaveBeenCalled();
    expect(aviso(url)).toMatch(/no aceptó/);
    expect(marcas()).toEqual([]);
  });

  it("en la demo nada sale de verdad", async () => {
    repo.conInteractivo = true;
    estado.sesion!.corredor = { ...corredor, activo: false };
    await redirigeA(acciones.enviarPropuesta(pedido()));
    for (const f of [wa.texto, wa.imagen, wa.interactivo]) expect(f).not.toHaveBeenCalled();
    expect(wa.demo).toHaveBeenCalledTimes(5);
  });
});

describe("Abrir WhatsApp", () => {
  it("abre wa.me con el texto y deja marca y Historia una sola vez", async () => {
    const url = await redirigeA(acciones.abrirWhatsAppPropuesta(pedido()));
    expect(url).toBe(`https://wa.me/50688880001?text=${encodeURIComponent(TEXTO)}`);
    await redirigeA(acciones.abrirWhatsAppPropuesta(pedido({ envio: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d" })));
    expect(wa.texto).not.toHaveBeenCalled();
    expect(marcas()).toEqual([`propuesta:${ID.deluxe}:${ID.cliente}:${ID.casa}`]);
    expect(historia()).toHaveLength(1);
  });

  it("con un cliente de otro corredor no abre nada ni deja marca", async () => {
    const url = await redirigeA(acciones.abrirWhatsAppPropuesta(pedido({ contacto: ID.clienteAjeno })));
    expect(url).toMatch(/^\/panel\?aviso=/);
    expect(estado.admin.escrituras).toEqual([]);
  });
});

describe("No es para este cliente", () => {
  it("deja la marca de descartada y nada más", async () => {
    const url = await redirigeA(acciones.descartarPropuesta(pedido()));
    expect(aviso(url)).toBe("Listo, no se la propongo a este cliente.");
    expect(marcas()).toEqual([`propuesta_no:${ID.deluxe}:${ID.cliente}:${ID.casa}`]);
    expect(historia()).toEqual([]);
    expect(wa.texto).not.toHaveBeenCalled();
  });

  it("con datos de otro corredor no hace nada", async () => {
    await redirigeA(acciones.descartarPropuesta(pedido({ casa: ID.casaAjena })));
    await redirigeA(acciones.descartarPropuesta(pedido({ contacto: ID.clienteAjeno })));
    expect(estado.admin.escrituras).toEqual([]);
  });

  it("las marcas no llevan nombres, teléfonos ni texto", async () => {
    await redirigeA(acciones.enviarPropuesta(pedido()));
    for (const c of marcas()) expect(c).toMatch(/^propuesta:[0-9a-f-]+:[0-9a-f-]+:[0-9a-f-]+$/);
  });
});

describe("propuestasDe (lo que se ve en Inicio y Revisar)", () => {
  const lectura = async () => {
    const { propuestasDe } = await import("@/lib/panel/propuestas");
    return propuestasDe(estado.sesion!.supabase as never, estado.admin as never, ID.deluxe, new Date());
  };
  const armar = () => {
    const t = estado.sesion!.supabase.tablas;
    t.propiedades = [
      { id: ID.casa, corredor_id: ID.deluxe, codigo: "DP-01", titulo: "Casa en Escazú", tipo: "casa", operacion: "venta", precio: 250000, moneda: "USD", zona: "Escazú", canton: "Escazú", habitaciones: 3, banos: 2, estado: "activa", created_at: "2026-11-15T10:00:00Z", fotos },
    ];
    t.contactos = [
      { id: ID.cliente, corredor_id: ID.deluxe, nombre: "Ana", telefono: "+50688880001", etapa: "interesado", es_corredor: false, busca: { operacion: "venta", zonas: ["Escazú"] } },
    ];
  };

  it("muestra la propuesta con la foto de portada y la ventana del cliente", async () => {
    armar();
    const r = await lectura();
    expect(r).toHaveLength(1);
    expect(r[0].casa.foto).toBe(fotos[0].url);
    expect(r[0].ventana.abierta).toBe(true);
  });

  it("un par ya propuesto o descartado no vuelve a salir, ni siquiera pasadas horas o días", async () => {
    armar();
    await redirigeA(acciones.descartarPropuesta(pedido()));
    vi.setSystemTime(new Date("2026-11-20T15:00:00Z"));
    expect(await lectura()).toEqual([]);
  });

  it("las marcas de otro corredor no esconden nada", async () => {
    armar();
    (estado.admin.tablas.alertas ??= []).push({ clave: `propuesta:${ID.otro}:${ID.cliente}:${ID.casa}` });
    expect(await lectura()).toHaveLength(1);
  });
});
