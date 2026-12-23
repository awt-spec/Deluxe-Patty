"use client";

import { IconoPersonas } from "../../iconos";
import { Dato, Datos, Enlace, Nota, Tarjeta } from "../../ui/piezas";
import { NOMBRE_ETAPA } from "@/lib/crm/perfil";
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

export function QuienEs({ f }: { f: Pick<Ficha, "nombre" | "telefono" | "telefonoBonito" | "email" | "etapa" | "enEtapa" | "interes" | "llego"> }) {
  const { abrir } = useFicha();
  return (
    <Tarjeta
      titulo="Quién es"
      accion={
        <button type="button" className="u-enlace" onClick={() => abrir("datos")}>
          Corregir
        </button>
      }
    >
      <Datos columnas={1}>
        <Dato nombre="Nombre">{f.nombre ?? <Falta />}</Dato>
        <Dato nombre="Teléfono">
          <Enlace href={`tel:${f.telefono}`}>{f.telefonoBonito}</Enlace>
        </Dato>
        <Dato nombre="Correo">
          {f.email ? (
            <Enlace href={`mailto:${f.email}`}>{f.email}</Enlace>
          ) : (
            <button type="button" className="u-enlace" onClick={() => abrir("datos")}>
              Anotar su correo
            </button>
          )}
        </Dato>
        <Dato nombre="De dónde llegó">
          {f.llego.frase} el {f.llego.cuando}
          {f.llego.anuncio && (
            <small className="u-cliente-abajo">
              Por el anuncio <Enlace href={`/panel/anuncios/${f.llego.anuncio.id}`}>{f.llego.anuncio.titulo}</Enlace>
            </small>
          )}
        </Dato>
        <Dato nombre="Etapa">
          {NOMBRE_ETAPA[f.etapa]}, desde {f.enEtapa}
        </Dato>
        {f.interes && (
          <Dato nombre="Interés">
            {f.interes.nombre}
            <small className="u-cliente-abajo">{f.interes.razones.join(" · ")}</small>
          </Dato>
        )}
      </Datos>
    </Tarjeta>
  );
}

const Falta = () => <span className="u-suave">No lo sabes todavía</span>;
