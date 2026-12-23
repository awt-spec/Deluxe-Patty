"use client";

import { useEffect, useState } from "react";
import { conPunto } from "@/lib/agenda/formato";
import { etiquetaComision, previaComision } from "@/lib/crm/cierre";
import { monedaDe } from "@/lib/crm/dinero";
import { precio as textoPrecio } from "@/lib/formato";
import { BotonEnviar } from "../../boton-enviar";
import { CampoDinero, CampoTexto } from "../../ui/campos";
import { Dialogo } from "../../ui/dialogo";
import { CampoElegir, type OpcionElegir } from "../../ui/elegir";
import { Formulario } from "../../ui/formulario";
import { cerrarVenta, deshacerCambio } from "../acciones";
import { cierreActual, cuentaDelCierre, enLista, operacionDe, precioPropuesto, seCorrige, visitasDelCierre, type CasaParaCerrar, type DatosCierre } from "./cerrar-datos";
import { Cuenta } from "./cuenta";
import "./cerrar.css";

/**
 * Cerrar la venta (o el alquiler) de un cliente, o corregirla: la misma ventana en su ficha, en la lista y en el tablero. Guarda con
 * `cerrarVenta`, que ofrece Deshacer. Sin `datos` los pide al abrirse.
 */
export function CerrarVenta({
  abierta,
  alCerrar,
  cliente,
  nombre,
  datos,
  alListo,
  despues,
}: {
  abierta: boolean;
  alCerrar: () => void;
  /** El id. */
  cliente: string;
  /** Cómo se llama, para el título. */
  nombre: string;
  /** Los de `datosDelCierre`, si la pantalla ya los tiene. */
  datos?: DatosCierre;
  /** Después de guardar, con la ventana ya cerrada. */
  alListo?: () => void;
  /** «Lo anoto después»: al soltarlo en Cerró sin saber en cuánto. La ventana se cierra sola. */
  despues?: () => void;
}) {
  const [corrige, setCorrige] = useState(false);
  const formulario = (d: DatosCierre) => (
    <Campos
      d={d}
      alListo={() => {
        alCerrar();
        alListo?.();
      }}
      salir={
        despues
          ? {
              texto: "Lo anoto después",
              hacer: () => {
                alCerrar();
                despues();
              },
            }
          : { texto: "Cancelar", hacer: alCerrar }
      }
    />
  );
  return (
    <Dialogo abierto={abierta} alCerrar={alCerrar} titulo={(datos ? seCorrige(datos) : corrige) ? `Cambiar el cierre de ${nombre}` : `${nombre} cerró`} ancho="grande">
      {datos ? formulario(datos) : <Pedidos cliente={cliente} alLlegar={(d) => setCorrige(seCorrige(d))} pintar={formulario} />}
    </Dialogo>
  );
}

function Pedidos({ cliente, alLlegar, pintar }: { cliente: string; alLlegar: (d: DatosCierre) => void; pintar: (d: DatosCierre) => React.ReactNode }) {
  const [datos, setDatos] = useState<DatosCierre | null>(null);
  const [fallo, setFallo] = useState(false);
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    const corte = new AbortController();
    const pedir = async () => {
      try {
        const r = await fetch(`/panel/clientes/${encodeURIComponent(cliente)}/para-cerrar`, { cache: "no-store", signal: corte.signal });
        // Con la sesión vencida el servidor manda a la entrada: eso llega bien, pero no es lo que se pidió.
        if (!r.ok || r.redirected) throw new Error(String(r.status));
        const d = (await r.json()) as DatosCierre;
        if (corte.signal.aborted) return;
        setDatos(d);
        alLlegar(d);
      } catch {
        if (!corte.signal.aborted) setFallo(true);
      }
    };
    void pedir();
    return () => corte.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `alLlegar` es otra en cada dibujo: no hay que volver a pedirlos por eso
  }, [cliente, intento]);

  if (datos) return pintar(datos);
  if (!fallo) {
    return (
      <p className="u-cliente-cerrar-espera" role="status">
        Un momento…
      </p>
    );
  }
  return (
    <div className="u-nota" data-tono="rojo" role="alert">
      <span>No pude traer sus datos. Revisa tu conexión.</span>
      <button
        type="button"
        className="u-boton"
        data-tamano="chico"
        onClick={() => {
          setFallo(false);
          setIntento((n) => n + 1);
        }}
      >
        Volver a intentarlo
      </button>
    </div>
  );
}

const opcionDe = (c: CasaParaCerrar): OpcionElegir => ({
  valor: c.id,
  nombre: c.titulo,
  detalle: [c.aviso, c.precio && textoPrecio(c.precio, c.moneda), c.zona].filter(Boolean).join(" · "),
  buscar: c.codigo,
  grupo: c.suya ? "Le interesan o las visitó" : c.estado === "activa" || c.estado === "reservada" ? "Las demás" : "Ya no están en oferta",
  ...(c.foto === undefined ? {} : { foto: c.foto }),
});

function Campos({ d, alListo, salir }: { d: DatosCierre; alListo: () => void; salir: { texto: string; hacer: () => void } }) {
  const corrige = seCorrige(d);
  const [casa, setCasa] = useState(d.casa ?? "");
  /** El precio que se propone por esa casa; `vez` vuelve a dibujar el campo al cambiarla. */
  const [propuesto, setPropuesto] = useState(() => ({ ...precioPropuesto(d, d.casa), vez: 0 }));
  const [escrito, setEscrito] = useState({ precio: propuesto.precio, moneda: propuesto.moneda, comision: "" });
  /** Ya escribió el precio: cambiar de casa no se lo quita. */
  const [suyo, setSuyo] = useState(false);
  // Al corregir no viene nada marcado: arreglar un número no tiene por qué cancelar una visita.
  const [marcas, setMarcas] = useState({ casa: !corrige, visitas: !corrige, quitar: true, recomiende: !corrige });
  const marcar = (cambio: Partial<typeof marcas>) => setMarcas((m) => ({ ...m, ...cambio }));

  const elegida = d.casas.find((c) => c.id === casa) ?? null;
  const operacion = operacionDe(d, casa || null);
  const alquiler = operacion === "alquiler";
  const porMarcar = !!elegida && elegida.estado !== "vendida" && elegida.estado !== "alquilada";
  const visitas = visitasDelCierre(d, casa || null);
  const quieren = d.quieren[casa] ?? [];
  // Un cliente tiene un solo recordatorio: pedirle un recomendado reemplaza al que había.
  const pideRecomendado = !(corrige && d.recordatorio);
  const cuenta = cuentaDelCierre(d, { casa: casa || null, ...escrito });
  const previa = previaComision({ ...escrito, comisionPct: d.comisionPct, operacion, actual: cierreActual(d) });

  const elegirCasa = (id: string) => {
    setCasa(id);
    if (suyo) return;
    const p = precioPropuesto(d, id || null);
    setPropuesto((antes) => ({ ...p, vez: antes.vez + 1 }));
    setEscrito((e) => ({ ...e, ...p }));
  };

  return (
    <Formulario accion={cerrarVenta} alDeshacer={deshacerCambio} alListo={alListo} className="u-cliente-cerrar">
      <input type="hidden" name="cliente" value={d.cliente} />
      <CampoElegir
        nombre="casa"
        etiqueta={alquiler ? "¿Cuál casa alquiló?" : "¿Cuál casa compró?"}
        opciones={d.casas.map(opcionDe)}
        valor={d.casa ?? ""}
        marcador="Ninguna de mis casas"
        sinResultados="No tienes una casa con ese nombre."
        alCambiar={elegirCasa}
      />
      <div
        className="u-cliente-cerrar-cuerpo"
        onChange={(e) => {
          const campo = e.target;
          if (!(campo instanceof HTMLInputElement || campo instanceof HTMLSelectElement)) return;
          if (campo.name === "precio") setSuyo(true);
          if (campo.name === "precio" || campo.name === "comision") setEscrito((x) => ({ ...x, [campo.name]: campo.value }));
          if (campo.name === "moneda") setEscrito((x) => ({ ...x, moneda: monedaDe(campo.value) }));
        }}
      >
        <div className="u-cliente-cerrar-campos">
          <CampoDinero key={propuesto.vez} nombre="precio" nombreMoneda="moneda" etiqueta={alquiler ? "Renta de cada mes" : "Precio final"} valor={propuesto.precio} moneda={propuesto.moneda} />
          <CampoTexto
            nombre="comision"
            etiqueta={etiquetaComision(d.comisionPct, operacion)}
            modo="decimal"
            ayuda={previa?.error ? <span className="u-cliente-cerrar-ojo">{previa.texto}</span> : previa?.texto}
          />
          <CampoTexto nombre="fecha" etiqueta="¿Qué día cerró?" tipo="date" valor={d.cierre?.dia ?? d.hoy} tope={d.hoy} />
        </div>
        {cuenta ? (
          <Cuenta filas={cuenta} moneda={escrito.moneda} />
        ) : (
          <p className="u-cliente-cuenta u-cliente-cerrar-falta">Escribe {escrito.precio.trim() ? "el precio completo" : alquiler ? "la renta" : "el precio final"} y aquí ves cuánto ganas.</p>
        )}
      </div>

      {(porMarcar || visitas.length > 0 || d.recordatorio || pideRecomendado) && (
        <fieldset className="u-cliente-cerrar-ademas">
          <legend className="u-campo-nombre">Al guardar, también</legend>
          {porMarcar && (
            <Marca nombre="casa_cerrada" marcada={marcas.casa} alCambiar={(casa) => marcar({ casa })} etiqueta={`Marcar la casa como ${alquiler ? "alquilada" : "vendida"}`}>
              Deja de ofrecerse a otros clientes.
            </Marca>
          )}
          {visitas.length > 0 && (
            <Marca
              nombre="cancelar_visitas"
              marcada={marcas.visitas}
              alCambiar={(visitas) => marcar({ visitas })}
              etiqueta={visitas.length === 1 ? "Cancelar la visita que tenía" : `Cancelar las ${visitas.length} visitas que tenía`}
            >
              {conPunto(`Es ${enLista(visitas.map((v) => `el ${v.cuando}`))}`.replace(/^Es (?=.* y el )/, "Son "))} No se le escribe.
            </Marca>
          )}
          {!corrige && d.recordatorio && (
            <Marca marcada={marcas.quitar} alCambiar={(quitar) => marcar(quitar ? { quitar } : { quitar, recomiende: false })} etiqueta="Quitar el recordatorio que tenía">
              {conPunto(`Era para ${d.recordatorio}`)}
            </Marca>
          )}
          {pideRecomendado && (
            <Marca
              nombre="seguimiento_dias"
              valor="30"
              marcada={marcas.recomiende}
              alCambiar={(recomiende) => marcar(recomiende ? { recomiende, quitar: true } : { recomiende })}
              etiqueta="Recordarme en 30 días pedirle que me recomiende"
            />
          )}
          {!corrige && d.recordatorio && !marcas.quitar && <input type="hidden" name="dejar_recordatorio" value="si" />}
        </fieldset>
      )}
      {quieren.length > 0 && (
        <p className="u-nota">
          <span>
            {quieren.length === 1 ? "También la quiere" : "También la quieren"} <strong>{enLista(quieren)}</strong>: {quieren.length === 1 ? "cuéntale" : "cuéntales"} que ya se {alquiler ? "alquiló" : "vendió"}.
          </span>
        </p>
      )}

      <div className="u-cliente-cerrar-botones">
        <button type="button" className="u-boton" onClick={salir.hacer}>
          {salir.texto}
        </button>
        <BotonEnviar tipo="primario" texto={corrige ? "Guardar los cambios" : alquiler ? "Anotar el alquiler" : "Anotar la venta"} pendiente="Guardando…" />
      </div>
    </Formulario>
  );
}

/** Como la `Casilla` del kit, pero la maneja la ventana: marcar una puede desmarcar otra. */
function Marca({
  nombre,
  valor = "si",
  marcada,
  alCambiar,
  etiqueta,
  children,
}: {
  nombre?: string;
  valor?: string;
  marcada: boolean;
  alCambiar: (v: boolean) => void;
  etiqueta: string;
  children?: React.ReactNode;
}) {
  return (
    <label className="u-casilla">
      <input type="checkbox" className="u-casilla-marca" name={nombre} value={valor} checked={marcada} onChange={(e) => alCambiar(e.target.checked)} />
      <span className="u-casilla-texto">
        <span className="u-casilla-nombre">{etiqueta}</span>
        {children && <span className="u-suave">{children}</span>}
      </span>
    </label>
  );
}
