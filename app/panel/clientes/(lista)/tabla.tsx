"use client";

import { useId, useState } from "react";
import { NIVEL_INTERES, porPartes, sinPartirHora, type FilaLista } from "@/lib/crm/lista-clientes";
import { ETAPAS, NOMBRE_ETAPA, type Etapa } from "@/lib/crm/perfil";
import { IconoChats, IconoMas, IconoTelefono } from "../../iconos";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { Chip, ChipEtapa, FotoRedonda, TONO_ETAPA } from "../../ui/piezas";
import { CeldaPrincipal, Tabla, type ColumnaTabla, type FilaTabla } from "../../ui/tabla";
import { useAcciones } from "./acciones-cliente";

// La tabla de Clientes. En la computadora, una fila por cliente con todo lo suyo; en el teléfono, tres renglones y dos botones. Lo que
// se toca en una fila (la etapa, el próximo paso, los tres puntos) se resuelve ahí mismo; lo demás abre su ficha.

export type Cuales = "activos" | "cerrados" | "perdidos";

/** Los anchos van en clientes.css: cambian con el espacio que haya. «Más» y «Reabrir» se leen en voz alta pero no se ven. */
const COLUMNAS: Record<Cuales, ColumnaTabla[]> = {
  activos: [
    { clave: "cliente", titulo: "Cliente", orden: "asc" },
    { clave: "interes", titulo: "Interés", orden: "desc", tel: "no" },
    { clave: "etapa", titulo: "Etapa", orden: "desc", tel: "no" },
    { clave: "busca", titulo: "Busca", tel: "no" },
    { clave: "casa", titulo: "Casa", orden: "asc", tel: "no" },
    { clave: "valor", titulo: "Valor", orden: "desc", lado: "derecha", tel: "no" },
    { clave: "contacto", titulo: "Último contacto", orden: "desc", tel: "no" },
    { clave: "paso", titulo: "Próximo paso", orden: "asc", tel: "no" },
    { clave: "mas", titulo: "Más", tel: "no" },
  ],
  cerrados: [
    { clave: "cliente", titulo: "Cliente", orden: "asc" },
    { clave: "casa", titulo: "Casa", orden: "asc", tel: "no" },
    { clave: "precio", titulo: "Precio final", orden: "desc", lado: "derecha", tel: "no" },
    { clave: "comision", titulo: "Tu comisión", orden: "desc", lado: "derecha", tel: "no" },
    { clave: "fecha", titulo: "Cerró", orden: "desc", tel: "no" },
    { clave: "tardo", titulo: "Desde que llegó", orden: "asc", tel: "no" },
    { clave: "mas", titulo: "Más", tel: "no" },
  ],
  perdidos: [
    { clave: "cliente", titulo: "Cliente", orden: "asc" },
    { clave: "motivo", titulo: "Por qué", orden: "asc", tel: "no" },
    { clave: "cuando", titulo: "Cuándo", orden: "desc", tel: "no" },
    { clave: "busca", titulo: "Qué buscaba", tel: "no" },
    { clave: "sirven", titulo: "Le sirven hoy", orden: "desc", tel: "no" },
    { clave: "reabrir", titulo: "Reabrir", tel: "no" },
    { clave: "mas", titulo: "Más", tel: "no" },
  ],
};

const cuantas = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const fichaDe = (f: FilaLista) => `/panel/clientes/${f.c.id}`;
/** El 506 no hace falta en una columna donde casi todos lo llevan; el de otro país sí se ve. */
const sinPais = (telefono: string) => telefono.replace(/^\+506 /, "");

export function TablaClientes({ filas, cuales, etiqueta }: { filas: FilaLista[]; cuales: Cuales; etiqueta: string }) {
  return (
    <div className="u-clientes-tabla" data-cuales={cuales}>
      {/* Con otras columnas es otra tabla: el orden que se había elegido ya no aplica. */}
      <Tabla key={cuales} columnas={COLUMNAS[cuales]} filas={filas.map((f) => aFila(f, cuales))} unidad={["cliente", "clientes"]} etiqueta={etiqueta} prefijo="t-" />
    </div>
  );
}

function aFila(f: FilaLista, cuales: Cuales): FilaTabla {
  const { c, cierre, perdida } = f;
  const comunes = {
    cliente: (
      <>
        <span className="u-solo-pc">
          <CeldaPrincipal
            href={fichaDe(f)}
            titulo={f.nombre}
            izquierda={<FotoRedonda nombre={c.nombre} telefono={c.telefono} tamano="chico" />}
            detalle={
              <>
                <span className="u-clientes-datos">{[c.nombre?.trim() && sinPais(f.telefono), f.origen].filter(Boolean).join(" · ")}</span>
                {/* Sin espacio para la columna, el último contacto sale aquí. */}
                {cuales === "activos" && f.contacto && (
                  <span className="u-clientes-contacto-aqui">
                    {f.contacto.texto} {f.contacto.hace}
                  </span>
                )}
              </>
            }
          />
        </span>
        <EnTelefono f={f} />
      </>
    ),
    mas: <TresPuntos f={f} />,
  };
  const nombre = f.nombre;
  if (cuales === "cerrados" && cierre) {
    return {
      id: c.id,
      href: fichaDe(f),
      celdas: {
        ...comunes,
        casa: cierre.casa ? <EnlaceCasa id={cierre.casa.id} titulo={cierre.casa.titulo} /> : <Anotar f={f} que="cerrar" texto="Decir cuál" de="la casa" />,
        precio: cierre.precio ? <Monto texto={cierre.precio} alMes={cierre.alMes} fuerte /> : <Anotar f={f} que="cerrar" texto="Anotarlo" de="el precio" />,
        comision: cierre.comision ? <span className="u-num">{cierre.comision}</span> : <Anotar f={f} que="cerrar" texto="Anotarla" de="la comisión" />,
        fecha: cierre.fecha,
        tardo: cierre.tardo === null ? null : cierre.tardo === 0 ? "El mismo día" : cuantas(cierre.tardo, "día", "días"),
      },
      orden: { cliente: nombre, casa: cierre.casa?.titulo ?? null, precio: cierre.ordenPrecio, comision: cierre.ordenComision, fecha: Date.parse(cierre.cuando), tardo: cierre.tardo },
    };
  }
  if (cuales === "perdidos" && perdida) {
    return {
      id: c.id,
      href: fichaDe(f),
      celdas: {
        ...comunes,
        motivo: perdida.motivo ? (
          <span className="u-clientes-dos" title={perdida.motivo}>
            {perdida.motivo}
          </span>
        ) : (
          <Anotar f={f} que="perder" texto="Anotar por qué" de="por qué se perdió" />
        ),
        cuando: (
          <span className="u-clientes-linea">
            {perdida.cuando}
            {perdida.volvio && <Chip tono="ambar">Escribió {perdida.volvio}</Chip>}
          </span>
        ),
        busca: <Pide f={f} nada="No lo dijo" />,
        sirven: perdida.lesSirven > 0 ? cuantas(perdida.lesSirven, "casa", "casas") : <span className="u-suave">Ninguna</span>,
        reabrir: <Reabrir f={f} />,
      },
      orden: { cliente: nombre, motivo: perdida.motivo, cuando: Date.parse(c.etapa_at), sirven: perdida.lesSirven },
    };
  }
  return {
    id: c.id,
    href: fichaDe(f),
    celdas: {
      ...comunes,
      interes: <Interes f={f} />,
      etapa: <EtapaDe f={f} />,
      busca: <Pide f={f} nada="No lo ha dicho" />,
      casa: <Casa f={f} />,
      valor: <Vale f={f} />,
      contacto: f.contacto && (
        <span className="u-clientes-linea">
          {f.contacto.texto}
          <small>{f.contacto.hace}</small>
        </span>
      ),
      paso: <ProximoPaso f={f} />,
    },
    orden: {
      cliente: nombre,
      interes: c.interes?.puntos ?? null,
      etapa: ETAPAS.indexOf(c.etapa as Etapa),
      casa: (cierre?.casa ?? f.casa)?.titulo ?? null,
      valor: cierre ? cierre.ordenPrecio : (f.valor?.orden ?? null),
      contacto: f.contacto ? Date.parse(f.contacto.cuando) : null,
      paso: f.paso ? f.urgencia : null,
    },
  };
}

// ---- Las celdas

/** Una palabra y, al pasar o tocar, sus razones. Nunca el número: es una cuenta para ordenar, no una probabilidad. */
export function Interes({ f }: { f: FilaLista }) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const i = f.c.interes;
  if (!i) return null;
  return (
    <span className="u-clientes-interes" data-abierto={abierto ? "si" : undefined}>
      <button
        type="button"
        className="u-clientes-interes-boton"
        aria-describedby={id}
        onClick={() => setAbierto((x) => !x)}
        onBlur={() => setAbierto(false)}
        onKeyDown={(e) => e.key === "Escape" && setAbierto(false)}
      >
        <span className="u-clientes-punto" data-nivel={i.nivel} aria-hidden />
        {NIVEL_INTERES[i.nivel]}
      </button>
      <span className="u-clientes-globo" role="tooltip" id={id}>
        {i.razones.map((r) => (
          <span key={r} className="u-clientes-globo-razon">
            {r}
          </span>
        ))}
      </span>
    </span>
  );
}

function EtapaDe({ f }: { f: FilaLista }) {
  const { menu } = useAcciones();
  return (
    <button type="button" className="u-clientes-etapa" aria-haspopup="dialog" onClick={(e) => menu(f, e.currentTarget, "etapa")}>
      <ChipEtapa etapa={f.c.etapa as Etapa} />
      <small>{f.enEtapa}</small>
      <span className="u-oculto">Cambiar la etapa de {f.nombre}</span>
    </button>
  );
}

const conMayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function Pide({ f, nada }: { f: FilaLista; nada: string }) {
  if (!f.pide) return <span className="u-suave">{nada}</span>;
  return (
    <span className="u-clientes-linea" title={f.busca ?? undefined}>
      <span className="u-clientes-dos">{conMayuscula(f.pide.que)}</span>
      {f.pide.cuanto && <small className="u-clientes-dos">{porPartes(f.pide.cuanto)}</small>}
    </span>
  );
}

function EnlaceCasa({ id, titulo }: { id: string; titulo: string }) {
  return (
    <EnlaceRapido href={`/panel/propiedades/${id}`} className="u-clientes-casa" title={titulo}>
      {titulo}
    </EnlaceRapido>
  );
}

const COMO = { interes: null, visito: "La visitó", vera: "La va a ver" } as const;

function Casa({ f }: { f: FilaLista }) {
  const casa = f.cierre?.casa ?? f.casa;
  if (!casa) {
    // Con poco espacio la columna de lo que busca no cabe: sale aquí mientras no haya una casa. Hasta cuánto puede pagar ya está al lado.
    if (!f.pide) return null;
    return (
      <span className="u-clientes-linea u-clientes-busca-aqui" title={f.busca ?? undefined}>
        <span className="u-clientes-dos">Busca {f.pide.que}</span>
        {f.pide.cuartos && <small className="u-corto">{f.pide.cuartos}</small>}
      </span>
    );
  }
  const suya = f.cierre ? null : f.casa;
  const otros = suya?.otros ?? [];
  const ofrecio = suya && f.valor?.de === "oferta" && "Ofreció";
  const detalle = suya && [COMO[suya.como], otros.length > 0 && `${otros.length} más la ${otros.length === 1 ? "quiere" : "quieren"}`].filter(Boolean).join(" · ");
  return (
    <span className="u-clientes-linea">
      <EnlaceCasa id={casa.id} titulo={casa.titulo} />
      {suya?.aviso ? (
        <small className="u-clientes-ojo">{suya.aviso}</small>
      ) : (
        (ofrecio || detalle) && (
          <small className="u-corto" title={otros.length ? `También la quiere${otros.length === 1 ? "" : "n"}: ${otros.join(", ")}` : undefined}>
            {/* Con menos espacio no caben los dos: el monto en negrita ya dice que ofreció. */}
            {ofrecio && <span className={detalle ? "u-clientes-ofrecio" : undefined}>{detalle ? `${ofrecio} · ` : ofrecio}</span>}
            {detalle}
          </small>
        )
      )}
    </span>
  );
}

export function Monto({ texto, alMes, fuerte = false }: { texto: string; alMes: boolean; fuerte?: boolean }) {
  return (
    <span className="u-clientes-monto" data-fuerte={fuerte ? "si" : undefined}>
      {texto}
      {alMes && <small> al mes</small>}
    </span>
  );
}

function Vale({ f }: { f: FilaLista }) {
  if (f.cierre) {
    return (
      <span className="u-clientes-linea">
        {f.cierre.precio && <Monto texto={f.cierre.precio} alMes={f.cierre.alMes} fuerte />}
        {f.cierre.comision && <small>ganaste {f.cierre.comision}</small>}
      </span>
    );
  }
  if (!f.valor || !f.c.activo) return null;
  return (
    <span className="u-clientes-linea">
      <Monto texto={f.valor.texto} alMes={f.valor.alMes} fuerte={f.valor.de === "oferta"} />
      <small>{f.valor.de === "presupuesto" ? "su presupuesto" : f.valor.comision && `ganas ${f.valor.comision}`}</small>
    </span>
  );
}

/** Lo que toca hacer con él, dicho igual que en Inicio y en su ficha. Al tocarlo se hace: su chat, su visita o el recordatorio. */
export function ProximoPaso({ f }: { f: FilaLista }) {
  const { menu, abrir } = useAcciones();
  if (f.cierre) return <span className="u-suave">Cerró el {f.cierre.fecha}</span>;
  if (f.perdida) return <span className="u-suave">Se perdió {f.perdida.cuando}</span>;
  if (!f.paso) return null;
  const sale = f.c.paso?.tipo === "resultado" && f.porAnotar;
  const dentro = (
    <>
      <span className="u-clientes-paso-texto" title={f.paso.texto}>
        {sinPartirHora(f.paso.texto)}
      </span>
      {f.paso.detalle && <small>{f.paso.detalle}</small>}
      <span className="u-oculto"> de {f.nombre}</span>
    </>
  );
  if (f.irAlPaso && !sale)
    return (
      <EnlaceRapido href={f.irAlPaso} className="u-clientes-paso" data-tono={f.paso.tono}>
        {dentro}
      </EnlaceRapido>
    );
  return (
    <button type="button" className="u-clientes-paso" data-tono={f.paso.tono} aria-haspopup="dialog" onClick={(e) => (sale ? abrir("como", f) : menu(f, e.currentTarget, "recordar"))}>
      {dentro}
    </button>
  );
}

function Anotar({ f, que, texto, de }: { f: FilaLista; que: "cerrar" | "perder"; texto: string; de: string }) {
  const { abrir } = useAcciones();
  return (
    <button type="button" className="u-enlace" onClick={() => abrir(que, f)}>
      {texto}
      <span className="u-oculto">
        {" "}
        ({de} de {f.nombre})
      </span>
    </button>
  );
}

function Reabrir({ f }: { f: FilaLista }) {
  const { mover, ocupado } = useAcciones();
  return (
    <button type="button" className="u-boton" data-tamano="chico" disabled={ocupado} onClick={() => mover(f, "interesado")}>
      Reabrir
      <span className="u-oculto"> a {f.nombre}</span>
    </button>
  );
}

export function TresPuntos({ f, className }: { f: FilaLista; className?: string }) {
  const { menu } = useAcciones();
  return (
    <button type="button" className={["u-boton-icono", className].filter(Boolean).join(" ")} aria-haspopup="dialog" aria-label={`Qué hacer con ${f.nombre}`} title="Qué hacer" onClick={(e) => menu(f, e.currentTarget)}>
      <IconoMas tamano={20} />
    </button>
  );
}

// ---- En el teléfono

/** Tres renglones (quién y cuánto, qué toca, dónde va) y dos botones: el que toca y los tres puntos. */
function EnTelefono({ f }: { f: FilaLista }) {
  const { c, cierre, perdida } = f;
  const etapa = c.etapa as Etapa;
  const vale = cierre ? (cierre.precio ?? null) : c.activo ? (f.valor?.texto ?? null) : null;
  const alMes = cierre ? cierre.alMes : !!f.valor?.alMes;
  // Si la casa ya no está, eso va primero: el renglón se corta por el final.
  const casa = cierre?.casa?.titulo ?? (f.casa ? [f.casa.aviso, f.casa.titulo].filter(Boolean).join(": ") : f.pide && `Busca ${f.pide.que}`);
  const linea = cierre
    ? { texto: cierre.comision ? `Ganaste ${cierre.comision}` : "Falta anotar tu comisión", detalle: cierre.fecha, tono: "gris" }
    : perdida
      ? perdida.volvio
        ? { texto: "Volvió a escribir", detalle: perdida.volvio, tono: "ambar" }
        : { texto: perdida.motivo ?? "Sin motivo anotado", detalle: perdida.cuando, tono: "gris" }
      : f.paso;
  // A quien espera respuesta se le contesta en su chat, donde está lo que dijo; a los demás se les llama.
  const chat = c.paso?.tipo === "contestar" ? f.irAlPaso : perdida?.volvio && c.chat ? `/panel/conversaciones/${c.chat}` : null;
  return (
    <span className="u-clientes-tel u-solo-tel">
      <span className="u-clientes-tel-texto">
        <span className="u-clientes-tel-nombre">
          <EnlaceRapido href={fichaDe(f)} className="u-tabla-principal-enlace">
            <span className="u-corto">{f.nombre}</span>
          </EnlaceRapido>
          {vale && (
            <span className="u-clientes-tel-vale" data-fuerte={cierre || f.valor?.de === "oferta" ? "si" : undefined}>
              {vale}
              {alMes && <small> al mes</small>}
            </span>
          )}
        </span>
        <span className="u-clientes-tel-paso" data-tono={linea?.tono}>
          {linea && [linea.texto, linea.detalle].filter(Boolean).join(" · ")}
        </span>
        <span className="u-clientes-tel-donde">
          <span className="u-clientes-punto" data-tono={TONO_ETAPA[etapa]} aria-hidden />
          {[NOMBRE_ETAPA[etapa], casa].filter(Boolean).join(" · ")}
        </span>
      </span>
      {chat ? (
        <EnlaceRapido href={chat} className="u-boton-icono u-clientes-tel-boton" aria-label={`Contestarle a ${f.nombre}`}>
          <IconoChats tamano={21} />
        </EnlaceRapido>
      ) : (
        <a href={`tel:${c.telefono}`} className="u-boton-icono u-clientes-tel-boton" aria-label={`Llamar a ${f.nombre}`}>
          <IconoTelefono tamano={21} />
        </a>
      )}
      <TresPuntos f={f} />
    </span>
  );
}
