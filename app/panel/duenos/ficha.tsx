"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { telefonoBonito } from "@/lib/crm/perfil";
import { fechaCortaEn } from "@/lib/formato";
import { haceCuanto, MAX_NOTAS_DUENO, medidorConfianza, nombreEtapa } from "@/lib/panel/duenos";
import { porDueno, validarDatosDueno, type DatosDueno } from "@/lib/panel/duenos-guardado";
import { aQuien, medidasDueno, porMetro, precioDueno, quePlegar, queSigue, type DuenoVista } from "@/lib/panel/duenos-lista";
import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";
import { bien } from "@/lib/panel/resultado";
import { telefonoE164 } from "@/lib/whatsapp/telefono";
import { BotonEnviar } from "../boton-enviar";
import { IconoAlerta, IconoEnlace, IconoTelefono } from "../iconos";
import { avisar } from "../ui/aviso-flotante";
import { CampoArea, CampoTexto } from "../ui/campos";
import { Formulario } from "../ui/formulario";
import { Hoja } from "../ui/hoja";
import { BotonEnlace, Dato, Datos, Enlace, Fila, Lista, Medidor, Nota } from "../ui/piezas";
import { guardarDueno, textoDelDueno } from "./acciones";
import { useDuenos } from "./contexto";
import { FotosDueno, InstagramDueno } from "./fotos";
import { MensajesDueno } from "./mensajes";
import { BotonDueno, ChipDueno, DesdeCuando, MenuDueno, Razones, tituloDe } from "./piezas";

// La ficha de un dueño, al lado de la lista (en el teléfono, a pantalla completa): `#dueno-<id>` la abre. Las acciones de su etapa
// quedan fijas abajo.

export function FichaDueno({ id, aMensajes, alCerrar }: { id: string | null; /** Abrirla en los mensajes de Patty y pedirlos. */ aMensajes: boolean; alCerrar: () => void }) {
  const { duenos } = useDuenos();
  const d = duenos.find((x) => x.id === id) ?? null;
  const falta = id !== null && !d;
  useEffect(() => {
    if (!falta) return;
    avisar({ texto: "Ese dueño ya no está en tu lista.", tono: "mal" });
    alCerrar();
  }, [falta, alCerrar]);
  return (
    <Hoja abierta={!!d} alCerrar={alCerrar} titulo={d?.nombre?.trim() || "Ficha del dueño"}>
      {d && <Ficha key={d.id} d={d} aMensajes={aMensajes} />}
    </Hoja>
  );
}

function Seccion({
  titulo,
  id,
  plegada = false,
  resumen,
  children,
}: {
  titulo: string;
  id?: string;
  /** Solo su título, con el resumen al lado; lo demás, al tocarlo. */
  plegada?: boolean;
  resumen?: string;
  children: React.ReactNode;
}) {
  const suyo = useId();
  const cabeza = (
    <h3 className="u-duenos-seccion-titulo" id={suyo}>
      {titulo}
    </h3>
  );
  if (plegada)
    return (
      <details className="u-duenos-plegado" id={id}>
        <summary className="u-duenos-plegado-cabeza">
          {cabeza}
          {resumen && <span className="u-suave u-chico">{resumen}</span>}
        </summary>
        <div className="u-duenos-plegado-cuerpo">{children}</div>
      </details>
    );
  return (
    <section className="u-duenos-seccion" aria-labelledby={suyo} id={id}>
      {cabeza}
      {children}
    </section>
  );
}

function Ficha({ d, aMensajes }: { d: DuenoVista; aMensajes: boolean }) {
  const { ahora, zona, marca } = useDuenos();
  const { principal, segunda } = queSigue(d, ahora, zona);
  const m = medidorConfianza(d.puntaje, d.esDueno);
  const plegar = quePlegar(d.estado);
  const telefono = telefonoE164(d.telefono);
  const mensajes = useId();
  useEffect(() => {
    if (aMensajes) document.getElementById(mensajes)?.scrollIntoView({ block: "start" });
  }, [aMensajes, mensajes]);

  return (
    <div className="u-duenos-ficha">
      <FotosDueno fotos={d.fotos} titulo={tituloDe(d)} />

      <div className="u-duenos-ficha-cabeza">
        <h3 className="u-duenos-ficha-titulo">{tituloDe(d)}</h3>
        {d.lugar && <p className="u-suave">{d.lugar}</p>}
        <p className="u-duenos-ficha-precio">
          <strong className="u-num">{precioDueno(d) ?? "Sin precio"}</strong>
          <span className="u-suave">{[medidasDueno(d), porMetro(d)].filter(Boolean).join(" · ")}</span>
        </p>
        <div className="u-duenos-ficha-chips">
          <ChipDueno d={d} />
          <DesdeCuando d={d} />
          {telefono && (
            <BotonEnlace href={`tel:${telefono}`} chico Icono={IconoTelefono} etiqueta={`Llamar ${aQuien(d)}`}>
              Llamar
            </BotonEnlace>
          )}
          <BotonEnlace href={d.url} fuera chico Icono={IconoEnlace} dataPatty="duenos-ver-e24">
            Ver en Encuentra24
          </BotonEnlace>
        </div>
      </div>

      <Seccion titulo="Lo que dice el anuncio">
        <TextoDelAnuncio d={d} />
      </Seccion>

      <Seccion titulo="Sus datos">
        <SusDatos d={d} />
      </Seccion>

      <Seccion titulo="Por qué creemos que es el dueño" plegada={plegar.razones} resumen={m.etiqueta}>
        <div className="u-duenos-seguro" data-tono={m.tono}>
          <p className="u-duenos-seguro-texto">
            <strong>{m.etiqueta}</strong>
            {m.pct !== null && <span className="u-suave u-num">{m.pct} de 100</span>}
          </p>
          {m.pct !== null && <Medidor pct={m.pct} etiqueta="Qué tan seguro es que sea el dueño" tono={m.tono === "ambar" ? "ambar" : undefined} />}
        </div>
        <Razones d={d} />
      </Seccion>

      <Seccion titulo="Mensajes para escribirle" id={mensajes} plegada={plegar.mensajes && !aMensajes}>
        <MensajesDueno d={d} deUna={aMensajes} />
      </Seccion>

      {d.fotos[0] && (
        <Seccion titulo="Así se vería en tu Instagram" plegada>
          <InstagramDueno foto={d.fotos[0]} marca={marca} precio={precioDueno(d)} lugar={d.lugar} alquiler={d.operacion === "alquiler"} />
        </Seccion>
      )}

      {d.buscan.length > 0 && (
        <Seccion titulo={d.buscan.length === 1 ? "Un cliente tuyo busca algo así" : `${d.buscan.length} clientes tuyos buscan algo así`}>
          <Lista>
            {d.buscan.map((c) => (
              <Fila key={c.id} href={`/panel/clientes/${c.id}`} titulo={c.nombre} detalle={c.busca} />
            ))}
          </Lista>
        </Seccion>
      )}

      <Seccion titulo="Cómo va">
        <Datos columnas={2}>
          <Dato nombre="Encontrado">
            <Fecha iso={d.creadoAt} ahora={ahora} zona={zona} />
          </Dato>
          {d.estado !== "nuevo" && (
            <Dato nombre={d.estado === "descartado" ? "Quitado de la lista" : `En «${nombreEtapa(d.estado)}» desde`}>
              <Fecha iso={d.estadoAt} ahora={ahora} zona={zona} />
            </Dato>
          )}
          {d.estado === "descartado" && d.caida && <Dato nombre="Llegó hasta">{nombreEtapa(d.caida)}</Dato>}
          {d.casa && (
            <Dato nombre="En Mis casas">
              <Link href={`/panel/propiedades/${d.casa.id}`} className="u-enlace">
                {d.casa.titulo}
              </Link>
            </Dato>
          )}
        </Datos>
      </Seccion>

      <div className="u-duenos-ficha-pie" role="group" aria-label="Qué sigue">
        <BotonDueno d={d} accion={principal} tipo="primario" corto="angosto" />
        <BotonDueno d={d} accion={segunda} corto="angosto" />
        <MenuDueno d={d} enFicha />
      </div>
    </div>
  );
}

/** Lo escrito y sin guardar: cerrar la ficha o recargar la página no lo pierde. */
const SIN_GUARDAR = porDueno("datos", validarDatosDueno);
const distintos = (a: DatosDueno, b: DatosDueno) => (Object.keys(a) as (keyof DatosDueno)[]).some((campo) => a[campo].trim() !== b[campo].trim());

/** Deshacer es guardar lo de antes: el aviso dice que volvió, no «Guardé…» otra vez. */
async function devolverDatos(f: FormData) {
  const r = await guardarDueno(f);
  return r.ok ? bien("Listo: sus datos quedaron como estaban.") : r;
}

function SusDatos({ d }: { d: DuenoVista }) {
  const guardados: DatosDueno = { telefono: d.telefono ? telefonoBonito(d.telefono) : "", nombre: d.nombre ?? "", notas: d.notas ?? "" };
  const [escritos, setEscritos] = useState(() => {
    const e = SIN_GUARDAR.leer(d.id);
    return e && distintos(e, guardados) ? e : null;
  });
  const [falta, setFalta] = useState(escritos !== null);
  // Al guardar o deshacer cambian los datos del dueño: desde ahí manda lo guardado.
  const version = JSON.stringify(guardados);
  const [vista, setVista] = useState(version);
  if (vista !== version) {
    setVista(version);
    setEscritos(null);
    setFalta(false);
  }
  const valores = escritos ?? guardados;

  const alEscribir = (e: React.FormEvent<HTMLDivElement>) => {
    const form = e.currentTarget.querySelector("form");
    if (!form) return;
    const f = new FormData(form);
    const texto = (campo: keyof DatosDueno) => String(f.get(campo) ?? "");
    const ahora: DatosDueno = { telefono: texto("telefono"), nombre: texto("nombre"), notas: texto("notas") };
    const cambio = distintos(ahora, guardados);
    SIN_GUARDAR.guardar(d.id, cambio ? ahora : null);
    setFalta(cambio);
  };
  const alListo = () => {
    SIN_GUARDAR.guardar(d.id, null);
    setFalta(false);
  };

  return (
    <div onInput={alEscribir}>
      <Formulario accion={guardarDueno} alDeshacer={devolverDatos} alListo={alListo} className="u-campos" etiqueta="Datos del dueño">
        <input type="hidden" name="lead" value={d.id} />
        <div className="u-campos" data-columnas="2">
          <CampoTexto nombre="telefono" etiqueta="Teléfono" tipo="tel" modo="tel" maximo={40} valor={valores.telefono} marcador="8888-1234" />
          <CampoTexto nombre="nombre" etiqueta="Nombre" maximo={120} valor={valores.nombre} marcador="Ana Mora" />
        </div>
        <CampoArea nombre="notas" etiqueta="Notas" renglones={3} maximo={MAX_NOTAS_DUENO} valor={valores.notas} marcador="Lo que te dijo, cuándo lo puedes llamar, qué comisión acepta…" />
        <div className="u-duenos-mensajes-pie">
          <BotonEnviar texto="Guardar" pendiente="Guardando…" tipo="normal" />
          {falta && <span className="u-suave u-chico">Tienes cambios sin guardar</span>}
        </div>
      </Formulario>
    </div>
  );
}

function Fecha({ iso, ahora, zona }: { iso: string; ahora: number; zona: string }) {
  return (
    <>
      {fechaCortaEn(iso, zona)} <span className="u-suave u-chico u-duenos-hace">{haceCuanto(iso, ahora, zona)}</span>
    </>
  );
}

/** Los textos ya pedidos: abrir otra vez la misma ficha no los vuelve a pedir. */
const TEXTOS = new Map<string, string | null>();

function TextoDelAnuncio({ d }: { d: DuenoVista }) {
  const id = useId();
  const [texto, setTexto] = useState<string | null | undefined>(() => TEXTOS.get(d.id));
  const [falla, setFalla] = useState<{ texto: string; vieja?: boolean } | null>(null);
  const [vez, setVez] = useState(0);
  const [entero, setEntero] = useState(false);
  useEffect(() => {
    if (TEXTOS.has(d.id)) return;
    let vigente = true;
    textoDelDueno(d.id).then(
      (r) => {
        if (r.ok) TEXTOS.set(d.id, r.texto);
        if (!vigente) return;
        if (r.ok) setTexto(r.texto);
        else setFalla({ texto: r.motivo });
      },
      (e: unknown) =>
        vigente && setFalla(clasificarFalla(e) === "vieja" ? { texto: mensajeDeFalla("vieja"), vieja: true } : { texto: "No pude leer el texto del anuncio. Revisa tu conexión." }),
    );
    return () => {
      vigente = false;
    };
  }, [d.id, vez]);

  if (falla)
    return (
      <Nota tono="ambar" Icono={IconoAlerta} rol="status">
        {falla.texto}{" "}
        <button
          type="button"
          className="u-enlace"
          onClick={() => {
            if (falla.vieja) return window.location.reload();
            setFalla(null);
            setVez((n) => n + 1);
          }}
        >
          {falla.vieja ? "Recargar la página" : "Volver a intentarlo"}
        </button>
      </Nota>
    );
  if (texto === undefined) return <span className="u-hueso" style={{ height: 66 }} role="status" aria-label="Leyendo el anuncio" />;
  if (texto === null)
    return (
      <p className="u-suave">
        Este anuncio llegó sin texto. <Enlace href={d.url} fuera>Míralo en Encuentra24</Enlace>
      </p>
    );
  const largo = texto.length > 420 || texto.split("\n").length > 6;
  return (
    <>
      <p className="u-duenos-anuncio" id={id} data-corto={largo && !entero ? "si" : undefined}>
        {texto}
      </p>
      {largo && (
        <button type="button" className="u-enlace" aria-expanded={entero} aria-controls={id} onClick={() => setEntero((x) => !x)}>
          {entero ? "Ver menos" : "Leer todo"}
        </button>
      )}
    </>
  );
}
