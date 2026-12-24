import { describe, expect, it } from "vitest";
import { leerDeCasa, loQueAnoto, montoDeOferta, textoReserva, textoSinReserva, tituloDeOferta, tituloDeVisita } from "../lib/crm/casas-historia";
import { textoHistoria } from "../lib/crm/propuestas";

const casa = { titulo: "Casa Los Laureles (con piscina)", codigo: "DP-AB12CD" };

describe("lo que queda de una casa en la Historia del cliente", () => {
  it("lo que se escribe se vuelve a leer, aunque el título lleve paréntesis", () => {
    expect(textoReserva(casa, "2027-01-15")).toBe("Reservó Casa Los Laureles (con piscina) (DP-AB12CD) hasta el 15 de enero de 2027");
    expect(leerDeCasa(textoReserva(casa, "2027-01-15"))).toEqual({ que: "reservo", codigo: "DP-AB12CD", hasta: "2027-01-15" });
    expect(leerDeCasa(textoReserva(casa, null))).toEqual({ que: "reservo", codigo: "DP-AB12CD", hasta: null });
    expect(leerDeCasa(textoSinReserva(casa))).toEqual({ que: "sin_reserva", codigo: "DP-AB12CD" });
    // Las que ya escribe el match proactivo.
    expect(leerDeCasa(textoHistoria(casa))).toEqual({ que: "propuesta", codigo: "DP-AB12CD" });
    expect(leerDeCasa("No le interesó Casa Uno (p-001)")).toEqual({ que: "no_le_intereso", codigo: "P-001" });
  });

  it("lo que ella escribe a mano no se confunde con esas frases", () => {
    expect(leerDeCasa("Cómo fue la visita: le gustó (mucho)")).toBeNull();
    expect(leerDeCasa("Le propuse otra casa")).toBeNull();
    // Una fecha que no existe no se inventa.
    expect(leerDeCasa("Reservó Casa Uno (P-001) hasta el 31 de febrero de 2027")).toMatchObject({ que: "reservo", hasta: null });
  });

  // Las de antes se guardaron con centavos.
  it.each(["$1.100.000", "$1.100.000,00"])("saca el título y el monto de una oferta de %s", (monto) => {
    expect(tituloDeOferta(`Oferta de ${monto} por Casa por estrenar en Escazú`)).toBe("Casa por estrenar en Escazú");
    expect(tituloDeOferta(`Oferta de ${monto}`)).toBeNull();
    expect(montoDeOferta(`Oferta de ${monto} por Casa por estrenar en Escazú`)).toBe("$1.100.000");
  });
});

describe("lo que anotó la corredora, sin lo que escribe solo el panel", () => {
  const dijo = (tipo: string, texto: string) => loQueAnoto({ tipo, texto });

  it("vale lo que escribió: una nota, una llamada o que lo vio en persona", () => {
    expect(dijo("nota", "Quieren decidir antes de que los niños empiecen clases.")).toBe("Quieren decidir antes de que los niños empiecen clases.");
    expect(dijo("llamada", "Lo llamé: a la esposa le encantó la terraza")).toBe("Lo llamé: a la esposa le encantó la terraza");
    expect(dijo("nota", "Cómo fue la visita: le gustó la cocina")).toBe("Le gustó la cocina");
    // Empieza como lo automático, pero lo escribió ella.
    expect(dijo("visita", "Fue a ver la casa con la esposa y les encantó")).toBe("Fue a ver la casa con la esposa y les encantó");
    expect(dijo("visita", "No llegó a la visita porque se le varó el carro")).toBe("No llegó a la visita porque se le varó el carro");
  });

  it.each([
    ["visita", "Fue a ver la casa Casa contemporánea con vista al valle"],
    ["visita", "Fue a ver la casa"],
    ["visita", "No llegó a la visita a Casa familiar con jardín"],
    ["visita", "Visita a Casa en Barva del viernes 18 de septiembre, 4:00 p. m. cancelada"],
    ["visita", "Visita del viernes 18 de septiembre, 4:00 p. m. cancelada"],
    ["visita", "Visita a Casa en Barva confirmada para el viernes 18 de septiembre, 4:00 p. m."],
    ["visita", "Visita agendada a Casa en Barva para el viernes 18 de septiembre, 4:00 p. m."],
    ["visita", "Visita movida del viernes 18 de septiembre, 4:00 p. m. al lunes 21 de septiembre, 4:00 p. m."],
    ["visita", "Visita a Casa en Barva del viernes 18 de septiembre, 4:00 p. m., corregida: no llegó (antes decía «se hizo»)"],
    ["visita", "La visita del viernes 18 de septiembre, 4:00 p. m. ahora es a Casa en Barva"],
    ["nota", "Reservó Casa en Escazú (P-001) hasta el 15 de enero de 2027"],
    ["nota", "Se quitó la reserva de Casa en Escazú (P-001)"],
    ["nota", "Se pausó Casa en Escazú (P-001): está en arreglos"],
    ["nota", "Se unió con otro cliente que era la misma persona (Ana)"],
    ["nota", "Hecho: preguntarle qué le pareció Casa en Escazú"],
    ["nota", "Cómo fue la visita: "],
    ["llamada", "Lo llamé"],
    ["visita", "Lo vi en persona"],
    ["etapa", "Pasó a Negociando"],
    ["mensaje", "Le escribí para mandarle las fotos"],
    ["otro", "Pidió la visita desde el sitio web"],
  ])("no vale un renglón automático o vacío: %s, %s", (tipo, texto) => {
    expect(dijo(tipo, texto)).toBeNull();
  });

  it("de qué casa habla el renglón que deja una visita", () => {
    expect(tituloDeVisita("Fue a ver la casa Casa en Escazú")).toBe("Casa en Escazú");
    expect(tituloDeVisita("No llegó a la visita a Casa en Escazú")).toBe("Casa en Escazú");
    expect(tituloDeVisita("Visita a Casa en Escazú del viernes 18 de septiembre, 4:00 p. m., corregida: se hizo (antes decía «no llegó»)")).toBe("Casa en Escazú");
    expect(tituloDeVisita("Fue a ver la casa")).toBeNull();
    expect(tituloDeVisita("Fue a ver la casa con la esposa")).toBeNull();
  });
});
