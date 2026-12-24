"use client";

import { use, useEffect, useId, useRef } from "react";
import { ContextoFormulario, motivoDe } from "./formulario-contexto";

// Campos del panel: etiqueta arriba, ayuda debajo y el error en su lugar (lo da el <Formulario> que los envuelve). No guardan
// estado: el valor del servidor manda, y si cambia (al deshacer, por ejemplo) el campo se pone al día sin perder el foco.

interface Base {
  nombre: string;
  etiqueta: string;
  ayuda?: React.ReactNode;
  opcional?: boolean;
  /** Oculta la etiqueta a la vista (la sigue leyendo el lector de pantalla). */
  sinEtiqueta?: boolean;
  dataPatty?: string;
}

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function useCampo(nombre: string, valor: string | undefined) {
  const id = useId();
  const formulario = use(ContextoFormulario);
  const { pendiente, datos } = formulario;
  const ref = useRef<Control>(null);
  const puesto = useRef(valor);
  /** Se siguió escribiendo mientras se guardaba lo de antes: con una conexión lenta la respuesta llega tarde, y no lo pisa. */
  const nuevo = useRef(false);
  useEffect(() => {
    nuevo.current = false;
  }, [datos]);
  useEffect(() => {
    if (puesto.current !== valor && ref.current && !nuevo.current) ref.current.value = valor ?? "";
    puesto.current = valor;
  }, [valor]);
  const alEscribir = () => {
    if (pendiente) nuevo.current = true;
  };
  return { ref, caja: { id, malo: motivoDe(formulario, nombre), alEscribir } };
}

type Caja = ReturnType<typeof useCampo>["caja"];

function Envoltura({ id, etiqueta, ayuda, opcional, sinEtiqueta, malo, alEscribir, children }: Caja & { children: React.ReactNode } & Omit<Base, "nombre" | "dataPatty">) {
  return (
    <div className="u-campo" data-error={malo ? "si" : undefined} onInput={alEscribir}>
      <label htmlFor={id} className={sinEtiqueta ? "u-oculto" : "u-campo-nombre"}>
        {etiqueta}
        {opcional && <span className="u-campo-opcional"> (si quieres)</span>}
      </label>
      {children}
      {malo ? (
        <p className="u-campo-error" id={`${id}-error`} role="alert">
          {malo}
        </p>
      ) : (
        ayuda && (
          <p className="u-campo-ayuda" id={`${id}-ayuda`}>
            {ayuda}
          </p>
        )
      )}
    </div>
  );
}

const describe = (id: string, malo: string | null, ayuda: React.ReactNode) => (malo ? `${id}-error` : ayuda ? `${id}-ayuda` : undefined);

export function CampoTexto({
  nombre,
  valor,
  tipo = "text",
  marcador,
  modo,
  maximo,
  opciones,
  despues,
  obligatorio,
  minimo,
  tope,
  autoComplete = "off",
  alCambiar,
  ...base
}: Base & {
  valor?: string;
  tipo?: "text" | "tel" | "email" | "date" | "time" | "number" | "url" | "password";
  marcador?: string;
  modo?: "numeric" | "decimal" | "tel" | "email" | "url";
  maximo?: number;
  /** Sugerencias al escribir (las zonas, por ejemplo). */
  opciones?: readonly string[];
  /** Unidad al final de la caja: "m²", "%". */
  despues?: string;
  obligatorio?: boolean;
  minimo?: string;
  tope?: string;
  autoComplete?: string;
  alCambiar?: (v: string) => void;
}) {
  const { ref, caja } = useCampo(nombre, valor);
  const { id, malo } = caja;
  return (
    <Envoltura {...caja} {...base}>
      <span className="u-campo-caja" data-despues={despues ? "si" : undefined}>
        <input
          ref={ref as React.RefObject<HTMLInputElement>}
          id={id}
          name={nombre}
          type={tipo}
          className="u-entrada"
          defaultValue={valor}
          placeholder={marcador}
          inputMode={modo}
          maxLength={maximo}
          min={minimo}
          max={tope}
          required={obligatorio}
          autoComplete={autoComplete}
          list={opciones ? `${id}-lista` : undefined}
          aria-invalid={malo ? true : undefined}
          aria-describedby={describe(id, malo, base.ayuda)}
          data-patty={base.dataPatty}
          onChange={alCambiar && ((e) => alCambiar(e.target.value))}
        />
        {despues && (
          <span className="u-campo-despues" aria-hidden>
            {despues}
          </span>
        )}
        {opciones && (
          <datalist id={`${id}-lista`}>
            {opciones.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        )}
      </span>
    </Envoltura>
  );
}

export function CampoArea({ nombre, valor, marcador, maximo, renglones = 3, obligatorio, ...base }: Base & { valor?: string; marcador?: string; maximo?: number; renglones?: number; obligatorio?: boolean }) {
  const { ref, caja } = useCampo(nombre, valor);
  const { id, malo } = caja;
  return (
    <Envoltura {...caja} {...base}>
      <textarea
        ref={ref as React.RefObject<HTMLTextAreaElement>}
        id={id}
        name={nombre}
        className="u-entrada"
        rows={renglones}
        defaultValue={valor}
        placeholder={marcador}
        maxLength={maximo}
        required={obligatorio}
        aria-invalid={malo ? true : undefined}
        aria-describedby={describe(id, malo, base.ayuda)}
        data-patty={base.dataPatty}
      />
    </Envoltura>
  );
}

export interface OpcionCampo {
  valor: string;
  nombre: string;
}

export function CampoLista({ nombre, valor, opciones, vacia, alCambiar, ...base }: Base & { valor?: string; opciones: OpcionCampo[]; /** Texto de la opción sin valor. */ vacia?: string; alCambiar?: (v: string) => void }) {
  const { ref, caja } = useCampo(nombre, valor);
  const { id, malo } = caja;
  return (
    <Envoltura {...caja} {...base}>
      <select
        ref={ref as React.RefObject<HTMLSelectElement>}
        id={id}
        name={nombre}
        className="u-entrada"
        defaultValue={valor}
        aria-invalid={malo ? true : undefined}
        aria-describedby={describe(id, malo, base.ayuda)}
        data-patty={base.dataPatty}
        onChange={alCambiar && ((e) => alCambiar(e.target.value))}
      >
        {vacia !== undefined && <option value="">{vacia}</option>}
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.nombre}
          </option>
        ))}
      </select>
    </Envoltura>
  );
}

/** Monto con su moneda en la misma caja: dólares y colones nunca se confunden. */
export function CampoDinero({
  nombre,
  nombreMoneda,
  valor,
  moneda = "USD",
  marcador,
  ...base
}: Base & { nombreMoneda: string; valor?: string; moneda?: "USD" | "CRC"; marcador?: string }) {
  const { ref, caja } = useCampo(nombre, valor);
  const { id, malo } = caja;
  return (
    <Envoltura {...caja} {...base}>
      <span className="u-campo-dinero">
        <select key={moneda} name={nombreMoneda} className="u-entrada" defaultValue={moneda} aria-label={`Moneda de ${base.etiqueta.toLowerCase()}`}>
          <option value="USD">$</option>
          <option value="CRC">₡</option>
        </select>
        <input
          ref={ref as React.RefObject<HTMLInputElement>}
          id={id}
          name={nombre}
          type="text"
          inputMode="decimal"
          className="u-entrada"
          defaultValue={valor}
          placeholder={marcador}
          autoComplete="off"
          aria-invalid={malo ? true : undefined}
          aria-describedby={describe(id, malo, base.ayuda)}
          data-patty={base.dataPatty}
        />
      </span>
    </Envoltura>
  );
}

/** Opciones a la vista para tocar: una (`varias` apagado) o las que sean. */
export function CampoFichas({
  nombre,
  etiqueta,
  opciones,
  valor,
  varias = false,
  ayuda,
  sinEtiqueta,
  alCambiar,
  dataPatty,
}: Omit<Base, "opcional"> & { opciones: OpcionCampo[]; valor?: string | string[]; varias?: boolean; alCambiar?: (v: string) => void }) {
  const malo = motivoDe(use(ContextoFormulario), nombre);
  const puestos = Array.isArray(valor) ? valor : valor ? [valor] : [];
  return (
    <fieldset className="u-campo u-fichas" data-error={malo ? "si" : undefined} data-patty={dataPatty}>
      <legend className={sinEtiqueta ? "u-oculto" : "u-campo-nombre"}>{etiqueta}</legend>
      <span className="u-fichas-todas">
        {opciones.map((o) => (
          <label key={o.valor} className="u-ficha">
            <input
              // Si el servidor trae otro valor, la ficha se pone al día.
              key={String(puestos.includes(o.valor))}
              type={varias ? "checkbox" : "radio"}
              name={nombre}
              value={o.valor}
              defaultChecked={puestos.includes(o.valor)}
              className="u-ficha-marca"
              onChange={alCambiar && (() => alCambiar(o.valor))}
            />
            <span className="u-ficha-texto">{o.nombre}</span>
          </label>
        ))}
      </span>
      {malo ? (
        <p className="u-campo-error" role="alert">
          {malo}
        </p>
      ) : (
        ayuda && <p className="u-campo-ayuda">{ayuda}</p>
      )}
    </fieldset>
  );
}

/** Sí o no. `interruptor`: con forma de llave, para lo que queda prendido o apagado. */
export function Casilla({ nombre, etiqueta, detalle, marcada, valor = "si", interruptor = false, dataPatty }: { nombre: string; etiqueta: React.ReactNode; detalle?: React.ReactNode; marcada?: boolean; valor?: string; interruptor?: boolean; dataPatty?: string }) {
  return (
    <label className="u-casilla" data-forma={interruptor ? "interruptor" : undefined} data-patty={dataPatty}>
      <input key={String(marcada)} type="checkbox" role={interruptor ? "switch" : undefined} name={nombre} value={valor} defaultChecked={marcada} className="u-casilla-marca" />
      <span className="u-casilla-texto">
        <span className="u-casilla-nombre">{etiqueta}</span>
        {detalle && <span className="u-suave">{detalle}</span>}
      </span>
    </label>
  );
}
