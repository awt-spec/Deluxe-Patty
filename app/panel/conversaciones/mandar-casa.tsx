"use client";

import { useRef, useState } from "react";
import type { CasaParaMandar, YaConoce } from "@/lib/crm/propuestas";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import { textoBanos, precio } from "@/lib/formato";
import { aQuien, type Persona, type VentanaChat } from "@/lib/panel/chat-reglas";
import { LIMITES } from "@/lib/panel/texto-libre";
import { BotonEnviar } from "../boton-enviar";
import { IconoCasa, IconoReloj } from "../iconos";
import { deshacerPropuesta, enviarCasa, propuestaMandada } from "../propuestas-acciones";
import { useDudaLeida } from "../revisar/envio";
import { CampoArea } from "../ui/campos";
import { Dialogo } from "../ui/dialogo";
import { CampoElegir, type OpcionElegir } from "../ui/elegir";
import { Formulario } from "../ui/formulario";
import { BotonEnlace, Chip, Nota, Vacio } from "../ui/piezas";
import { BotonAccion } from "./boton-accion";
import { EnlaceWhatsApp } from "./enlace-whatsapp";
import "./chats.css";

// Mandarle una casa a un cliente, desde su chat o desde su ficha: se elige, se revisa el mensaje y se toca. Con más de un día sin que
// escriba, WhatsApp no deja mandarla desde aquí: se abre el de ella con el texto puesto y después se le pregunta si la mandó.

const YA: Record<YaConoce, string> = {
  interes: "Ya preguntó por ella",
  visita: "Ya la visitó o la tiene agendada",
  propuesta: "Ya se la mandaste",
  no: "Quedó descartada antes",
};

const cuartos = (n: number) => (n === 1 ? "1 cuarto" : `${n} cuartos`);
const datosDe = ({ casa }: CasaParaMandar) =>
  [casa.precio !== null && precio(casa.precio, casa.moneda), casa.zona ?? casa.canton, casa.habitaciones && cuartos(casa.habitaciones), casa.banos && textoBanos(casa.banos)].filter(Boolean).join(" · ");

/** Para elegir de sus casas: primero las que le sirven y no conoce, como vienen de `casasParaMandar`. */
export function opcionesDeCasas(casas: CasaParaMandar[]): OpcionElegir[] {
  // Si ninguna le sirve, son todas: «Las demás» no diría de cuáles.
  const demas = casas.some((c) => c.leSirve) ? "Las demás" : undefined;
  return casas.map((c) => ({
    valor: c.casa.id,
    nombre: c.casa.titulo,
    detalle: [datosDe(c), c.ya && YA[c.ya]].filter(Boolean).join(" · "),
    foto: c.casa.foto,
    buscar: `${c.casa.codigo} ${c.casa.zona ?? ""} ${c.casa.canton ?? ""} ${c.casa.tipo}`,
    grupo: !c.leSirve ? demas : c.ya ? "Le sirven y ya las conoce" : "Le sirven",
  }));
}

const comoLeLlega = (fotos: number) => (fotos === 0 ? "Esta casa no tiene fotos: le llega el texto con botones para pedir verla." : `Le llega con ${fotos === 1 ? "su foto" : `${fotos} fotos`} y botones para pedir verla.`);

interface Props {
  /** De `casasParaMandar`. null: no se pudieron leer. */
  casas: CasaParaMandar[] | null;
  cliente: Persona & { id: string };
  /** Si WhatsApp deja escribirle desde aquí, y por qué no. */
  ventana: Pick<VentanaChat, "abierta" | "dice">;
  /** La que ya se eligió («Mandársela»). */
  casa?: string | null;
  /** El chat por el que sale. Sin él, sale por el que el cliente tenga abierto. */
  conversacion?: string;
  /** Salió, o ella dijo que ya la mandó. */
  alMandar?: () => void;
}

function Forma({ casas, cliente, ventana, casa, conversacion, alMandar, alCerrar }: Omit<Props, "casas"> & { casas: CasaParaMandar[]; alCerrar: () => void }) {
  const oculto = useRef<HTMLInputElement>(null);
  const [envio] = useState(() => crypto.randomUUID());
  const [cual, setCual] = useState(casa ?? "");
  /** La casa con la que se abrió WhatsApp: falta saber si se la mandó. */
  const [abrio, setAbrio] = useState<string | null>(null);
  const elegida = casas.find((c) => c.casa.id === cual) ?? null;
  const persona = aQuien(cliente);
  const listo = () => {
    alCerrar();
    alMandar?.();
  };
  const mandar = useDudaLeida((f) => {
    // «Mandar la casa» repite el primer intento: si mientras tanto cambió la casa o el texto, sale lo que está a la vista.
    const ahora = oculto.current?.form ? new FormData(oculto.current.form) : f;
    if (f.get("seguro")) ahora.set("seguro", "si");
    return enviarCasa(ahora);
  });
  const preguntar = !!elegida && abrio === elegida.casa.id;
  return (
    <Formulario accion={mandar} alListo={listo} className="u-chat-forma" etiqueta={`Mandarle una casa a ${persona}`}>
      <input ref={oculto} type="hidden" name="envio" value={envio} />
      {conversacion ? <input type="hidden" name="conversacion" value={conversacion} /> : <input type="hidden" name="contacto" value={cliente.id} />}
      <CampoElegir nombre="casa" etiqueta="Casa" valor={casa ?? ""} opciones={opcionesDeCasas(casas)} marcador="Busca por nombre, zona o código" sinResultados="No tienes una casa activa así." alCambiar={setCual} />
      {elegida && (
        <>
          <div className="u-chat-casa-porque">
            {elegida.porque.map((p) => (
              <Chip key={p} tono={p.startsWith("Se pasa") ? "ambar" : "verde"}>
                {p}
              </Chip>
            ))}
            {elegida.ya && <Chip tono="ambar">{YA[elegida.ya]}</Chip>}
          </div>
          {!ventana.abierta && (
            <Nota tono="ambar" Icono={IconoReloj}>
              {sinPartirHora(ventana.dice)}
            </Nota>
          )}
          <CampoArea
            // Cada casa trae su mensaje.
            key={elegida.casa.id}
            nombre="texto"
            etiqueta={`Lo que le llega a ${persona}`}
            valor={elegida.mensaje}
            renglones={7}
            maximo={LIMITES.mensajeCliente}
            ayuda={ventana.abierta ? comoLeLlega(elegida.fotos) : elegida.fotos > 0 ? "WhatsApp se abre con el texto puesto. Las fotos las agregas allá." : "WhatsApp se abre con el texto puesto."}
          />
        </>
      )}
      {preguntar && (
        <Nota tono="verde" rol="status">
          <span className="u-chat-pregunta">
            <span className="u-chat-pregunta-texto">¿Se la mandaste a {persona}?</span>
            <BotonAccion accion={propuestaMandada} datos={{ contacto: cliente.id, casa: elegida.casa.id }} alDeshacer={deshacerPropuesta} alListo={listo} tipo="primario" chico pendiente="Anotando…">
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
        {ventana.abierta ? (
          <BotonEnviar tipo="primario" texto="Mandársela" pendiente="Mandando…" ariaLabel={`Mandársela a ${persona}`} />
        ) : (
          elegida && (
            <EnlaceWhatsApp telefono={cliente.telefono} className="u-boton u-chat-abrir-wa" alAbrir={() => setAbrio(elegida.casa.id)}>
              Abrir WhatsApp
            </EnlaceWhatsApp>
          )
        )}
      </div>
    </Formulario>
  );
}

export function MandarCasa({ abierto, alCerrar, casas, ...resto }: Props & { abierto: boolean; alCerrar: () => void }) {
  return (
    <Dialogo abierto={abierto} alCerrar={alCerrar} titulo={`Mandarle una casa a ${aQuien(resto.cliente)}`} ancho="grande">
      {casas === null ? (
        <Vacio Icono={IconoCasa} titulo="No se pudieron leer tus casas">
          Cierra esta ventana y vuelve a intentarlo.
        </Vacio>
      ) : casas.length === 0 ? (
        <Vacio
          Icono={IconoCasa}
          titulo="No tienes casas activas"
          accion={
            <BotonEnlace href="/panel/propiedades/nueva" tipo="suave">
              Agregar una casa
            </BotonEnlace>
          }
        >
          Aquí salen las que tengas activas en Mis casas.
        </Vacio>
      ) : (
        <Forma {...resto} casas={casas} alCerrar={alCerrar} />
      )}
    </Dialogo>
  );
}
