import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { esCandidato } from "@/lib/encuentra24/busqueda";
import { bloqueoPara, nombreDistingue, type Bloqueado } from "@/lib/encuentra24/conocidos";
import { bloqueados } from "@/lib/encuentra24/datos";
import { anunciosDePagina, type AnuncioE24 } from "@/lib/encuentra24/parsear";
import { BaseMemoria } from "./acciones/base-memoria";
import { anuncioE24, paginaE24 } from "./fixtures/e24";

// Corredores conocidos: bloquear a uno no puede esconder a otros dueños (F4), y el teléfono que se anotó tiene que servir (F3).

const anuncio = (id: number, nombre: string, extra: Record<string, unknown> = {}): AnuncioE24 => anunciosDePagina(paginaE24([anuncioE24(id, "Propietario", nombre, extra)]))[0]!;
const bloqueo = (b: Partial<Bloqueado>): Bloqueado => ({ nombre: null, anunciante_e24_id: null, telefono: null, ...b });
const pasa = (a: AnuncioE24, ...bloqueados: Bloqueado[]) => esCandidato({ yaVistos: new Set(), bloqueados, precioMin: null, precioMax: null })(a);

describe("qué nombre alcanza para reconocer a alguien", () => {
  it("nombre y apellido, o una empresa", () => {
    for (const n of ["Luis Vargas", "LUIS  vargas", "Ana María Mora", "Inmobiliaria del Oeste", "RE/MAX Altitud", "Century 21", "Grupo Ejemplo S.A.", "Asesora de ventas"]) expect(nombreDistingue(n), n).toBe(true);
  });
  it("un nombre solo, una inicial, dos nombres de pila o algo genérico, no", () => {
    for (const n of ["Ana", "Ana M.", "Doña Ana", "Juan Carlos", "Ana María", "Familia Solano", "Dueño Directo", "Propietario", "Casa en venta", "Trato directo", "", "88881234"]) expect(nombreDistingue(n), n).toBe(false);
  });
});

describe("la búsqueda semanal con corredores conocidos", () => {
  it("bloquear a «Ana» no esconde a otra Ana", () => {
    expect(pasa(anuncio(1, "Ana"), bloqueo({ nombre: "Ana" }))).toBe(true);
  });

  it("con cuenta, compara solo por cuenta: otra persona con el mismo nombre sale", () => {
    const b = bloqueo({ nombre: "Luis Vargas", anunciante_e24_id: "u1" });
    expect(pasa(anuncio(1, "Otro Nombre"), b)).toBe(false);
    expect(pasa(anuncio(2, "Luis Vargas"), b)).toBe(true);
  });

  it("sin cuenta, por nombre y apellido o por empresa", () => {
    expect(pasa(anuncio(1, "luis vargas"), bloqueo({ nombre: "Luis Vargas" }))).toBe(false);
    const deEmpresa = anuncio(2, "Carlos", { user: { id: "u2", name: "Carlos", contact: { company: "Inmobiliaria del Oeste" } } });
    expect(deEmpresa.anunciante.empresa).toBe("Inmobiliaria del Oeste");
    expect(pasa(deEmpresa, bloqueo({ nombre: "Inmobiliaria del Oeste" }))).toBe(false);
  });

  it("por teléfono: lo encuentra en el texto del anuncio como sea que lo escriban", () => {
    const b = bloqueo({ nombre: "Ana", telefono: "+50688881234" });
    for (const t of ["Llamar al 8888-1234", "WhatsApp 8888 12 34.", "+506 8888.1234", "(506) 88881234", "50688881234", "tel:8 8 8 8 1 2 3 4"]) expect(pasa(anuncio(1, "Sofía", { description: t }), b), t).toBe(false);
    for (const t of ["Precio 188881234", "Llamar al 8888-1235", "Plano 88881234567", "Sin teléfono"]) expect(pasa(anuncio(1, "Sofía", { description: t }), b), t).toBe(true);
    expect(pasa(anuncio(1, "Sofía", { description: "Call +1 (305) 555-0199" }), bloqueo({ telefono: "+13055550199" }))).toBe(false);
  });

  it("de la lista guardada lee también el teléfono, y solo la de su corredor", async () => {
    const guardados = [
      { id: "b1", corredor_id: "yo", ...bloqueo({ telefono: "+50688881234" }) },
      { id: "b2", corredor_id: "otro", ...bloqueo({ nombre: "Luis Vargas" }) },
    ];
    const base = new BaseMemoria({ corredores_bloqueados: guardados }, "yo");
    const suyos = await bloqueados(base.backend as unknown as SupabaseClient, "yo");
    expect(pasa(anuncio(1, "Sofía", { description: "Llamar al 8888-1234" }), ...suyos)).toBe(false);
    expect(pasa(anuncio(2, "Luis Vargas"), ...suyos)).toBe(true);
  });
});

describe("qué se guarda al marcar «Es corredor»", () => {
  const d = (x: Partial<{ nombre: string | null; cuenta: string | null; telefono: string | null }>) => ({ nombre: null, cuenta: null, telefono: null, ...x });

  it("la cuenta, con su nombre y teléfono", () => {
    expect(bloqueoPara(d({ nombre: "Ana", cuenta: "u7", telefono: "+50688881234" }), [])).toEqual({
      fila: { nombre: "Ana", anunciante_e24_id: "u7", telefono: "+50688881234" },
      aviso: "Listo: lo que publique Ana ya no sale como dueño directo.",
    });
    expect(bloqueoPara(d({ cuenta: "u7" }), []).aviso).toBe("Listo: lo que publique esa cuenta ya no sale como dueño directo.");
  });

  it("si su teléfono ya es de otro conocido, agrega la cuenta sin repetir el teléfono", () => {
    expect(bloqueoPara(d({ cuenta: "u7", telefono: "+50688881234" }), [bloqueo({ telefono: "+50688881234" })]).fila).toEqual({ nombre: null, anunciante_e24_id: "u7", telefono: null });
  });

  it("lo que ya se conocía no se repite", () => {
    const aviso = "Ya estaba en Corredores conocidos: quité también este anuncio.";
    expect(bloqueoPara(d({ cuenta: "u7" }), [bloqueo({ anunciante_e24_id: "u7" })])).toEqual({ fila: null, aviso });
    expect(bloqueoPara(d({ nombre: "Luis Vargas" }), [bloqueo({ nombre: "LUIS vargas" })])).toEqual({ fila: null, aviso });
    expect(bloqueoPara(d({ nombre: "Ana", telefono: "+50688881234" }), [bloqueo({ telefono: "+50688881234" })])).toEqual({ fila: null, aviso });
    // El mismo nombre en una fila con cuenta es de otra persona: esa solo se reconoce por su cuenta.
    expect(bloqueoPara(d({ nombre: "Luis Vargas" }), [bloqueo({ nombre: "Luis Vargas", anunciante_e24_id: "u1" })]).fila).toMatchObject({ nombre: "Luis Vargas" });
  });
});
