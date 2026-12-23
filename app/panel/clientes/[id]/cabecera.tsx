"use client";

import { AYUDA_ETAPA, ETAPAS, NOMBRE_ETAPA } from "@/lib/crm/perfil";
import { abrirPatty } from "../../abrir-patty";
import { EnlaceWhatsApp } from "../../conversaciones/enlace-whatsapp";
import { IconoAgenda, IconoAsistente, IconoCerrar, IconoChats, IconoCheck, IconoDesplegar, IconoEnlace, IconoEstrella, IconoFlecha, IconoLapiz, IconoMas, IconoPersonas, IconoReloj, IconoTelefono } from "../../iconos";
import { Menu, OpcionMenu } from "../../ui/menu";
import { AccionesFijas, BotonEnlace, Chip, TONO_ETAPA } from "../../ui/piezas";
import { EnlaceMiga, VolverA } from "../../ui/rastro";
import { anotarActividad, deshacerCambio } from "../acciones";
import type { Ficha } from "./armar";
import { useFicha } from "./contexto";

// Quién es y qué se puede hacer con él, siempre a la vista: arriba en la computadora (se queda al bajar) y, en el teléfono, su nombre
// arriba y las acciones en la barra de abajo.

type DeLaCabecera = Pick<Ficha, "id" | "alias" | "nombre" | "telefono" | "telefonoBonito" | "email" | "etapa" | "enEtapa" | "activo" | "operacion" | "interes" | "asistente" | "chat" | "llego">;

const COMPRA = { venta: ["Compra", "Compró"], alquiler: ["Alquila", "Alquiló"] } as const;

export function Encabezado({ f }: { f: DeLaCabecera }) {
  const { abrir, irA } = useFicha();
  return (
    <>
      <nav className="u-migas u-cliente-migas" aria-label="Dónde estás">
        <span className="u-miga">
          <EnlaceMiga href="/panel/clientes">Clientes</EnlaceMiga>
        </span>
        <span className="u-miga">
          <IconoFlecha tamano={13} />
          <span className="u-corto">{f.nombre ?? f.telefonoBonito}</span>
        </span>
      </nav>
      <header className="u-cliente-cabeza">
        <VolverA href="/panel/clientes" texto="Clientes" className="u-cliente-volver u-solo-tel" soloFlecha />
        <div className="u-cliente-titulo">
          <h1 className="u-cliente-nombre u-corto" title={f.nombre ?? undefined}>
            {f.nombre ?? f.telefonoBonito}
          </h1>
          <button type="button" className="u-boton-icono u-solo-pc" aria-label={f.nombre ? "Corregir sus datos" : "Ponerle nombre"} onClick={() => abrir("datos")}>
            <IconoLapiz tamano={17} />
          </button>
        </div>
        <MenuEtapa f={f} />
        <div className="u-cliente-chips">
          {f.operacion && <Chip>{COMPRA[f.operacion][f.etapa === "cerrado" ? 1 : 0]}</Chip>}
          {f.interes && (
            <Menu
              className="u-cliente-chip"
              etiqueta={`${f.interes.nombre}: ver por qué`}
              lado="izquierda"
              boton={
                <Chip tono={f.interes.tono} punto>
                  {f.interes.nombre}
                  <IconoDesplegar tamano={14} />
                </Chip>
              }
            >
              <PorQue interes={f.interes} />
            </Menu>
          )}
        </div>
        <div className="u-cliente-apoyo">
          <p className="u-cliente-contacto">
            {f.nombre ? (
              <a href={`tel:${f.telefono}`} className="u-cliente-contacto-dato u-num">
                {f.telefonoBonito}
              </a>
            ) : (
              <button type="button" className="u-enlace u-cliente-contacto-dato" onClick={() => abrir("datos")}>
                Ponerle nombre
              </button>
            )}
            {f.email && (
              <a href={`mailto:${f.email}`} className="u-cliente-contacto-dato u-cliente-contacto-correo u-solo-pc">
                {f.email}
              </a>
            )}
            <span className="u-cliente-contacto-dato u-cliente-contacto-llego u-solo-pc">
              {f.llego.frase} {f.llego.hace}
            </span>
          </p>
          <div className="u-cliente-acciones u-solo-pc">
            <Escribirle f={f} />
            <BotonEnlace href={`tel:${f.telefono}`} Icono={IconoTelefono} etiqueta={`Llamar a ${f.alias}`}>
              Llamar
            </BotonEnlace>
            {f.activo && (
              <BotonEnlace href={`/panel/agenda/nueva?cliente=${f.id}`} Icono={IconoAgenda} dataPatty="cliente-agendar">
                Agendar visita
              </BotonEnlace>
            )}
            <button type="button" className="u-boton" onClick={() => irA("anotar")}>
              <IconoLapiz tamano={18} />
              Anotar
            </button>
            <MenuMas f={f} />
          </div>
        </div>
      </header>
    </>
  );
}

export const PorQue = ({ interes }: { interes: NonNullable<Ficha["interes"]> }) => (
  <div className="u-cliente-porque">
    <p className="u-menu-titulo">{interes.nombre}, porque:</p>
    <ul className="u-cliente-razones">
      {interes.razones.map((r) => (
        <li key={r} className="u-cliente-razon">
          {r}
        </li>
      ))}
    </ul>
  </div>
);

function MenuEtapa({ f }: { f: Pick<Ficha, "etapa" | "enEtapa"> }) {
  const { mover } = useFicha();
  return (
    <Menu
      className="u-cliente-chip"
      etiqueta={`Etapa: ${NOMBRE_ETAPA[f.etapa]}. Cambiarla`}
      lado="izquierda"
      dataPatty="cliente-etapa"
      boton={
        <Chip tono={TONO_ETAPA[f.etapa]} punto>
          {NOMBRE_ETAPA[f.etapa]}
          <IconoDesplegar tamano={14} />
        </Chip>
      }
    >
      <p className="u-menu-titulo">
        Está en {NOMBRE_ETAPA[f.etapa]} desde {f.enEtapa}. Mover a…
      </p>
      {ETAPAS.map((e) => (
        <OpcionMenu key={e} Icono={e === f.etapa ? IconoCheck : IconoFlecha} detalle={e === f.etapa ? "Aquí está" : AYUDA_ETAPA[e]} alTocar={() => mover(e)}>
          {NOMBRE_ETAPA[e]}
        </OpcionMenu>
      ))}
    </Menu>
  );
}

/** En su chat; si nunca ha escrito, desde el WhatsApp de ella, y queda anotado que le escribió. */
function Escribirle({ f }: { f: Pick<Ficha, "id" | "alias" | "telefono" | "chat"> }) {
  return f.chat ? (
    <BotonEnlace href={`/panel/conversaciones/${f.chat}`} tipo="primario" Icono={IconoChats} etiqueta={`Escribirle a ${f.alias}`}>
      Escribirle
    </BotonEnlace>
  ) : (
    <DesdeSuTelefono f={f} className="u-boton u-cliente-principal" title="Se abre tu WhatsApp">
      <IconoChats tamano={18} />
      Escribirle
    </DesdeSuTelefono>
  );
}

const DesdeSuTelefono = ({ f, ...resto }: { f: Pick<Ficha, "id" | "telefono">; className: string; title?: string; children: React.ReactNode }) => (
  <EnlaceWhatsApp telefono={f.telefono} texto="" accion={anotarActividad} datos={{ cliente: f.id, tipo: "mensaje" }} alDeshacer={deshacerCambio} {...resto} />
);

function MenuMas({ f, enTelefono = false }: { f: Pick<Ficha, "id" | "alias" | "telefono" | "chat" | "activo" | "etapa" | "asistente">; enTelefono?: boolean }) {
  const { abrir, mover, irA } = useFicha();
  return (
    <Menu
      etiqueta={`Más para ${f.alias}`}
      boton={
        enTelefono ? (
          <IconoMas tamano={20} />
        ) : (
          <>
            Más
            <IconoDesplegar tamano={16} />
          </>
        )
      }
    >
      {enTelefono && f.activo && (
        <OpcionMenu Icono={IconoAgenda} href={`/panel/agenda/nueva?cliente=${f.id}`}>
          Agendar visita
        </OpcionMenu>
      )}
      {f.etapa !== "perdido" && (
        <OpcionMenu Icono={IconoReloj} alTocar={() => irA("recordatorio")}>
          Recordármelo
        </OpcionMenu>
      )}
      {f.chat && (
        <DesdeSuTelefono f={f} className="u-menu-opcion">
          <IconoChats tamano={19} />
          <span className="u-menu-texto">
            WhatsApp desde mi teléfono
            <small>Para escribirle tú, fuera del panel</small>
          </span>
        </DesdeSuTelefono>
      )}
      <OpcionMenu Icono={IconoEnlace} detalle="Si la misma persona está dos veces" alTocar={() => abrir("unir")}>
        Unir con otro
      </OpcionMenu>
      <OpcionMenu Icono={IconoAsistente} alTocar={() => abrirPatty(`¿Qué hago ahora con ${f.alias}?`)}>
        Preguntarle a {f.asistente}
      </OpcionMenu>
      <span className="u-menu-raya" role="separator" />
      {f.etapa === "perdido" ? (
        <OpcionMenu Icono={IconoPersonas} detalle="Vuelve a Interesado" alTocar={() => mover("interesado")}>
          Reabrir
        </OpcionMenu>
      ) : (
        <OpcionMenu Icono={IconoEstrella} detalle={f.etapa === "cerrado" ? undefined : "Compró o alquiló"} alTocar={() => abrir("cerrar")}>
          {f.etapa === "cerrado" ? "Cambiar el cierre" : "Cerró"}
        </OpcionMenu>
      )}
      {f.activo && (
        <OpcionMenu Icono={IconoCerrar} tono="rojo" alTocar={() => abrir("perder")}>
          Se perdió
        </OpcionMenu>
      )}
    </Menu>
  );
}

/** Lo mismo, pegado abajo en el teléfono. */
export function BarraFija({ f }: { f: DeLaCabecera }) {
  const { abrir } = useFicha();
  return (
    <AccionesFijas etiqueta={`Para ${f.alias}`}>
      <BotonEnlace href={`tel:${f.telefono}`} Icono={IconoTelefono} etiqueta={`Llamar a ${f.alias}`}>
        Llamar
      </BotonEnlace>
      <Escribirle f={f} />
      <button type="button" className="u-boton" onClick={() => abrir("anotar")}>
        <IconoLapiz tamano={18} />
        Anotar
      </button>
      <MenuMas f={f} enTelefono />
    </AccionesFijas>
  );
}
