"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { leerApartado } from "@/lib/agenda/leer-apartado";
import type { VisitaEnPie } from "@/lib/panel/horario-datos";
import { apartarEnUnaFrase, juntarApartado, visitasEncima } from "@/lib/panel/horario-reglas";
import { mal } from "@/lib/panel/resultado";
import { useBorradorTexto } from "../../conservar-borrador";
import { Formulario } from "../../ui/formulario";
import { Tarjeta } from "../../ui/piezas";
import { bloquearDesdeAgenda, quitarBloqueoAgenda } from "../acciones";
import { CampoDictado } from "../dictado";
import { entenderApartadoPanel, type Propuesta } from "./acciones";
import { ConBotones, NADA_ELEGIDO, type DiaDeLaTira } from "./con-botones";
import { EnviarApartado } from "./enviar";
import { EstoEntendi, Listo, type Guardado } from "./esto-entendi";
import "./apartar.css";

// Apartar tiempo: una sola tarjeta y un solo botón. Se escribe (o se dicta) con las palabras de uno, o se eligen el día y el rato. Apenas
// hay algo escrito, los botones se quitan de la vista: así el botón de abajo siempre habla de lo que se ve, y lo escrito que no se
// entendió nunca termina apartando otra cosa.

const MAX_TEXTO = 500;

export function Apartar({
  asistente,
  zona,
  dias,
  dia,
  visitas,
  enlace,
  dePatty,
  enfocar,
}: {
  asistente: string;
  zona: string;
  /** Los próximos, para elegir con un toque. */
  dias: DiaDeLaTira[];
  /** El que venía elegido desde la agenda, o "". */
  dia: string;
  /** Las que siguen en pie, para avisar si ese rato ya tiene una. */
  visitas: VisitaEnPie[];
  /** El `?p=` con lo que se le dijo a la asistente en su chat, y eso mismo ya entendido. */
  enlace: string;
  dePatty: Propuesta | null;
  enfocar: boolean;
}) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [elegido, setElegido] = useState({ ...NADA_ELEGIDO, fecha: dia });
  const [propuesta, setPropuesta] = useState(dePatty);
  const [venia, setVenia] = useState(enlace);
  const [guardado, setGuardado] = useState<Guardado | null>(null);
  const [dictando, setDictando] = useState(false);
  const caja = useRef<HTMLTextAreaElement>(null);
  // Lo escrito sobrevive a una caída de red, a la sesión cerrada o a una recarga. Se borra al quedar vacío: al guardar.
  useBorradorTexto("apartar-dimelo", texto, setTexto);
  useEffect(() => {
    if (enfocar) caja.current?.focus();
  }, [enfocar]);
  // Llegó otro pedido del chat con esta pantalla ya abierta.
  if (venia !== enlace) {
    setVenia(enlace);
    if (dePatty) setPropuesta(dePatty);
  }
  const escrito = texto.trim();

  const entender = async (t: string) => {
    const r = await entenderApartadoPanel(t.slice(0, MAX_TEXTO));
    if (!r.ok) return mal(r.motivo, "texto");
    setGuardado(null);
    setPropuesta(r.propuesta);
  };

  if (propuesta)
    return (
      <Tarjeta titulo="Esto entendí" apoyo="Todavía no guardé nada." className="u-horario-1">
        <EstoEntendi
          key={propuesta.texto}
          propuesta={propuesta}
          alEntender={entender}
          alCambiar={() => {
            setTexto(propuesta.texto);
            setPropuesta(null);
            setTimeout(() => caja.current?.focus(), 30);
          }}
          alGuardar={(g) => {
            setGuardado(g);
            setTexto("");
            setPropuesta(null);
            // Lo que traía el enlace del chat ya quedó: que al recargar no lo vuelva a proponer.
            if (enlace) window.history.replaceState(null, "", window.location.pathname);
            router.refresh();
          }}
        />
      </Tarjeta>
    );

  const leido = leerApartado({ get: (campo) => elegido[campo as keyof typeof elegido] }, zona, new Date());
  const [rato] = leido.ok ? juntarApartado(leido.filas.map((f, i) => ({ ...f, id: String(i) })), zona) : [];

  return (
    <Tarjeta titulo="¿Cuándo no puedes?" apoyo={`En ese tiempo ${asistente} no ofrece visitas. Las que ya tienes siguen en pie.`} className="u-horario-1">
      {guardado && (
        <Listo
          guardado={guardado}
          alDeshacer={() => {
            setGuardado(null);
            router.refresh();
          }}
        />
      )}
      <Formulario
        accion={async (f) => {
          const dicho = String(f.get("texto") ?? "").trim();
          if (dicho) return entender(dicho);
          const r = await bloquearDesdeAgenda(f);
          if (r.ok) {
            setElegido(NADA_ELEGIDO);
            setGuardado(null);
          }
          return r;
        }}
        alDeshacer={quitarBloqueoAgenda}
        className="u-horario-apartar"
        etiqueta="Apartar tiempo"
      >
        <CampoDictado
          nombre="texto"
          etiqueta={`Escríbelo o dilo como se lo dirías a ${asistente}`}
          caja={caja}
          texto={texto}
          alEscribir={setTexto}
          alDictar={setDictando}
          maximo={MAX_TEXTO}
          renglones={3}
          marcador="El martes tengo dentista de 2 a 4 y el viernes no trabajo"
          ayuda="También entiende «la otra semana estoy de vacaciones» o «quita lo del viernes»."
          enterManda
          dataPatty="apartar-ia-campo"
          dataMicrofono="apartar-ia-microfono"
        />
        <ConBotones oculto={!!escrito} zona={zona} dias={dias} elegido={elegido} alElegir={setElegido} />
        <EnviarApartado
          texto={escrito ? "Revisar lo que escribí" : rato ? `Apartar ${apartarEnUnaFrase(rato)}` : "Apartar"}
          enCamino={escrito ? "Entendiendo…" : "Apartando…"}
          nota={escrito ? "Antes de guardar te muestro lo que entendí." : leido.ok ? null : leido.error}
          encima={!escrito && leido.ok ? visitasEncima(leido.filas, visitas) : []}
          listo={!dictando && (!!escrito || leido.ok)}
          fijo={!!escrito || !!elegido.fecha || !!elegido.rato}
        />
      </Formulario>
    </Tarjeta>
  );
}
