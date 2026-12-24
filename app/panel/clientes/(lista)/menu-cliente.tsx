"use client";

import { NIVEL_INTERES, razonesEnFrase, type FilaLista } from "@/lib/crm/lista-clientes";
import { AYUDA_ETAPA, ETAPAS, NOMBRE_ETAPA, type Etapa } from "@/lib/crm/perfil";
import { EnlaceWhatsApp } from "../../conversaciones/enlace-whatsapp";
import { IconoAgenda, IconoAtras, IconoCerrar, IconoChats, IconoCheck, IconoEstrella, IconoFlecha, IconoLapiz, IconoPersonas, IconoReloj, IconoTablero, IconoTelefono } from "../../iconos";
import { OpcionMenu } from "../../ui/menu";
import { MenuDeLista } from "../../ui/menu-lista";
import { anotarActividad, cumplirSeguimiento, deshacerCambio, guardarSeguimiento, posponerSeguimiento } from "../acciones";
import type { useAcciones } from "./acciones-cliente";

export type PaginaMenu = "todo" | "etapa" | "recordar";
export interface MenuAbierto {
  fila: FilaLista;
  boton: HTMLElement;
  pagina: PaginaMenu;
}

const DIAS = [
  { dias: "1", nombre: "Mañana" },
  { dias: "3", nombre: "En 3 días" },
  { dias: "7", nombre: "En una semana" },
];
const TITULO: Record<PaginaMenu, string> = { todo: "Qué hacer", etapa: "Mover a…", recordar: "Recordármelo" };

/** El «⋯» de cada cliente. */
export function MenuCliente({
  abierto,
  alCerrar,
  alCambiar,
  acciones,
}: {
  abierto: MenuAbierto | null;
  alCerrar: () => void;
  alCambiar: (pagina: PaginaMenu) => void;
  acciones: ReturnType<typeof useAcciones>;
}) {
  const f = abierto?.fila;
  const { pagina = "todo" } = abierto ?? {};
  const interes = f?.c.interes;
  return (
    <MenuDeLista
      boton={abierto?.boton ?? null}
      pagina={pagina}
      etiqueta={f && `${TITULO[pagina]}: ${f.nombre}`}
      quien={f?.nombre}
      detalle={
        f && (
          <>
            {NOMBRE_ETAPA[f.c.etapa as Etapa]} {f.enEtapa}
            {interes && ` · ${[NIVEL_INTERES[interes.nivel], razonesEnFrase(interes)].filter(Boolean).join(": ")}`}
          </>
        )
      }
      alCerrar={alCerrar}
    >
      {f && (
        <>
          {pagina !== "todo" && (
            <button type="button" className="u-menu-opcion u-clientes-menu-atras" data-sigue="" onClick={() => alCambiar("todo")}>
              <IconoAtras tamano={18} />
              <span className="u-menu-texto">{TITULO[pagina]}</span>
            </button>
          )}
          {pagina === "todo" ? <Todo f={f} acciones={acciones} ir={alCambiar} /> : pagina === "etapa" ? <Etapas f={f} acciones={acciones} /> : <Recordar f={f} acciones={acciones} />}
        </>
      )}
    </MenuDeLista>
  );
}

type Pagina = { f: FilaLista; acciones: ReturnType<typeof useAcciones> };

function Todo({ f, acciones, ir }: Pagina & { ir: (pagina: PaginaMenu) => void }) {
  const { abrir, mover } = acciones;
  const { etapa, activo, chat, telefono, seguimiento_fecha } = f.c;
  const recordatorio = seguimiento_fecha && f.c.paso?.tipo === "recordatorio" && f.paso ? [f.paso.texto, f.paso.detalle].filter(Boolean).join(", ") : null;
  return (
    <>
      {f.porAnotar && (
        <OpcionMenu Icono={IconoCheck} detalle={[f.porAnotar.casa, f.porAnotar.cuando].filter(Boolean).join(" · ")} alTocar={() => abrir("como", f)}>
          ¿Cómo te fue en la visita?
        </OpcionMenu>
      )}
      {chat ? (
        <OpcionMenu Icono={IconoChats} href={`/panel/conversaciones/${chat}`}>
          Escribirle
        </OpcionMenu>
      ) : (
        <EnlaceWhatsApp telefono={telefono} texto="" accion={anotarActividad} datos={{ cliente: f.c.id, tipo: "mensaje" }} alDeshacer={deshacerCambio} className="u-menu-opcion">
          <IconoChats tamano={19} />
          <span className="u-menu-texto">
            Escribirle
            <small>Se abre tu WhatsApp</small>
          </span>
        </EnlaceWhatsApp>
      )}
      <a href={`tel:${telefono}`} className="u-menu-opcion">
        <IconoTelefono tamano={19} />
        <span className="u-menu-texto">
          Llamar
          <small>{f.telefono}</small>
        </span>
      </a>
      <OpcionMenu Icono={IconoLapiz} alTocar={() => abrir("anotar", f)}>
        Anotar
      </OpcionMenu>
      {etapa !== "perdido" && (
        <OpcionMenu Icono={IconoReloj} sigue detalle={recordatorio} alTocar={() => ir("recordar")}>
          Recordármelo
        </OpcionMenu>
      )}
      {activo &&
        (f.visita ? (
          <OpcionMenu Icono={IconoAgenda} href={`/panel/agenda/visita/${f.visita}`}>
            Ver su visita
          </OpcionMenu>
        ) : (
          <OpcionMenu Icono={IconoAgenda} href={`/panel/agenda/nueva?cliente=${f.c.id}`}>
            Agendar visita
          </OpcionMenu>
        ))}
      {etapa !== "perdido" && (
        <OpcionMenu Icono={IconoTablero} sigue detalle={`Está en ${NOMBRE_ETAPA[etapa as Etapa]}`} alTocar={() => ir("etapa")}>
          Cambiar etapa
        </OpcionMenu>
      )}
      <span className="u-menu-raya" role="separator" />
      {etapa === "perdido" ? (
        <>
          <OpcionMenu Icono={IconoPersonas} detalle="Vuelve a Interesado" alTocar={() => mover(f, "interesado")}>
            Reabrir
          </OpcionMenu>
          <OpcionMenu Icono={IconoLapiz} detalle={f.perdida?.motivo ?? "No está anotado"} alTocar={() => abrir("perder", f)}>
            Por qué se perdió
          </OpcionMenu>
        </>
      ) : (
        <OpcionMenu Icono={IconoEstrella} detalle={etapa === "cerrado" ? undefined : "Compró o alquiló"} alTocar={() => abrir("cerrar", f)}>
          {etapa === "cerrado" ? "Cambiar el cierre" : "Cerró"}
        </OpcionMenu>
      )}
      {activo && (
        <OpcionMenu Icono={IconoCerrar} tono="rojo" alTocar={() => abrir("perder", f)}>
          Se perdió
        </OpcionMenu>
      )}
    </>
  );
}

function Etapas({ f, acciones }: Pagina) {
  return (
    <>
      {ETAPAS.map((e) => {
        const suya = e === f.c.etapa;
        return (
          <OpcionMenu key={e} Icono={suya ? IconoCheck : IconoFlecha} puesta={suya} detalle={suya ? "Aquí está" : AYUDA_ETAPA[e]} alTocar={() => !suya && acciones.mover(f, e)}>
            {NOMBRE_ETAPA[e]}
          </OpcionMenu>
        );
      })}
    </>
  );
}

function Recordar({ f, acciones }: Pagina) {
  const cliente = f.c.id;
  const tiene = !!f.c.seguimiento_fecha;
  return (
    <>
      {tiene && (
        <>
          <OpcionMenu Icono={IconoCheck} detalle={f.c.seguimiento_nota ?? undefined} alTocar={() => acciones.hacer(cumplirSeguimiento, { cliente })}>
            Ya lo hice
          </OpcionMenu>
          <p className="u-menu-titulo">Dejarlo para</p>
        </>
      )}
      {DIAS.map((d) => (
        <OpcionMenu key={d.dias} Icono={IconoReloj} alTocar={() => acciones.hacer(tiene ? posponerSeguimiento : guardarSeguimiento, { cliente, dias: d.dias })}>
          {d.nombre}
        </OpcionMenu>
      ))}
      <OpcionMenu Icono={IconoAgenda} alTocar={() => acciones.abrir("dia", f)}>
        Otro día…
      </OpcionMenu>
      {tiene && (
        <OpcionMenu Icono={IconoCerrar} tono="rojo" alTocar={() => acciones.hacer(guardarSeguimiento, { cliente, quitar: "si" })}>
          Quitar el recordatorio
        </OpcionMenu>
      )}
    </>
  );
}
