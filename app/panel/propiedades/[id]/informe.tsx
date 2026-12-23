"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useState, type Dispatch, type SetStateAction } from "react";
import { elegidoDe, TOPES_INFORME, type ElegidoInforme, type InformeDueno } from "@/lib/fichas/informe-texto";
import { PERIODOS } from "@/lib/panel/periodos";
import { puedeCompartir } from "@/lib/redes/compartir";
import { EnlaceWhatsApp } from "../../conversaciones/enlace-whatsapp";
import { IconoAlerta, IconoAtras, IconoChats, IconoDocumento } from "../../iconos";
import { IconoDescargar } from "../../patty-iconos";
import { BotonCompartir, BotonCopiar } from "../../redes/copiar-compartir";
import { avisar, avisarFalla } from "../../ui/aviso-flotante";
import { Dialogo } from "../../ui/dialogo";
import { Dato, Datos, Nota } from "../../ui/piezas";
import { pdfDelInforme, prepararInforme, textoDelInforme } from "../informe-acciones";

// Contarle al dueño cómo va su casa: se revisa lo que dice, y sale en PDF o como mensaje de su WhatsApp. Los nombres, los teléfonos y los
// montos de los compradores los quita el servidor (lib/fichas/informe-texto.ts) y aquí no llegan; por eso el PDF y el mensaje se arman allá,
// con lo que ella dejó, y se vuelven a limpiar.

/** Los periodos que tienen sentido para un dueño. */
const CUALES = ["30", "90", "mes", "mes_pasado", "anio", "todo"];
const OPCIONES = PERIODOS.filter((p) => CUALES.includes(p.valor));

interface Renglon {
  id: string;
  texto: string;
  va: boolean;
  /** Por qué conviene leerlo antes de contarlo. */
  revisar: string | null;
  /** Lo cambió ella: al elegir otras fechas se queda como lo dejó. */
  suyo?: boolean;
}
type Parte = "comentarios" | "hecho" | "sigue";
const TOPE: Record<Parte, number> = { comentarios: TOPES_INFORME.comentarios, hecho: TOPES_INFORME.lineas, sigue: TOPES_INFORME.lineas };
interface Preparado extends Record<Parte, Renglon[]> {
  periodo: string;
  informe: InformeDueno;
  dueno: { nombre: string | null; telefono: string | null } | null;
  comparacion: boolean;
}

function alEmpezar(periodo: string, informe: InformeDueno, dueno: Preparado["dueno"], antes: Preparado | null): Preparado {
  const e = elegidoDe(informe);
  const renglones = (parte: Parte, lista: { id: string; texto: string; revisar: string | null }[]): Renglon[] => {
    let van = 0;
    return lista
      .map((r) => antes?.[parte].find((x) => x.suyo && x.id === r.id) ?? { ...r, va: e[parte].includes(r.texto) })
      .map((r) => (r.va && ++van > TOPE[parte] ? { ...r, va: false } : r));
  };
  const lineas = (textos: string[]) => textos.map((texto, i) => ({ id: `${i}-${texto}`, texto, revisar: null }));
  return {
    periodo,
    informe,
    dueno,
    comentarios: renglones("comentarios", informe.comentarios),
    hecho: renglones("hecho", lineas(informe.hecho)),
    sigue: renglones("sigue", lineas(informe.sigue)),
    comparacion: e.comparacion && (antes?.comparacion ?? true),
  };
}

const losQueVan = (r: Renglon[]) => r.filter((x) => x.va && x.texto.trim()).map((x) => x.texto.trim());
const elegidoAhora = (p: Preparado): ElegidoInforme => ({ comentarios: losQueVan(p.comentarios), hecho: losQueVan(p.hecho), sigue: losQueVan(p.sigue), comparacion: p.comparacion });

export function InformeParaElDueno({ abierto, alCerrar, casa }: { abierto: boolean; alCerrar: () => void; casa: string }) {
  return (
    <Dialogo abierto={abierto} alCerrar={alCerrar} titulo="Informe para el dueño" ancho="grande">
      <Informe casa={casa} />
    </Dialogo>
  );
}

function Informe({ casa }: { casa: string }) {
  const [periodo, setPeriodo] = useState("30");
  const [preparado, setPreparado] = useState<Preparado | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  const [vista, setVista] = useState<"revisar" | "pdf" | "texto">("revisar");
  // `de`: con qué se armó. Si vuelve sin cambiar nada, se ve otra vez el mismo (y el mensaje, con lo que ya le corrigió).
  const [pdf, setPdf] = useState<{ de: string; url: string; archivo: File } | null>(null);
  const [mensaje, setMensaje] = useState<{ de: string; texto: string } | null>(null);
  const [armando, setArmando] = useState<"pdf" | "texto" | null>(null);
  const idPeriodo = useId();

  useEffect(() => {
    let vigente = true;
    prepararInforme(casa, periodo).then(
      (r) => {
        if (!vigente) return;
        if (r.ok) setPreparado((antes) => alEmpezar(periodo, r.informe, r.dueno, antes));
        else setError(r.error);
      },
      (e: unknown) => {
        unstable_rethrow(e);
        if (vigente) setError("No pude preparar el informe. Revisa tu conexión.");
      },
    );
    return () => {
      vigente = false;
    };
  }, [casa, periodo, vez]);

  // El PDF vive en la memoria del navegador: se suelta al cambiarlo o al cerrar.
  useEffect(() => () => void (pdf && URL.revokeObjectURL(pdf.url)), [pdf]);

  const listo = preparado?.periodo === periodo ? preparado : null;
  const armar = async (que: "pdf" | "texto") => {
    if (!listo) return;
    const elegido = elegidoAhora(listo);
    const de = JSON.stringify([periodo, elegido]);
    if ((que === "pdf" ? pdf : mensaje)?.de === de) return setVista(que);
    setArmando(que);
    try {
      const r = await (que === "pdf" ? pdfDelInforme : textoDelInforme)({ id: casa, periodo, ...elegido });
      if (!r.ok) return avisar({ texto: r.error, tono: "mal" });
      if ("datos" in r) {
        const archivo = new File([Uint8Array.from(atob(r.datos), (c) => c.charCodeAt(0))], r.nombre, { type: "application/pdf" });
        setPdf({ de, archivo, url: URL.createObjectURL(archivo) });
      } else setMensaje({ de, texto: r.texto });
      setVista(que);
      if (r.aviso) avisar({ texto: r.aviso });
    } catch (e) {
      unstable_rethrow(e);
      avisarFalla(e, `No pude armar el ${que === "pdf" ? "PDF" : "mensaje"}. Revisa tu conexión y vuelve a intentarlo.`);
    } finally {
      setArmando(null);
    }
  };

  const alVolver = () => setVista("revisar");
  if (vista === "pdf" && pdf) return <VerPdf {...pdf} alVolver={alVolver} />;
  if (vista === "texto" && mensaje) return <ParaWhatsApp texto={mensaje.texto} alCambiar={(texto) => setMensaje({ ...mensaje, texto })} telefono={preparado?.dueno?.telefono ?? null} alVolver={alVolver} />;

  return (
    <div className="u-casa-informe-forma">
      <label className="u-campo" htmlFor={idPeriodo}>
        <span className="u-campo-nombre">¿De qué fechas?</span>
        <select
          id={idPeriodo}
          className="u-entrada"
          value={periodo}
          onChange={(e) => {
            setError(null);
            setPeriodo(e.target.value);
          }}
        >
          {OPCIONES.map((p) => (
            <option key={p.valor} value={p.valor}>
              {p.nombre}
            </option>
          ))}
        </select>
        {listo && <span className="u-suave">{listo.informe.periodo}</span>}
      </label>
      {error ? (
        <Nota tono="rojo" rol="alert" Icono={IconoAlerta}>
          <p>{error}</p>
          <button
            type="button"
            className="u-boton"
            data-tamano="chico"
            onClick={() => {
              setError(null);
              setVez((v) => v + 1);
            }}
          >
            Volver a intentarlo
          </button>
        </Nota>
      ) : listo ? (
        <LoQueDice preparado={listo} setPreparado={setPreparado} armando={armando} armar={armar} />
      ) : (
        <Esperando texto="Juntando las visitas y lo que dijeron…" />
      )}
    </div>
  );
}

function LoQueDice({
  preparado,
  setPreparado,
  armando,
  armar,
}: {
  preparado: Preparado;
  setPreparado: Dispatch<SetStateAction<Preparado | null>>;
  armando: "pdf" | "texto" | null;
  armar: (que: "pdf" | "texto") => Promise<void>;
}) {
  const { informe } = preparado;
  const cambiar = (parte: Parte, id: string, cambio: Partial<Renglon>) =>
    setPreparado((p) => p && { ...p, [parte]: p[parte].map((r) => (r.id === id ? { ...r, ...cambio, suyo: true } : r)) });
  return (
    <>
      {informe.antes.length > 0 && (
        <Nota tono="ambar" Icono={IconoAlerta}>
          <b>Antes de mandarlo</b>
          <ul className="u-casa-antes">
            {informe.antes.map((a) => (
              <li key={a} className="u-casa-texto">{a}</li>
            ))}
          </ul>
        </Nota>
      )}
      <Datos columnas={3}>
        {informe.cifras.map((c) => (
          <Dato key={c.id} nombre={c.etiqueta}>
            <span className="u-num">{c.valor}</span>
            {c.detalle && <small className="u-casa-celda-apoyo">{c.detalle}</small>}
          </Dato>
        ))}
      </Datos>
      <Renglones titulo="Qué dijeron quienes la vieron" parte="comentarios" renglones={preparado.comentarios} letras={TOPES_INFORME.letras} cambiar={cambiar} vacio="En estas fechas nadie dejó un comentario anotado." />
      <Renglones titulo="Lo que hicimos" parte="hecho" renglones={preparado.hecho} letras={TOPES_INFORME.letrasLinea} cambiar={cambiar} />
      {informe.comparacion && (
        <fieldset className="u-casa-renglones">
          <legend className="u-campo-nombre">El precio</legend>
          <label className="u-casa-renglon u-casa-renglon-solo">
            <input type="checkbox" className="u-casilla-marca" checked={preparado.comparacion} onChange={(e) => setPreparado((p) => p && { ...p, comparacion: e.target.checked })} aria-label="Contarle cómo está de precio" />
            <span>{informe.comparacion}</span>
          </label>
        </fieldset>
      )}
      <Renglones titulo="Lo que sigue" parte="sigue" renglones={preparado.sigue} letras={TOPES_INFORME.letrasLinea} cambiar={cambiar} />
      <p className="u-suave">No lleva nombres, teléfonos ni cuánto ofrecieron los compradores. Si escribes alguno, intento quitarlo: léelo antes de mandarlo.</p>
      <div className="u-dialogo-botones u-casa-pegados">
        <button type="button" className="u-boton" disabled={armando !== null} onClick={() => void armar("texto")}>
          <IconoChats tamano={18} />
          {armando === "texto" ? "Armando el mensaje…" : "Texto para WhatsApp"}
        </button>
        <button type="button" className="u-boton" data-tipo="primario" disabled={armando !== null} onClick={() => void armar("pdf")}>
          <IconoDocumento tamano={18} />
          {armando === "pdf" ? "Armando el PDF…" : "Ver el PDF"}
        </button>
      </div>
    </>
  );
}

export const Esperando = ({ texto }: { texto: string }) => (
  <div className="u-casa-esperando" role="status">
    <span className="u-suave">{texto}</span>
    <span className="u-hueso u-casa-hueso" />
    <span className="u-hueso u-casa-hueso" />
  </div>
);

function Renglones({
  titulo,
  parte,
  renglones,
  letras,
  cambiar,
  vacio,
}: {
  titulo: string;
  parte: Parte;
  renglones: Renglon[];
  letras: number;
  cambiar: (parte: Parte, id: string, cambio: Partial<Renglon>) => void;
  vacio?: string;
}) {
  if (renglones.length === 0 && !vacio) return null;
  const caben = renglones.filter((r) => r.va).length < TOPE[parte];
  return (
    <fieldset className="u-casa-renglones">
      <legend className="u-campo-nombre">{titulo}</legend>
      {renglones.length === 0 && <p className="u-suave">{vacio}</p>}
      {!caben && renglones.length > TOPE[parte] && <p className="u-suave">Caben {TOPE[parte]}: para agregar otro, quita uno.</p>}
      {renglones.map((r, i) => (
        <div key={r.id} className="u-casa-renglon" data-va={r.va ? "si" : "no"}>
          <label className="u-casa-casilla">
            <input type="checkbox" className="u-casilla-marca" checked={r.va} disabled={!r.va && !caben} onChange={(e) => cambiar(parte, r.id, { va: e.target.checked })} aria-label={`Contarle esto: ${r.texto}`} />
          </label>
          <div className="u-casa-renglon-texto">
            <textarea className="u-entrada" rows={Math.min(4, Math.max(1, Math.ceil(r.texto.length / 58)))} maxLength={letras} value={r.texto} onChange={(e) => cambiar(parte, r.id, { texto: e.target.value })} aria-label={`${titulo}, ${i + 1}`} />
            {r.revisar && <p className="u-casa-revisar">{r.revisar}</p>}
          </div>
        </div>
      ))}
    </fieldset>
  );
}

function VerPdf({ url, archivo, alVolver }: { url: string; archivo: File; alVolver: () => void }) {
  return (
    <div className="u-casa-informe-forma">
      <iframe src={url} title={archivo.name} className="u-casa-pdf u-solo-pc" />
      <Nota tono="verde" Icono={IconoDocumento}>
        El PDF está listo: {archivo.name}
      </Nota>
      <div className="u-dialogo-botones u-casa-pegados">
        <button type="button" className="u-boton" onClick={alVolver}>
          <IconoAtras tamano={18} />
          Cambiar algo
        </button>
        {puedeCompartir(navigator, archivo) && <BotonCompartir que={archivo} alternativa="Usa «Descargar»." />}
        <a href={url} download={archivo.name} className="u-boton" data-tipo="primario">
          <IconoDescargar tamano={18} />
          Descargar
        </a>
      </div>
    </div>
  );
}

function ParaWhatsApp({ texto, alCambiar, telefono, alVolver }: { texto: string; alCambiar: (texto: string) => void; telefono: string | null; alVolver: () => void }) {
  const id = useId();
  return (
    <div className="u-casa-informe-forma">
      <label className="u-campo" htmlFor={id}>
        <span className="u-campo-nombre">Lo que le llega al dueño</span>
        <textarea id={id} className="u-entrada" rows={14} value={texto} onChange={(e) => alCambiar(e.target.value)} />
        <span className="u-suave">Lo mandas tú desde tu WhatsApp. {telefono ? "" : "No tengo su teléfono: cópialo y pégalo en su chat. "}Si le agregas algo, sin nombres ni ofertas de los compradores.</span>
      </label>
      <div className="u-dialogo-botones u-casa-pegados">
        <button type="button" className="u-boton" onClick={alVolver}>
          <IconoAtras tamano={18} />
          Cambiar algo
        </button>
        <BotonCopiar texto={texto} tipo={telefono ? undefined : "primario"}>
          Copiar
        </BotonCopiar>
        {telefono && (
          <EnlaceWhatsApp telefono={telefono} texto={texto} className="u-boton u-casa-principal">
            <IconoChats tamano={18} />
            Abrir su WhatsApp
          </EnlaceWhatsApp>
        )}
      </div>
    </div>
  );
}
