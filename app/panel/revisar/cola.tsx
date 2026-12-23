"use client";

import { telefonoBonito } from "@/lib/crm/perfil";
import { haceRato } from "@/lib/panel/atencion-reglas";
import { citar } from "@/lib/panel/chat-reglas";
import type { Tarjeta as Espera } from "@/lib/panel/pendientes";
import { hechosDe } from "@/lib/panel/revisar-reglas";
import { FotoRedonda, Numero, type Tono } from "../ui/piezas";

// Quiénes esperan, en el orden en que conviene atenderlos: a la izquierda en la computadora y en una hoja en el teléfono.

const GRUPOS: { tipo: Espera["tipo"]; nombre: string; tono: Tono }[] = [
  { tipo: "hablar", nombre: "Quieren hablar contigo", tono: "rojo" },
  { tipo: "respuesta", nombre: "Respuestas listas", tono: "ambar" },
];

export function Cola({
  tarjetas,
  elegida,
  repetidos,
  total,
  ahora,
  zona,
  alElegir,
}: {
  tarjetas: Espera[];
  elegida: string | null;
  /** Quienes se llaman igual que otro cliente: su teléfono va a la vista. */
  repetidos: string[];
  total: number;
  ahora: Date;
  zona: string;
  alElegir: (id: string) => void;
}) {
  return (
    <>
      {GRUPOS.map((g) => {
        const suyas = tarjetas.filter((t) => t.tipo === g.tipo);
        return (
          suyas.length > 0 && (
            <section key={g.tipo} aria-label={g.nombre}>
              <h2 className="u-revisar-cola-grupo">
                {g.nombre} <Numero tono={g.tono}>{suyas.length}</Numero>
              </h2>
              <ul className="u-lista">
                {suyas.map((t) => {
                  const [hecho] = hechosDe(t, zona);
                  return (
                    <li key={t.id} className="u-lista-item">
                      <button type="button" className="u-fila u-revisar-espera" aria-current={t.id === elegida ? "true" : undefined} onClick={() => alElegir(t.id)}>
                        <FotoRedonda nombre={t.cliente.nombre} telefono={t.cliente.telefono} />
                        <span className="u-fila-texto">
                          <span className="u-revisar-espera-renglon">
                            <span className="u-fila-titulo">{t.cliente.nombre ?? telefonoBonito(t.cliente.telefono)}</span>
                            <span className="u-revisar-espera-cuando">{haceRato(t.desde, ahora, zona)}</span>
                          </span>
                          {repetidos.includes(t.cliente.id) && <span className="u-fila-detalle">{telefonoBonito(t.cliente.telefono)}</span>}
                          {t.dijo && <span className="u-revisar-espera-dijo">{citar(t.dijo, 140)}</span>}
                          {hecho && <span className="u-revisar-espera-hecho">{hecho}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )
        );
      })}
      {total > tarjetas.length && <p className="u-revisar-cola-resto">Hay {total - tarjetas.length} más: salen al resolver estas.</p>}
    </>
  );
}
