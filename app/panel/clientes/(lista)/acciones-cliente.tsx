"use client";

import { createContext, use, useCallback, useMemo, useState } from "react";
import { ANOTAR, TEXTO_MAXIMO } from "@/lib/crm/actividades";
import type { FilaLista } from "@/lib/crm/lista-clientes";
import { nombreCorto } from "@/lib/crm/etapas";
import { ETAPAS, type Etapa } from "@/lib/crm/perfil";
import type { Resultado } from "@/lib/panel/resultado";
import { HojaComoTeFue } from "../../agenda/como-te-fue";
import { BotonEnviar } from "../../boton-enviar";
import { FormularioConBorrador } from "../../cerebro/formulario";
import { CampoArea, CampoFichas, CampoTexto } from "../../ui/campos";
import { Dialogo } from "../../ui/dialogo";
import { Formulario } from "../../ui/formulario";
import { useAccion } from "../../ui/usar-accion";
import { CerrarVenta } from "../[id]/cerrar";
import { PerderCliente } from "../[id]/perder";
import { anotarActividad, cambiarEtapa, deshacerCambio, guardarSeguimiento } from "../acciones";
import { MenuCliente, type MenuAbierto, type PaginaMenu } from "./menu-cliente";

// Lo que se puede hacer con un cliente sin salir de la lista: el menú de su fila y las ventanas que abre. Se dibujan una sola vez para
// toda la pantalla; la tabla, el tablero y el teléfono solo dicen con quién.

export type Ventana = "anotar" | "dia" | "cerrar" | "perder" | "como";

interface AccionesDeCliente {
  /** El menú, junto al botón que se tocó. */
  menu: (f: FilaLista, boton: HTMLElement, pagina?: PaginaMenu) => void;
  abrir: (cual: Ventana, f: FilaLista) => void;
  /** Cambiarlo de etapa. En Cerró pide en cuánto y en Perdido, por qué. */
  mover: (f: FilaLista, etapa: Etapa) => void;
  /** Una acción suelta, con su aviso y su Deshacer. */
  hacer: (accion: (f: FormData) => Promise<Resultado>, datos: Record<string, string>) => void;
  ocupado: boolean;
}

const Contexto = createContext<AccionesDeCliente | null>(null);

export function useAcciones(): AccionesDeCliente {
  const acciones = use(Contexto);
  if (!acciones) throw new Error("useAcciones va dentro de <AccionesDeClientes>");
  return acciones;
}

export const aliasDe = (f: FilaLista) => nombreCorto(f.c.nombre) ?? f.telefono;

/** A quien ya cerró, y a quien se regresa con una oferta puesta, `cambiarEtapa` los pregunta: no se mueven hasta que diga que sí. */
const seVaAPreguntar = ({ c }: FilaLista, etapa: Etapa) => c.etapa === "cerrado" || (c.oferta_monto !== null && ETAPAS.indexOf(etapa) < ETAPAS.indexOf(c.etapa as Etapa));

export function AccionesDeClientes({ hoy, alMover, children }: { /** AAAA-MM-DD */ hoy: string; /** Para ponerlo en su columna mientras se guarda. */ alMover?: (id: string, etapa: Etapa) => void; children: React.ReactNode }) {
  const [menu, setMenu] = useState<MenuAbierto | null>(null);
  const [ventana, setVentana] = useState<{ cual: Ventana; fila: FilaLista } | null>(null);
  const [duda, setDuda] = useState<{ texto: string; seguir: string; hacer: () => void } | null>(null);
  const { hacer: mandar, ocupado } = useAccion();

  const hacer = useCallback<AccionesDeCliente["hacer"]>((accion, datos) => mandar(accion, datos, { alDeshacer: deshacerCambio }), [mandar]);
  const pasar = useCallback(
    function pasar(f: FilaLista, etapa: Etapa, seguro = false) {
      hacer(
        async (datos) => {
          if (seguro || !seVaAPreguntar(f, etapa)) alMover?.(f.c.id, etapa);
          const r = await cambiarEtapa(datos);
          if (r.ok || !r.seguir) return r;
          setDuda({ texto: r.error, seguir: r.seguir, hacer: () => pasar(f, etapa, true) });
          return { ok: true };
        },
        { cliente: f.c.id, etapa, ...(seguro ? { seguro: "si" } : {}) },
      );
    },
    [hacer, alMover],
  );
  const abrir = useCallback<AccionesDeCliente["abrir"]>((cual, fila) => setVentana({ cual, fila }), []);
  const acciones = useMemo<AccionesDeCliente>(
    () => ({
      menu: (fila, boton, pagina = "todo") => setMenu({ fila, boton, pagina }),
      abrir,
      mover: (f, etapa) => {
        if (etapa === "cerrado") abrir("cerrar", f);
        else if (etapa === "perdido") abrir("perder", f);
        else if (etapa !== f.c.etapa) pasar(f, etapa);
      },
      hacer,
      ocupado,
    }),
    [abrir, pasar, hacer, ocupado],
  );

  const cerrar = useCallback(() => setVentana(null), []);
  const de = (cual: Ventana) => (ventana?.cual === cual ? ventana.fila : null);
  const [anotar, dia, cierre, perder, como] = [de("anotar"), de("dia"), de("cerrar"), de("perder"), de("como")];

  return (
    <Contexto value={acciones}>
      {children}
      <MenuCliente abierto={menu} alCerrar={() => setMenu(null)} alCambiar={(pagina) => setMenu((m) => m && { ...m, pagina })} acciones={acciones} />

      <Dialogo abierto={!!anotar} alCerrar={cerrar} titulo={anotar ? `¿Qué pasó con ${aliasDe(anotar)}?` : ""}>
        {anotar && (
          <FormularioConBorrador nombre={`anotar-${anotar.c.id}`} accion={anotarActividad} alDeshacer={deshacerCambio} alListo={cerrar} className="u-clientes-form">
            <input type="hidden" name="cliente" value={anotar.c.id} />
            <CampoFichas nombre="tipo" etiqueta="Qué hiciste" opciones={ANOTAR.map((a) => ({ valor: a.tipo, nombre: a.boton }))} valor="llamada" />
            <CampoArea nombre="texto" etiqueta="Cuéntalo en una frase" opcional maximo={TEXTO_MAXIMO} marcador="Quiere verla otra vez con la esposa" />
            <CampoFichas nombre="siguiente" etiqueta="¿Cuándo le vuelves a hablar?" opciones={cuandoVolver(!!anotar.c.seguimiento_fecha)} valor={[""]} />
            <BotonesDialogo alCerrar={cerrar} texto="Anotar" pendiente="Anotando…" />
          </FormularioConBorrador>
        )}
      </Dialogo>

      <Dialogo abierto={!!dia} alCerrar={cerrar} titulo={dia ? `¿Cuándo te recuerdo a ${aliasDe(dia)}?` : ""}>
        {dia && (
          <Formulario accion={guardarSeguimiento} alDeshacer={deshacerCambio} alListo={cerrar} className="u-clientes-form">
            <input type="hidden" name="cliente" value={dia.c.id} />
            <CampoTexto nombre="fecha" etiqueta="Día" tipo="date" minimo={hoy} valor={dia.c.seguimiento_fecha ?? ""} obligatorio />
            <CampoTexto nombre="nota" etiqueta="Qué tienes que hacer" opcional valor={dia.c.seguimiento_nota ?? ""} marcador="Llamarlo por la oferta" />
            <BotonesDialogo alCerrar={cerrar} texto="Recordármelo" pendiente="Guardando…" />
          </Formulario>
        )}
      </Dialogo>

      <CerrarVenta
        abierta={!!cierre}
        alCerrar={cerrar}
        cliente={cierre?.c.id ?? ""}
        nombre={cierre ? aliasDe(cierre) : ""}
        despues={cierre && cierre.c.etapa !== "cerrado" ? () => pasar(cierre, "cerrado") : undefined}
      />
      <PerderCliente
        abierta={!!perder}
        alCerrar={cerrar}
        cliente={perder?.c.id ?? ""}
        nombre={perder ? aliasDe(perder) : ""}
        perdido={perder?.c.etapa === "perdido" ? { motivo: perder.c.motivo_perdida } : undefined}
        visitas={perder?.vienen}
      />
      {como?.porAnotar && <HojaComoTeFue visita={como.porAnotar} abierta alCerrar={cerrar} />}

      <Dialogo abierto={!!duda} alCerrar={() => setDuda(null)} titulo="Antes de moverlo">
        <p className="u-dialogo-texto">{duda?.texto}</p>
        <div className="u-dialogo-botones">
          <button type="button" className="u-boton" onClick={() => setDuda(null)}>
            Dejarlo como está
          </button>
          <button
            type="button"
            className="u-boton"
            data-tipo="primario"
            onClick={() => {
              duda?.hacer();
              setDuda(null);
            }}
          >
            {duda?.seguir}
          </button>
        </div>
      </Dialogo>
    </Contexto>
  );
}

/** Anotar no quita el recordatorio que ya tenía: se dice así, para que nadie crea que se borra. */
const cuandoVolver = (yaTiene: boolean) => [
  { valor: "", nombre: yaTiene ? "Dejar el que tiene" : "Sin recordatorio" },
  { valor: "1", nombre: "Mañana" },
  { valor: "3", nombre: "En 3 días" },
  { valor: "7", nombre: "En una semana" },
];

function BotonesDialogo({ alCerrar, texto, pendiente }: { alCerrar: () => void; texto: string; pendiente: string }) {
  return (
    <div className="u-dialogo-botones">
      <button type="button" className="u-boton" onClick={alCerrar}>
        Cancelar
      </button>
      <BotonEnviar tipo="primario" texto={texto} pendiente={pendiente} />
    </div>
  );
}
