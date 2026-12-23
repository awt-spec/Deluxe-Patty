"use client";

import Link from "next/link";
import { useCallback, useId, useRef, useState } from "react";
import { normalizarZona, ZONAS_CONOCIDAS } from "@/lib/agenda/zonas";
import { MAXIMO_CUARTOS, MAXIMO_ZONAS } from "@/lib/crm/busca";
import { ORIGENES } from "@/lib/crm/datos-cliente";
import { conEseTelefono } from "@/lib/crm/lista-clientes";
import type { Resultado } from "@/lib/panel/resultado";
import { LIMITES } from "@/lib/panel/texto-libre";
import { BotonEnviar } from "../../boton-enviar";
import { IconoAgregar, IconoCerrar, IconoCheck } from "../../iconos";
import { CampoArea, CampoDinero, CampoFichas, CampoLista, CampoTexto } from "../../ui/campos";
import { Formulario } from "../../ui/formulario";
import { Plegable, Vacio } from "../../ui/piezas";
import { agregarCliente } from "../acciones";
import "./nuevo.css";

// Agregar a mano a alguien que no llegó por WhatsApp. El mismo formulario en la hoja de la lista y en su propia pantalla. Con el
// teléfono basta; lo demás se puede llenar después en su ficha.

/** Lo que ya se sabe de él: lo que se buscó y no estaba. */
export interface Escrito {
  telefono?: string;
  nombre?: string;
}

const TIPOS = ["casa", "apartamento", "lote", "local", "oficina", "finca"].map((valor) => ({ valor, nombre: valor.charAt(0).toUpperCase() + valor.slice(1) }));
const CUANDO = [
  { valor: "1", nombre: "Mañana" },
  { valor: "3", nombre: "En 3 días" },
  { valor: "7", nombre: "En una semana" },
  { valor: "", nombre: "Sin recordatorio" },
];

export function FormularioCliente({ clientes, escrito = {}, alCerrar }: { /** Los que ya tiene, para avisar del repetido al escribir. */ clientes: { id: string; nombre: string; telefono: string }[]; escrito?: Escrito; alCerrar?: () => void }) {
  const [listo, setListo] = useState<{ aviso: string; ir: string } | null>(null);
  const [vez, setVez] = useState(0);
  if (listo) return <Listo {...listo} otro={() => (setListo(null), setVez((v) => v + 1))} alCerrar={alCerrar} />;
  // Con «Agregar otro» empieza en blanco: lo que se buscó ya se usó.
  return <Campos key={vez} clientes={clientes} escrito={vez ? {} : escrito} alListo={setListo} alCerrar={alCerrar} />;
}

function Campos({ clientes, escrito, alListo, alCerrar }: { clientes: { id: string; nombre: string; telefono: string }[]; escrito: Escrito; alListo: (l: { aviso: string; ir: string }) => void; alCerrar?: () => void }) {
  const [telefono, setTelefono] = useState(escrito.telefono ?? "");
  const [cuando, setCuando] = useState("1");
  const ya = conEseTelefono(clientes, telefono);
  const guardar = async (f: FormData): Promise<Resultado> => {
    const r = await agregarCliente(f);
    if (!r.ok || !r.ir) return r;
    // Aquí se elige a dónde seguir: su ficha o agregar otro.
    alListo({ aviso: r.aviso ?? "Listo, quedó en tu lista.", ir: r.ir });
    return { ok: true };
  };
  return (
    <Formulario accion={guardar} className="u-clientes-nuevo-form" etiqueta="Agregar cliente">
      <div className="u-campos">
        <div className="u-clientes-nuevo-telefono" data-ya={ya ? "si" : undefined}>
          <CampoTexto nombre="telefono" etiqueta="Teléfono" tipo="tel" modo="tel" marcador="8888 8888" ayuda="Si es de otro país, empieza con el signo + y su código." obligatorio valor={escrito.telefono} alCambiar={setTelefono} />
          <div className="u-clientes-nuevo-ya" role="status">
            {ya && (
              <p className="u-nota" data-tono="ambar">
                <span className="u-clientes-nuevo-quien">Ya tienes a {ya.nombre} con ese teléfono.</span>
                <Link href={`/panel/clientes/${ya.id}`} className="u-enlace">
                  Abrir su ficha
                </Link>
              </p>
            )}
          </div>
        </div>
        <CampoTexto nombre="nombre" etiqueta="Nombre" marcador="Laura Méndez" maximo={LIMITES.nombre} valor={escrito.nombre} />
        <CampoTexto nombre="email" etiqueta="Correo" tipo="email" modo="email" marcador="laura@ejemplo.com" opcional />
        <CampoLista nombre="origen" etiqueta="¿Cómo llegó?" opciones={[...ORIGENES]} valor="referido" />
      </div>

      <div className="u-campos">
        <CampoArea nombre="notas" etiqueta="Lo que quieras recordar" opcional marcador="La recomendó Ana. Prefiere que la llamen en la tarde." maximo={LIMITES.notas} />
        <Plegable titulo="Qué busca" resumen="Casa, zona y cuánto puede pagar" className="u-clientes-nuevo-mas">
          <div className="u-campos">
            <CampoFichas
              nombre="operacion"
              etiqueta="¿Compra o alquila?"
              valor={[""]}
              opciones={[
                { valor: "venta", nombre: "Compra" },
                { valor: "alquiler", nombre: "Alquila" },
                { valor: "", nombre: "No sé" },
              ]}
            />
            <CampoLista nombre="tipo" etiqueta="Qué tipo" opciones={TIPOS} vacia="Cualquiera" />
            <CampoZonas />
            <CampoDinero nombre="presupuesto" nombreMoneda="moneda" etiqueta="Hasta cuánto puede pagar" marcador="250.000" />
            <CampoTexto nombre="cuartos" etiqueta="Cuartos" modo="numeric" marcador="3" ayuda={`De 1 a ${MAXIMO_CUARTOS}.`} />
          </div>
        </Plegable>
        <Plegable titulo="Cuándo le hablo" resumen={CUANDO.find((c) => c.valor === cuando)?.nombre} className="u-clientes-nuevo-mas">
          <CampoFichas nombre="seguimiento_dias" etiqueta="Te lo recuerdo ese día" opciones={CUANDO} valor="1" alCambiar={setCuando} />
        </Plegable>
      </div>

      <div className="u-campos-pie u-clientes-nuevo-pie">
        <BotonEnviar tipo="primario" texto="Agregar cliente" pendiente="Agregando…" />
        {alCerrar && (
          <button type="button" className="u-boton" onClick={alCerrar}>
            Cancelar
          </button>
        )}
      </div>
    </Formulario>
  );
}

function Listo({ aviso, ir, otro, alCerrar }: { aviso: string; ir: string; otro: () => void; alCerrar?: () => void }) {
  // El formulario ya no está: el foco pasa a lo que sigue, y el lector de pantalla lo lee.
  const enfocar = useCallback((d: HTMLDivElement | null) => d?.focus(), []);
  return (
    <div ref={enfocar} tabIndex={-1} className="u-clientes-nuevo-listo" role="status">
      <Vacio
        Icono={IconoCheck}
        titulo={aviso}
        accion={
          <>
            <Link href={ir} className="u-boton" data-tipo="primario">
              Ir a su ficha
            </Link>
            <button type="button" className="u-boton" onClick={otro}>
              <IconoAgregar tamano={17} />
              Agregar otro
            </button>
            {alCerrar && (
              <button type="button" className="u-boton" data-tipo="liso" onClick={alCerrar}>
                Volver a la lista
              </button>
            )}
          </>
        }
      />
    </div>
  );
}

/** Varias zonas: cada una queda como una ficha que se quita. Lo que se deje escrito sin elegir también se manda. */
function CampoZonas() {
  const id = useId();
  const [zonas, setZonas] = useState<string[]>([]);
  const caja = useRef<HTMLInputElement>(null);
  const poner = (escrito: string) => {
    const nuevas = escrito.split(",").map(normalizarZona).filter(Boolean);
    setZonas((antes) => [...new Set([...antes, ...nuevas])].slice(0, MAXIMO_ZONAS));
    if (caja.current) caja.current.value = "";
  };
  return (
    <div className="u-campo">
      <label htmlFor={id} className="u-campo-nombre">
        Zonas
      </label>
      {zonas.length > 0 && (
        <span className="u-fichas-todas">
          {zonas.map((z) => (
            <button key={z} type="button" className="u-clientes-zona" onClick={() => (setZonas((antes) => antes.filter((x) => x !== z)), caja.current?.focus())}>
              {z}
              <IconoCerrar tamano={15} />
              <span className="u-oculto">Quitar</span>
              <input type="hidden" name="zonas" value={z} />
            </button>
          ))}
        </span>
      )}
      <input
        ref={caja}
        id={id}
        name="zonas"
        type="text"
        className="u-entrada"
        list={`${id}-lista`}
        autoComplete="off"
        placeholder={zonas.length ? "Otra zona" : "Escazú"}
        disabled={zonas.length >= MAXIMO_ZONAS}
        aria-describedby={`${id}-ayuda`}
        onChange={(e) => {
          // Al elegirla de la lista (Safari no dice cómo cambió), o con una coma, ya queda puesta.
          const como = (e.nativeEvent as InputEvent).inputType;
          if (e.target.value.includes(",") || !como || como === "insertReplacementText") poner(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !e.currentTarget.value.trim()) return;
          e.preventDefault();
          poner(e.currentTarget.value);
        }}
      />
      <p className="u-campo-ayuda" id={`${id}-ayuda`}>
        {zonas.length >= MAXIMO_ZONAS ? `Son las ${MAXIMO_ZONAS} que caben.` : "Escribe una y elígela. Pueden ser varias."}
      </p>
      <datalist id={`${id}-lista`}>
        {ZONAS_CONOCIDAS.map((z) => (
          <option key={z} value={z} />
        ))}
      </datalist>
    </div>
  );
}
