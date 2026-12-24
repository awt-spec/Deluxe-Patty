import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { activa } from "@/lib/agenda/estado-visita";
import { duracionTexto, horaCorta } from "@/lib/agenda/formato";
import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import { diaDe, tituloDeDia } from "@/lib/panel/agenda-vista";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { nuevoEnvio } from "@/lib/panel/una-vez";
import { horasParaElegirDe } from "@/lib/panel/visita-datos";
import { comoAvisar, enTitulo, primerNombre } from "@/lib/panel/visita-reglas";
import { IconoAgenda } from "../../../../iconos";
import { BotonEnlace, Cabecera, Pagina, Tarjeta, Vacio } from "../../../../ui/piezas";
import { claveDeHoras } from "../../duraciones";
import { pestanaDe, visitaDe } from "../../leer";
import "../../agendar.css";
import { Mover } from "./mover";

// Mover una visita: con quién y qué casa no cambian; se elige la hora nueva, se ve cómo queda ese día y qué le llega al cliente.

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: await pestanaDe((await params).id, "Mover la visita de") };
}

export default async function MoverVisita({ params }: Props) {
  const leida = await visitaDe((await params).id);
  if (!leida) notFound();
  const { visita: v, ahora } = leida;
  const { corredor } = await sesionConCorredor();
  const zona = corredor.zona_horaria;
  const [inicio, fin] = [new Date(v.inicio), new Date(v.fin)];
  const minutos = Math.round((fin.getTime() - inicio.getTime()) / 60_000);
  const hoy = fechaIso(fechaLocal(ahora, zona));
  const quien = primerNombre(v.cliente);
  const dia = tituloDeDia(diaDe(inicio, zona), hoy, zona);
  const estaba = sinPartirHora(`${dia.charAt(0).toLowerCase()}${dia.slice(1)}, de ${horaCorta(inicio, zona)} a ${horaCorta(fin, zona)}`);
  const suVisita = `/panel/agenda/visita/${v.id}`;
  const cabecera = (
    <Cabecera
      migas={[{ texto: "Agenda", href: "/panel/agenda" }, { texto: `Visita con ${quien}`, href: suVisita }, { texto: "Mover" }]}
      titulo={`Mover la visita de ${enTitulo(v.cliente)}`}
      apoyo={[`Estaba para: ${estaba} (${duracionTexto(minutos)})`, v.casa?.titulo].filter(Boolean).join(" · ")}
    />
  );
  if (!activa(v.estado))
    return (
      <Pagina className="u-visita-agendar">
        {cabecera}
        <Tarjeta>
          <Vacio
            Icono={IconoAgenda}
            titulo={v.estado === "cancelada" ? "Esa visita está cancelada" : "Esa visita ya tiene resultado"}
            accion={
              <BotonEnlace href={`/panel/agenda/nueva?cliente=${v.cliente.id}${v.casa ? `&casa=${v.casa.id}` : ""}`} tipo="primario">
                Agendar otra con {quien}
              </BotonEnlace>
            }
          >
            Ya no se puede mover. Agenda una nueva.
          </Vacio>
        </Tarjeta>
      </Pagina>
    );
  const horas = await horasParaElegirDe(corredor, { casa: v.casa, mover: v, ahora });
  return (
    <Pagina className="u-visita-agendar">
      {cabecera}
      <Mover
        visita={{ id: v.id, inicio: v.inicio, minutos, casa: v.casa ? { id: v.casa.id, titulo: v.casa.titulo } : null }}
        quien={quien}
        telefono={v.cliente.telefono}
        como={comoAvisar({ nombre: quien, chat: v.chat, escribio: v.escribio }, ahora)}
        horas={{ clave: claveDeHoras(v.casa?.id ?? "", minutos), datos: horas }}
        envio={nuevoEnvio()}
        zona={zona}
        contacto={corredor.nombre_contacto}
        hoy={hoy}
        volverA={suVisita}
      />
    </Pagina>
  );
}
