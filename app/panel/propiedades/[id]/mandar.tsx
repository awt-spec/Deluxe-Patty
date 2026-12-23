"use client";

import { useMemo, useRef, useState } from "react";
import { mensajeConEnlace, textoConFicha, TOPE_PIE } from "@/lib/crm/casa-ficha";
import { NOMBRE_ETAPA, telefonoBonito, type Etapa } from "@/lib/crm/perfil";
import type { YaConoce } from "@/lib/crm/propuestas";
import { aQuien } from "@/lib/panel/chat-reglas";
import { LIMITES } from "@/lib/panel/texto-libre";
import { BotonEnviar } from "../../boton-enviar";
import { BotonAccion } from "../../conversaciones/boton-accion";
import { EnlaceWhatsApp } from "../../conversaciones/enlace-whatsapp";
import { IconoPersonas, IconoReloj } from "../../iconos";
import { deshacerPropuesta, enviarCasa, propuestaMandada } from "../../propuestas-acciones";
import { CampoArea, CampoFichas } from "../../ui/campos";
import { Dialogo } from "../../ui/dialogo";
import { CampoElegir, type OpcionElegir } from "../../ui/elegir";
import { Formulario } from "../../ui/formulario";
import { BotonEnlace, Chip, FotoRedonda, Nota, Vacio } from "../../ui/piezas";
import { mandarFichaOEnlace } from "./acciones";
import { useFicha } from "./contexto";
import type { ClienteParaMandar, ParaMandarCasa } from "./para-mandar/route";

// Mandarle esta casa a un cliente: a quién, cómo (fotos y datos, ficha en PDF o enlace) y con qué texto. Con más de un día sin que
// escriba, WhatsApp no deja mandarla desde aquí: se abre el de ella con el texto puesto y después se le pregunta si la mandó.

export type Forma = "fotos" | "ficha" | "enlace";

const YA: Record<YaConoce, string> = {
  interes: "Ya preguntó por ella",
  visita: "Ya la visitó o la tiene agendada",
  propuesta: "Ya se la mandaste",
  no: "Quedó descartada antes",
};
const GRUPOS = ["Les puede servir", "Ya la conocen", "Los demás"] as const;
const grupoDe = (c: ClienteParaMandar): number => (c.ya ? 1 : c.leSirve ? 0 : 2);

/** Primero a quien le puede servir y no la conoce; entre esos, por cuántas cosas calzan. */
const enOrden = (clientes: ClienteParaMandar[]) => [...clientes].sort((a, b) => grupoDe(a) - grupoDe(b) || b.porque.length - a.porque.length || aQuien(a).localeCompare(aQuien(b), "es"));

const nombreDe = (c: ClienteParaMandar) => c.nombre?.trim() || telefonoBonito(c.telefono);
const comoVa = (c: ClienteParaMandar) => [NOMBRE_ETAPA[c.etapa as Etapa], c.ya && YA[c.ya]].filter(Boolean).join(" · ");
const opcionDe = (c: ClienteParaMandar): OpcionElegir => ({
  valor: c.id,
  nombre: nombreDe(c),
  detalle: comoVa(c),
  buscar: `${c.telefono} ${telefonoBonito(c.telefono)}`,
  grupo: GRUPOS[grupoDe(c)],
});

interface Props extends ParaMandarCasa {
  /** A quién se tocó «Mandársela». */
  cliente: string | null;
  forma: Forma;
  alCerrar: () => void;
}

export function Mandarsela({ abierto, ...resto }: Props & { abierto: boolean }) {
  return (
    <Dialogo abierto={abierto} alCerrar={resto.alCerrar} titulo="Mandársela a un cliente" ancho="grande">
      {resto.clientes.length === 0 ? (
        <Vacio
          Icono={IconoPersonas}
          titulo="Todavía no tienes clientes"
          accion={
            <BotonEnlace href="/panel/clientes" tipo="suave">
              Agregar un cliente
            </BotonEnlace>
          }
        >
          Aquí salen los que te escriben y los que agregas en Clientes.
        </Vacio>
      ) : (
        <Mandar {...resto} />
      )}
    </Dialogo>
  );
}

function Mandar({ fotos, clientes, cliente, forma: conQue, alCerrar }: Props) {
  const { f, abrir } = useFicha();
  const oculto = useRef<HTMLInputElement>(null);
  const [envio] = useState(() => crypto.randomUUID());
  const [cual, setCual] = useState(cliente ?? "");
  const [forma, setForma] = useState<Forma>(conQue);
  /** A quién se le abrió WhatsApp: falta saber si se la mandó. */
  const [abrio, setAbrio] = useState<string | null>(null);
  const [ordenados] = useState(() => enOrden(clientes));
  const opciones = useMemo(() => ordenados.map(opcionDe), [ordenados]);
  const elegido = clientes.find((c) => c.id === cual) ?? null;
  const persona = elegido && aQuien(elegido);
  const mandar = (g: FormData) => {
    // «Mandar la casa» repite el primer intento: si mientras tanto cambió algo, sale lo que está a la vista.
    const ahora = oculto.current?.form ? new FormData(oculto.current.form) : g;
    if (g.get("seguro")) ahora.set("seguro", "si");
    return forma === "fotos" ? enviarCasa(ahora) : mandarFichaOEnlace(ahora);
  };
  const preguntar = !!elegido && abrio === elegido.id;
  const elegir = (id: string) => {
    setCual(id);
    // El botón que se tocó ya no está: se sigue en lo que toca ahora.
    requestAnimationFrame(() => oculto.current?.form?.querySelector<HTMLInputElement>('input[name="forma"]:checked')?.focus());
  };
  return (
    <Formulario accion={mandar} alListo={alCerrar} className={elegido ? "u-casa-mandar" : "u-casa-mandar u-casa-mandar-quien"} etiqueta="Mandársela a un cliente">
      <input ref={oculto} type="hidden" name="envio" value={envio} />
      <input type="hidden" name="casa" value={f.id} />
      <CampoElegir nombre="contacto" etiqueta="Cliente" valor={cual} opciones={opciones} marcador="Busca por nombre o teléfono" sinResultados="No tienes un cliente así." alCambiar={setCual} />
      {!elegido && <Sugeridos clientes={ordenados} alElegir={elegir} />}
      {elegido && (
        <>
          {(elegido.porque.length > 0 || elegido.ya) && (
            <div className="u-casa-porque">
              {elegido.porque.map((p) => (
                <Chip key={p} tono={p.startsWith("Se pasa") ? "ambar" : "verde"}>
                  {p}
                </Chip>
              ))}
              {elegido.ya && <Chip tono="ambar">{YA[elegido.ya]}</Chip>}
            </div>
          )}
          <CampoFichas
            nombre="forma"
            etiqueta="¿Cómo se la mandas?"
            opciones={[{ valor: "fotos", nombre: fotos > 0 ? "Fotos y datos" : "Los datos" }, { valor: "ficha", nombre: "Ficha en PDF" }, ...(f.enE24 ? [{ valor: "enlace", nombre: "Enlace del anuncio" }] : [])]}
            valor={forma}
            alCambiar={(v) => setForma(v as Forma)}
          />
          {!elegido.ventana.abierta && (
            <Nota tono="ambar" Icono={IconoReloj}>
              {elegido.ventana.dice}
            </Nota>
          )}
          <CampoArea
            // Cada cliente y cada forma traen su mensaje.
            key={`${elegido.id}-${forma}`}
            nombre="texto"
            etiqueta={`Lo que le llega a ${persona}`}
            valor={textoPara(elegido, forma)}
            renglones={forma === "ficha" ? 3 : 8}
            maximo={forma === "ficha" ? TOPE_PIE : LIMITES.mensajeCliente}
            ayuda={comoLlega(forma, fotos, elegido.ventana.abierta, f.fotos.length > 0)}
          />
        </>
      )}
      {preguntar && (
        <Nota tono="verde" rol="status">
          <span className="u-casa-pregunta">
            <span className="u-casa-pregunta-texto">¿Se la mandaste a {persona}?</span>
            <BotonAccion accion={propuestaMandada} datos={{ contacto: elegido.id, casa: f.id }} alDeshacer={deshacerPropuesta} alListo={alCerrar} tipo="primario" chico pendiente="Anotando…">
              Sí, ya se la mandé
            </BotonAccion>
            <button type="button" className="u-boton" data-tamano="chico" onClick={() => setAbrio(null)}>
              Todavía no
            </button>
          </span>
        </Nota>
      )}
      <div className="u-dialogo-botones">
        <button type="button" className="u-boton" onClick={alCerrar}>
          {preguntar ? "Cerrar" : "Cancelar"}
        </button>
        {!elegido || elegido.ventana.abierta ? (
          <BotonEnviar tipo="primario" texto="Mandársela" pendiente={forma === "ficha" ? "Armando y mandando…" : "Mandando…"} ariaLabel={persona ? `Mandársela a ${persona}` : undefined} />
        ) : (
          <>
            {forma === "ficha" && (
              <button type="button" className="u-boton" onClick={() => abrir("pdf")}>
                Descargar la ficha
              </button>
            )}
            <EnlaceWhatsApp telefono={elegido.telefono} className="u-boton u-casa-principal" alAbrir={() => setAbrio(elegido.id)}>
              Abrir WhatsApp
            </EnlaceWhatsApp>
          </>
        )}
      </div>
    </Formulario>
  );

  function textoPara(c: ClienteParaMandar, como: Forma): string {
    if (como === "ficha") return textoConFicha(c.nombre, f.casa.titulo, f.nombreContacto, c.ventana.abierta);
    return como === "enlace" && f.enE24 ? mensajeConEnlace(c.mensaje, f.enE24) : c.mensaje;
  }
}

const SUGERIDOS = 4;

/** Con nadie elegido, a quién conviene mandársela: a la vista y de un toque. Quien la conoce entra si sobra sitio. */
function Sugeridos({ clientes, alElegir }: { clientes: ClienteParaMandar[]; alElegir: (id: string) => void }) {
  const primeros = clientes.filter((c) => c.etapa !== "perdido" && c.etapa !== "cerrado" && c.ya !== "no" && grupoDe(c) < 2).slice(0, SUGERIDOS);
  if (primeros.length === 0) return <p className="u-suave">Elige a quién y aquí sale el mensaje, para que lo revises antes de mandarlo.</p>;
  return (
    <div className="u-casa-sugeridos">
      {[0, 1].map((grupo) => {
        const suyos = primeros.filter((c) => grupoDe(c) === grupo);
        return (
          suyos.length > 0 && (
            <div key={grupo} role="group" aria-label={GRUPOS[grupo]}>
              <p className="u-campo-nombre">{GRUPOS[grupo]}</p>
              {suyos.map((c) => (
                <button key={c.id} type="button" className="u-casa-sugerido" onClick={() => alElegir(c.id)}>
                  <FotoRedonda nombre={c.nombre} telefono={c.telefono} tamano="chico" />
                  <span className="u-casa-sugerido-texto">
                    <span className="u-casa-sugerido-nombre">{nombreDe(c)}</span>
                    <span className="u-suave">{(!c.ya && c.porque.join(" · ")) || comoVa(c)}</span>
                  </span>
                </button>
              ))}
            </div>
          )
        );
      })}
    </div>
  );
}

function comoLlega(forma: Forma, fotos: number, abierta: boolean, tieneFotos: boolean): string {
  if (!abierta) return forma === "ficha" ? "WhatsApp se abre con el texto puesto. La ficha la descargas aquí y la adjuntas allá." : `WhatsApp se abre con el texto puesto.${forma === "fotos" && fotos > 0 ? " Las fotos las agregas allá." : ""}`;
  if (forma === "ficha") return "Le llega la ficha en PDF, con tu marca, y este texto debajo.";
  if (forma === "enlace") return "Le llega el mensaje con el enlace del anuncio en Encuentra24.";
  // Solo salen las del almacén de ella: si no hay ninguna de esas, no es que la casa no tenga.
  if (fotos === 0) return `${tieneFotos ? "Las fotos de esta casa no se pueden mandar desde aquí" : "Esta casa no tiene fotos"}: le llega el texto con botones para pedir verla.`;
  return `Le llega con ${fotos === 1 ? "su foto" : `${fotos} fotos`} y botones para pedir verla.`;
}
