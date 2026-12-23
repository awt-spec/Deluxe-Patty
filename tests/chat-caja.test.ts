import { describe, expect, it } from "vitest";
import { alCambiarRespuesta, conEscrito, conLaRapida, devolver, ENVIANDO, globoProvisional, RAPIDAS, sinEscritos, sinLoObvio, type Escritos } from "@/app/panel/conversaciones/caja-reglas";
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
