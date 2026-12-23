import { Enlace, Tarjeta } from "../../ui/piezas";
import type { Ficha } from "./armar";

/** Lo que hay que tener presente antes de marcar, en cuatro renglones. Solo en el teléfono: en la computadora todo eso ya está a la vista. */
export function AntesDeLlamar({ f }: { f: Pick<Ficha, "dijo" | "quiere" | "enJuego" | "recuerda"> }) {
  const renglones: { nombre: string; que: React.ReactNode }[] = [
    ...(f.dijo ? [{ nombre: "Dijo", que: <><Enlace href={f.dijo.href}>{f.dijo.texto}</Enlace> <span className="u-suave">{f.dijo.cuando}</span></> }] : []),
    ...(f.quiere ? [{ nombre: "Quiere", que: f.quiere }] : []),
    ...(f.enJuego ? [{ nombre: "En juego", que: f.enJuego }] : []),
    ...(f.recuerda ? [{ nombre: "Recuerda", que: <>{f.recuerda.texto}{f.recuerda.segun && <span className="u-suave"> {f.recuerda.segun}</span>}</> }] : []),
  ];
  if (renglones.length === 0) return null;
  return (
    <Tarjeta titulo="Antes de llamar" className="u-solo-tel">
      <dl className="u-cliente-antes">
        {renglones.map((r) => (
          <div key={r.nombre} className="u-cliente-antes-renglon">
            <dt className="u-dato-nombre">{r.nombre}</dt>
            <dd className="u-cliente-antes-que">{r.que}</dd>
          </div>
        ))}
      </dl>
    </Tarjeta>
  );
}
