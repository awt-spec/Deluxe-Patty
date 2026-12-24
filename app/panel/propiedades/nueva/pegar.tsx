"use client";

import { useRef, useState } from "react";
import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";
import { MAX_PEGADO, anotarPegado, corregir, esDeEncuentra24, soloEnlace } from "@/lib/propiedades/contar-casa";
import { sinConexion, useBorradorTexto } from "../../conservar-borrador";
import { IconoAlerta, IconoInfo } from "../../iconos";
import { CampoFichas } from "../../ui/campos";
import { Enlace, Nota } from "../../ui/piezas";
import { leerTextoPegado, type ComoSeEntendio } from "./acciones";
import { leerAlta, type CambiarAlta } from "./en-curso";
import { useLoYaEscrito } from "./ya-escrito";

const MODOS = [
  { valor: "mejorar", nombre: "Mejorar la redacción" },
  { valor: "tal_cual", nombre: "Dejarlo tal cual" },
];

/** Pegar el texto de un anuncio, un mensaje o un correo: de ahí salen los datos y la descripción, y se sigue en la conversación. */
export function Pegar({ corredorId, cambiar, demo, alLeer }: { corredorId: string; cambiar: CambiarAlta; demo: boolean; /** Ya está en la ficha: se sigue contando lo que falte. `como`: quién lo leyó, si había algo que leer. */ alLeer: (como?: ComoSeEntendio) => void }) {
  const [texto, setTexto] = useState("");
  const [modo, setModo] = useState("mejorar");
  const [leyendo, setLeyendo] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const caja = useRef<HTMLTextAreaElement>(null);
  useBorradorTexto("casa-pegada", texto, setTexto);
  useLoYaEscrito(caja, setTexto);
  const enlace = soloEnlace(texto);

  const leer = async () => {
    if (leyendo || !texto.trim()) return;
    if (sinConexion()) return setFalla(mensajeDeFalla("sin-conexion", "leer"));
    setLeyendo(true);
    setFalla(null);
    try {
      const r = await leerTextoPegado({ texto, modo, casa: leerAlta(corredorId).casa });
      if (!r.ok) return setFalla(r.motivo);
      cambiar((a) => anotarPegado(a, r.ficha, { talCual: modo === "tal_cual", duda: r.duda }));
      setTexto("");
      alLeer(r.como);
    } catch (e) {
      setFalla(mensajeDeFalla(clasificarFalla(e, { enLinea: navigator.onLine }), "leer"));
    } finally {
      setLeyendo(false);
    }
  };

  return (
    <form
      className="u-tarjeta u-casanueva-pegar"
      aria-label="Pegar el texto de la casa"
      onSubmit={(e) => {
        e.preventDefault();
        void leer();
      }}
    >
      <div className="u-campo">
        <label className="u-campo-nombre" htmlFor="casa-pegada">
          El texto de la casa
        </label>
        <textarea
          ref={caja}
          id="casa-pegada"
          className="u-entrada u-casanueva-texto"
          rows={10}
          value={texto}
          maxLength={MAX_PEGADO}
          placeholder="Pega aquí el anuncio, el mensaje o el correo con los datos de la casa"
          aria-describedby="casa-pegada-ayuda"
          onChange={(e) => {
            setTexto(e.target.value);
            setFalla(null);
          }}
          data-patty="casa-nueva-pegar"
        />
        <p className="u-campo-ayuda" id="casa-pegada-ayuda">
          {texto.length >= MAX_PEGADO ? "Hasta aquí cabe: lo que sigue quedó por fuera." : "De ahí salen los datos y la descripción. Lo que falte te lo pregunto."}
        </p>
      </div>
      {enlace ? (
        <Nota tono="azul" Icono={IconoInfo} rol="status">
          {esDeEncuentra24(enlace) ? (
            <div className="u-casanueva-nota">
              <p className="u-casanueva-dice">Ese anuncio no lo puedo abrir desde aquí. En tu computadora, ábrelo y toca «Leer este anuncio» en la extensión: llega con sus fotos. O pega aquí su texto.</p>
              <p className="u-casanueva-nota-botones">
                <Enlace href="/panel/duenos/extension">Ver la extensión</Enlace>
                <button
                  type="button"
                  className="u-boton"
                  data-tamano="chico"
                  onClick={() => {
                    cambiar((a) => corregir(a, { url_e24: enlace }));
                    setTexto("");
                    alLeer();
                  }}
                >
                  Guardar el enlace y contarla
                </button>
              </p>
            </div>
          ) : (
            "Los enlaces no los puedo abrir desde aquí. Abre la página, copia el texto de la casa y pégalo."
          )}
        </Nota>
      ) : (
        <>
          <CampoFichas nombre="modo" etiqueta="La descripción" opciones={MODOS} valor="mejorar" alCambiar={setModo} ayuda={demo ? "En la demostración queda tu texto como está: no se usa la IA." : undefined} />
          {falla && (
            <Nota tono="rojo" Icono={IconoAlerta} rol="alert">
              {falla}
            </Nota>
          )}
          <div className="u-campos-pie">
            <button type="submit" className="u-boton" data-tipo="primario" disabled={leyendo || !texto.trim()} aria-busy={leyendo}>
              {leyendo ? "Leyendo…" : "Leer el texto"}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
