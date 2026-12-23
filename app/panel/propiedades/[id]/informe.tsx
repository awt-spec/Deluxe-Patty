"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { elegidoDe, textoInforme, TOPES_INFORME, type ElegidoInforme, type InformeDueno } from "@/lib/fichas/informe-texto";
import { PERIODOS } from "@/lib/panel/periodos";
import { puedeCompartir } from "@/lib/redes/compartir";
import { EnlaceWhatsApp } from "../../conversaciones/enlace-whatsapp";
import { IconoAlerta, IconoAtras, IconoChats, IconoDocumento } from "../../iconos";
import { IconoDescargar } from "../../patty-iconos";
import { BotonCompartir, BotonCopiar } from "../../redes/copiar-compartir";
import { avisar } from "../../ui/aviso-flotante";
import { Dialogo } from "../../ui/dialogo";
import { Dato, Datos, Nota } from "../../ui/piezas";
import { pdfDelInforme, prepararInforme } from "../informe-acciones";

// Contarle al dueño cómo va su casa: se revisa lo que dice, y sale en PDF o como mensaje de su WhatsApp. Los nombres, los teléfonos y los
// montos de los compradores los quita el servidor (lib/fichas/informe-texto.ts) y aquí no llegan.

/** Los periodos que tienen sentido para un dueño. */
const CUALES = ["30", "90", "mes", "mes_pasado", "anio", "todo"];
const OPCIONES = PERIODOS.filter((p) => CUALES.includes(p.valor));

interface Renglon {
  id: string;
  texto: string;
  va: boolean;
  /** Por qué conviene leerlo antes de contarlo. */
  revisar: string | null;
}
type Parte = "comentarios" | "hecho" | "sigue";
interface Preparado {
  informe: InformeDueno;
  dueno: { nombre: string | null; telefono: string | null } | null;
  comentarios: Renglon[];
  hecho: Renglon[];
  sigue: Renglon[];
  comparacion: boolean;
}

const enRenglones = (lineas: string[], van: string[]): Renglon[] => lineas.map((texto, i) => ({ id: `${i}-${texto}`, texto, va: van.includes(texto), revisar: null }));

function alEmpezar(informe: InformeDueno, dueno: Preparado["dueno"]): Preparado {
  const e = elegidoDe(informe);
  return {
    informe,
    dueno,
    comentarios: informe.comentarios.map((c) => ({ ...c, va: e.comentarios.includes(c.texto) })),
    hecho: enRenglones(informe.hecho, e.hecho),
    sigue: enRenglones(informe.sigue, e.sigue),
    comparacion: e.comparacion,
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
  const [vista, setVista] = useState<"revisar" | "pdf" | "texto">("revisar");
  const [pdf, setPdf] = useState<{ url: string; archivo: File } | null>(null);
  const [armando, setArmando] = useState(false);
  const idPeriodo = useId();

  useEffect(() => {
    let vigente = true;
    prepararInforme(casa, periodo).then(
      (r) => {
        if (!vigente) return;
        if (r.ok) setPreparado(alEmpezar(r.informe, r.dueno));
        else setError(r.error);
      },
      (e: unknown) => {
        unstable_rethrow(e);
        if (vigente) setError("No pude preparar el informe. Revisa tu conexión y vuelve a intentarlo.");
      },
    );
    return () => {
      vigente = false;
    };
  }, [casa, periodo]);

  // El PDF vive en la memoria del navegador: se suelta al cambiarlo o al cerrar.
  useEffect(() => () => void (pdf && URL.revokeObjectURL(pdf.url)), [pdf]);

  if (error)
    return (
      <Nota tono="rojo" rol="alert" Icono={IconoAlerta}>
        {error}
      </Nota>
    );
  if (!preparado) return <Esperando texto="Juntando las visitas y lo que dijeron…" />;

  const cambiar = (parte: Parte, id: string, cambio: Partial<Renglon>) => setPreparado((p) => p && { ...p, [parte]: p[parte].map((r) => (r.id === id ? { ...r, ...cambio } : r)) });
  const verPdf = async () => {
    setArmando(true);
    try {
      const r = await pdfDelInforme({ id: casa, periodo, ...elegidoAhora(preparado) });
      if (!r.ok) return avisar({ texto: r.error, tono: "mal" });
      const bytes = Uint8Array.from(atob(r.datos), (c) => c.charCodeAt(0));
      const archivo = new File([bytes], r.nombre, { type: "application/pdf" });
      setPdf({ archivo, url: URL.createObjectURL(archivo) });
      setVista("pdf");
      if (r.aviso) avisar({ texto: r.aviso });
    } catch (e) {
      unstable_rethrow(e);
      avisar({ texto: "No pude armar el PDF. Revisa tu conexión y vuelve a intentarlo.", tono: "mal" });
    } finally {
      setArmando(false);
    }
  };

  if (vista === "pdf" && pdf) return <VerPdf {...pdf} alVolver={() => setVista("revisar")} />;
  if (vista === "texto") return <ParaWhatsApp preparado={preparado} alVolver={() => setVista("revisar")} />;

  const { informe } = preparado;
  return (
    <div className="u-casa-informe-forma">
      <label className="u-campo" htmlFor={idPeriodo}>
        <span className="u-campo-nombre">¿De qué fechas?</span>
        <select
          id={idPeriodo}
          className="u-entrada"
          value={periodo}
          onChange={(e) => {
            setPreparado(null);
            setPeriodo(e.target.value);
          }}
        >
          {OPCIONES.map((p) => (
            <option key={p.valor} value={p.valor}>
              {p.nombre}
            </option>
          ))}
        </select>
        <span className="u-suave">{informe.periodo}</span>
      </label>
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
      <p className="u-suave">No lleva nombres, teléfonos ni ofertas con nombre de los compradores. Si cambias algo, no los agregues.</p>
      <div className="u-dialogo-botones u-casa-pegados">
        <button type="button" className="u-boton" onClick={() => setVista("texto")}>
          <IconoChats tamano={18} />
          Texto para WhatsApp
        </button>
        <button type="button" className="u-boton" data-tipo="primario" disabled={armando} onClick={() => void verPdf()}>
          <IconoDocumento tamano={18} />
          {armando ? "Armando el PDF…" : "Ver el PDF"}
        </button>
      </div>
    </div>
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
  return (
    <fieldset className="u-casa-renglones">
      <legend className="u-campo-nombre">{titulo}</legend>
      {renglones.length === 0 && <p className="u-suave">{vacio}</p>}
      {renglones.map((r, i) => (
        <div key={r.id} className="u-casa-renglon" data-va={r.va ? "si" : "no"}>
          <label className="u-casa-casilla">
            <input type="checkbox" className="u-casilla-marca" checked={r.va} onChange={(e) => cambiar(parte, r.id, { va: e.target.checked })} aria-label={`Contarle esto: ${r.texto}`} />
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

function ParaWhatsApp({ preparado, alVolver }: { preparado: Preparado; alVolver: () => void }) {
  const { informe, dueno } = preparado;
  const [texto, setTexto] = useState(() => textoInforme(informe, elegidoAhora(preparado), dueno?.nombre ?? null));
  const id = useId();
  return (
    <div className="u-casa-informe-forma">
      <label className="u-campo" htmlFor={id}>
        <span className="u-campo-nombre">Lo que le llega al dueño</span>
        <textarea id={id} className="u-entrada" rows={14} value={texto} onChange={(e) => setTexto(e.target.value)} />
        <span className="u-suave">Lo mandas tú desde tu WhatsApp. {dueno?.telefono ? "" : "No tengo su teléfono: cópialo y pégalo en su chat."}</span>
      </label>
      <div className="u-dialogo-botones u-casa-pegados">
        <button type="button" className="u-boton" onClick={alVolver}>
          <IconoAtras tamano={18} />
          Cambiar algo
        </button>
        <BotonCopiar texto={texto} tipo={dueno?.telefono ? undefined : "primario"}>
          Copiar
        </BotonCopiar>
        {dueno?.telefono && (
          <EnlaceWhatsApp telefono={dueno.telefono} texto={texto} className="u-boton u-casa-principal">
            <IconoChats tamano={18} />
            Abrir su WhatsApp
          </EnlaceWhatsApp>
        )}
      </div>
    </div>
  );
}
