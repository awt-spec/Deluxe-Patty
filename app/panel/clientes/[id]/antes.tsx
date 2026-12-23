import { Tarjeta } from "../../ui/piezas";
import type { Ficha } from "./armar";
import { sinPuntoSuelto } from "./reglas/palabras";

/** Lo que hay que tener presente antes de marcar, en cuatro renglones. Solo en el teléfono: en la computadora todo eso ya está a la vista. */
export function AntesDeLlamar({ f }: { f: Pick<Ficha, "dijo" | "quiere" | "enJuego" | "recuerda"> }) {
  const renglones = [
    { nombre: "Dijo", que: f.dijo?.texto, apoyo: f.dijo?.cuando },
    { nombre: "Quiere", que: f.quiere },
    { nombre: "En juego", que: f.enJuego },
    { nombre: "Recuerda", que: f.recuerda?.texto, apoyo: f.recuerda?.segun },
  ].filter((r) => r.que);
  if (renglones.length === 0) return null;
  return (
    <Tarjeta titulo="Antes de llamar" className="u-solo-tel">
      <dl className="u-cliente-antes">
        {renglones.map((r) => (
          <div key={r.nombre} className="u-cliente-antes-renglon">
            {/* "Dijo hace 19 min": el número y su medida, en el mismo renglón. */}
            <dt className="u-dato-nombre">{r.apoyo ? `${r.nombre} ${r.apoyo.replace(/(\d) /u, "$1\u00a0")}` : r.nombre}</dt>
            <dd className="u-cliente-antes-que">{r.que && sinPuntoSuelto(r.que)}</dd>
          </div>
        ))}
      </dl>
    </Tarjeta>
  );
}
