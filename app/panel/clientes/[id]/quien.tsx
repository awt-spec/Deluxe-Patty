"use client";

import { NOMBRE_ETAPA } from "@/lib/crm/perfil";
import { IconoPersonas } from "../../iconos";
import { Enlace, Nota, Tarjeta } from "../../ui/piezas";
import type { Ficha } from "./armar";
import { useFicha } from "./contexto";

/** Dos fichas con el mismo nombre o el mismo correo suelen ser la misma persona escribiendo desde otro número. */
export function QuizasRepetido({ f }: { f: Pick<Ficha, "alias"> & { repetido: NonNullable<Ficha["repetido"]> } }) {
  const { abrir } = useFicha();
  const { repetido: r } = f;
  return (
    <Nota tono="ambar" Icono={IconoPersonas}>
      <p>
        Quizás {f.alias} está dos veces: hay otra ficha con {r.por === "correo" ? "el mismo correo" : "el mismo nombre"} y el número <span className="u-num">{r.telefono}</span>.
      </p>
      <div className="u-cliente-botones">
        <button type="button" className="u-boton" data-tamano="chico" onClick={() => abrir("unir")}>
          Unirlas
        </button>
        <Enlace href={`/panel/clientes/${r.id}`}>Ver la otra</Enlace>
      </div>
    </Nota>
  );
}

/** Si no cabe, se parte antes de la arroba y no a media palabra. */
const EnDosRenglones = ({ correo }: { correo: string }) => {
  const arroba = correo.lastIndexOf("@");
  return arroba > 0 ? <>{correo.slice(0, arroba)}<wbr />{correo.slice(arroba)}</> : correo;
};

/** Sus datos, completos: arriba el nombre o el correo pueden salir cortados. */
export function QuienEs({ f }: { f: Pick<Ficha, "nombre" | "telefono" | "telefonoBonito" | "email" | "etapa" | "enEtapa" | "interes" | "llego"> }) {
  const { abrir } = useFicha();
  const { llego } = f;
  const anotar = (que: string) => (
    <button type="button" className="u-enlace" onClick={() => abrir("datos")}>
      {que}
    </button>
  );
  const datos: { nombre: string; que: React.ReactNode; apoyo?: React.ReactNode }[] = [
    { nombre: "Nombre", que: f.nombre ?? anotar("Anotarlo") },
    { nombre: "Teléfono", que: <Enlace href={`tel:${f.telefono}`}>{f.telefonoBonito}</Enlace> },
    { nombre: "Correo", que: f.email ? <Enlace href={`mailto:${f.email}`}><EnDosRenglones correo={f.email} /></Enlace> : anotar("Anotarlo") },
    { nombre: "Llegó", que: llego.como, apoyo: <>El {llego.cuando}{llego.anuncio && <>, por el anuncio <Enlace href={`/panel/anuncios/${llego.anuncio.id}`}>{llego.anuncio.titulo}</Enlace></>}</> },
    { nombre: "Etapa", que: NOMBRE_ETAPA[f.etapa], apoyo: `Desde ${f.enEtapa}` },
    ...(f.interes ? [{ nombre: "Interés", que: f.interes.nombre, apoyo: f.interes.razones.join(" · ") }] : []),
  ];
  return (
    <Tarjeta
      titulo="Quién es"
      sinRelleno
      accion={
        <button type="button" className="u-enlace" onClick={() => abrir("datos")}>
          Corregir
        </button>
      }
    >
      <dl className="u-cliente-quien">
        {datos.map((d) => (
          <div key={d.nombre} className="u-cliente-quien-dato">
            <dt className="u-dato-nombre">{d.nombre}</dt>
            <dd className="u-cliente-quien-que">
              {d.que}
              {d.apoyo && <small className="u-cliente-abajo">{d.apoyo}</small>}
            </dd>
          </div>
        ))}
      </dl>
    </Tarjeta>
  );
}
