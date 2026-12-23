import { describe, expect, it } from "vitest";
import {
  alCambiarRespuesta,
  conEscrito,
  conLaRapida,
  devolver,
  ENVIANDO,
  globoProvisional,
  pasarALaSuya,
  RAPIDAS,
  siguioEnLaSuya,
  sinEscritos,
  sinLoObvio,
  yaSeReenvio,
  type Escritos,
} from "@/app/panel/conversaciones/caja-reglas";
import type { MensajeChat } from "@/lib/panel/chat";
import { bien, mal } from "@/lib/panel/resultado";

describe("la caja de escribir", () => {
  it("una respuesta rápida se suma a lo escrito, sin borrarlo", () => {
    expect(conLaRapida("", RAPIDAS[2][1])).toBe("Déjeme confirmarlo y le escribo en un momento.");
    expect(conLaRapida("Hola Laura. ", "¿En qué zona?")).toBe("Hola Laura. ¿En qué zona?");
    expect(conLaRapida("  ", "¿En qué zona?")).toBe("¿En qué zona?");
  });

  it("lo que no salió vuelve a la caja, delante de lo que ya se estaba escribiendo", () => {
    expect(devolver("Le confirmo mañana", "")).toBe("Le confirmo mañana");
    expect(devolver("Le confirmo mañana\n", "¿Le sirve a las 10?")).toBe("Le confirmo mañana\n¿Le sirve a las 10?");
  });

  it("no repite «Enviado a Laura», pero nunca calla lo demás", () => {
    expect(sinLoObvio(bien("Enviado a Laura."), "Enviado a Laura.")).toEqual(bien());
    const conAlgoMas = sinLoObvio(bien("Enviado a Laura. No lo mandes otra vez: salió, pero algo no se guardó."), "Enviado a Laura.");
    expect(conAlgoMas).toEqual(bien("No lo mandes otra vez: salió, pero algo no se guardó."));
    const deshacer = { conversacion: "c1" };
    expect(sinLoObvio(bien("Enviado a Laura.", { deshacer }), "Enviado a Laura.")).toMatchObject({ ok: true, deshacer });
    const falla = mal("No se pudo.", "texto");
    expect(sinLoObvio(falla, "Enviado a Laura.")).toBe(falla);
  });

  it("el globo provisional es de ella, no tiene marca de entrega y se reconoce por su id", () => {
    const m = globoProvisional("Hola", "abc", "2026-12-23T19:00:00.000Z");
    expect(m.id).toBe(`${ENVIANDO}abc`);
    expect(m).toMatchObject({ autor: "corredor", entrega: null, cuerpo: { tipo: "texto", texto: "Hola" } });
  });
});

describe("la respuesta que llega con el chat abierto", () => {
  const sola = { cual: null, elegida: null };

  it("sale en su lugar si ella no está en nada", () => {
    expect(alCambiarRespuesta(sola, "r1", false)).toEqual({ cual: "r1", elegida: null });
  });

  it("si ella está escribiendo, grabando o eligiendo fotos, no le quita la caja", () => {
    expect(alCambiarRespuesta(sola, "r1", true)).toEqual({ cual: "r1", elegida: "otra" });
  });

  it("si cambia por otra, se queda en lo que ella tocó", () => {
    expect(alCambiarRespuesta({ cual: "r1", elegida: "otra" }, "r2", false).elegida).toBe("otra");
    expect(alCambiarRespuesta({ cual: "r1", elegida: "patty" }, "r2", true).elegida).toBe("patty");
    // Viendo la de antes, la nueva sale en su lugar aunque haya algo escrito en la otra caja.
    expect(alCambiarRespuesta({ cual: "r1", elegida: null }, "r2", true).elegida).toBeNull();
  });

  it("cuando se resuelve, la próxima empieza de cero", () => {
    expect(alCambiarRespuesta({ cual: "r1", elegida: "otra" }, null, true)).toEqual(sola);
  });
});

describe("al volver con algo suyo a medias", () => {
  const llega = { cual: "r1", elegida: null };

  it("sale su caja, no la respuesta propuesta: lo que escribió no se ha perdido", () => {
    expect(siguioEnLaSuya(llega, "Le confirmo mañana", false)).toBe(true);
    expect(siguioEnLaSuya(llega, "  ", false)).toBe(false);
    expect(siguioEnLaSuya(llega, undefined, false)).toBe(false);
  });

  it("si le puso mano a la propuesta, o ya eligió qué ver, se queda ahí", () => {
    expect(siguioEnLaSuya(llega, "Le confirmo mañana", true)).toBe(false);
    expect(siguioEnLaSuya({ cual: "r1", elegida: "patty" }, "Le confirmo mañana", false)).toBe(false);
    expect(siguioEnLaSuya({ cual: null, elegida: null }, "Le confirmo mañana", false)).toBe(false);
  });
});

describe("la respuesta que corregía se quitó", () => {
  const retirada = [{ id: "r1", descartado: true }];

  it("lo que llevaba escrito pasa a su caja, delante de lo que ya hubiera", () => {
    expect(pasarALaSuya({ r1: "Le confirmo el sábado" }, "laura", "r1", retirada)).toEqual({ laura: "Le confirmo el sábado" });
    expect(pasarALaSuya({ r1: "Le confirmo el sábado", laura: "¿A las 10?" }, "laura", "r1", retirada)).toEqual({ laura: "Le confirmo el sábado\n¿A las 10?" });
  });

  it("si esa respuesta sí salió, o no había corregido nada, todo queda igual", () => {
    const e: Escritos = { r1: "Le confirmo el sábado" };
    expect(pasarALaSuya(e, "laura", "r1", [{ id: "r1", descartado: false }])).toBe(e);
    expect(pasarALaSuya(e, "laura", "r1", [])).toBe(e);
    expect(pasarALaSuya({ r1: " " }, "laura", "r1", retirada)).toEqual({ r1: " " });
    expect(pasarALaSuya({}, "laura", "r1", retirada)).toEqual({});
  });
});

describe("volver a mandar uno que no le llegó", () => {
  const de = (id: string, cambios: Partial<MensajeChat> = {}): MensajeChat => ({ ...globoProvisional("Hola, Laura", id, "2026-12-23T19:00:00.000Z"), id, entrega: "enviado", ...cambios });
  const fallido = de("m1", { entrega: "fallido" });

  it("se deja de ofrecer cuando el mismo texto ya salió después", () => {
    expect(yaSeReenvio(fallido, [fallido])).toBe(false);
    expect(yaSeReenvio(fallido, [de("m0"), fallido])).toBe(false);
    expect(yaSeReenvio(fallido, [fallido, de("m2")])).toBe(true);
    expect(yaSeReenvio(fallido, [fallido, de("m2", { cuerpo: { tipo: "texto", texto: " Hola, Laura " } })])).toBe(true);
  });

  it("si el segundo tampoco salió, lo dijo el cliente o es otra cosa, se sigue ofreciendo", () => {
    for (const otro of [
      de("m2", { entrega: "fallido" }),
      de("m2", { autor: "cliente", entrega: null }),
      de("m2", { descartado: true }),
      de("m2", { cuerpo: { tipo: "texto", texto: "Otra cosa" } }),
    ])
      expect(yaSeReenvio(fallido, [fallido, otro])).toBe(false);
  });

  it("de una foto o una nota de voz no se sabe si es la misma", () => {
    const voz = de("m1", { entrega: "fallido", cuerpo: { tipo: "voz", texto: null, duracion: "0:12" } });
    expect(yaSeReenvio(voz, [voz, de("m2", { cuerpo: voz.cuerpo })])).toBe(false);
  });
});

describe("lo que quedó a medias", () => {
  it("se guarda por chat y el último que se toca queda de último", () => {
    const a = conEscrito(conEscrito({}, "laura", "Hola"), "carlos", "Buenas");
    expect(Object.keys(conEscrito(a, "laura", "Hola, Laura"))).toEqual(["carlos", "laura"]);
  });

  it("si no cambió nada devuelve el mismo, para no volver a dibujar", () => {
    const e: Escritos = { laura: "Hola" };
    expect(conEscrito(e, "laura", "Hola")).toBe(e);
    expect(sinEscritos(e, ["carlos", null])).toBe(e);
  });

  it("borrar todo el texto de una respuesta propuesta también se recuerda", () => {
    expect(conEscrito({}, "respuesta-1", "")).toEqual({ "respuesta-1": "" });
  });

  it("no crece sin fin: se olvidan los que llevan más tiempo sin tocarse", () => {
    let e: Escritos = {};
    for (let i = 0; i < 130; i++) e = conEscrito(e, `chat-${i}`, `texto ${i}`);
    expect(Object.keys(e)).toHaveLength(100);
    expect(e["chat-0"]).toBeUndefined();
    expect(e["chat-129"]).toBe("texto 129");
  });

  it("al mandar se olvida solo lo de ese chat", () => {
    expect(sinEscritos({ laura: "Hola", carlos: "Buenas", "respuesta-1": "x" }, ["laura", "respuesta-1"])).toEqual({ carlos: "Buenas" });
  });
});
