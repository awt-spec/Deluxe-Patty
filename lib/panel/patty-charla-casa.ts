import type { CasaTextoGuardada } from "./almacen";
import { clasificarFalla } from "./fallas";
import type { FallaTarea, Nucleo } from "./patty-charla";
import { guardarCasa, nuevoId, type CasaEnCurso } from "./patty-conversaciones";

// La casa que se carga conversando con la asistente («agrega esta casa: …», o fotos y el texto del anuncio). El modelo llena la
// ficha, el código pregunta lo que falta y nada se guarda hasta «Sí, guardarla».
//
// Mientras se carga no se come las preguntas: si lo que se escribe es para la asistente, la casa queda en pausa con su aviso
// («Tienes una casa a medias») y sigue cuando la persona quiera, en esta conversación o en otra.

const VACIA: CasaTextoGuardada = { paso: "texto", texto: null, modo: null, textos: null, preguntadas: [], sitio: false, puedeGuardar: false, resumen: [] };
/** Las fotos que caben por vez al subirlas a una casa. */
export const MAX_FOTOS_POR_CASA = 12;
const SIN_FOTOS = "Súbele las fotos ahí: hasta 12 por vez y 30 por casa. La primera que subas será la principal.";
const lasFotos = (n: number) => (n === 1 ? "la foto" : `las ${n} fotos`);
/** «Sí», «está bien, guárdala»: con la casa a la vista para confirmar, es lo mismo que tocar el botón. */
const ES_SI = /^[\s¡]*(?:(?:s[ií]+|sip|ok|dale|listo|perfecto|correcto|(?:as[ií] )?est[aá] bien|gu[aá]rd[ae]la|gu[aá]rdala ya)[\s,.!]*)+$/i;

export function casaDeCharla({ puertas, estado, poner, agregar, trabajar, cortar, cambiar }: Nucleo, corredor: string) {
  const decir = (texto: string, resto: { casa?: string[]; id?: string; sitio?: { fotos: string[]; url: string | null } } = {}, conversacion?: string | null) =>
    agregar({ autor: "asistente", texto, ...resto }, conversacion);

  function ponerCasa(casa: CasaEnCurso | null) {
    guardarCasa(puertas.almacen, corredor, casa);
    poner({ casa });
  }

  /** La que recibe lo que se escribe aquí. */
  function activa(): CasaEnCurso | null {
    const { casa, actual } = estado();
    return casa && !casa.pausada && casa.conversacion === actual ? casa : null;
  }

  /** Dice algo de la casa; con `resumen`, muestra cómo quedó para confirmarla. */
  function mostrar(casa: CasaEnCurso, texto: string, resumen: string[] | null) {
    const id = nuevoId();
    ponerCasa({ ...casa, tarjeta: resumen ? id : null, ...(resumen ? { resumen } : {}) });
    decir(texto, { id, ...(resumen ? { casa: resumen } : {}) }, casa.conversacion);
  }

  // ---- Con el modelo ----

  /** La misma conversación de «Agregar casa»: el modelo llena la ficha y el código dice qué falta. */
  const conversar = () =>
    trabajar("casa", async ({ vigente }) => {
      const casa = estado().casa;
      if (!casa) return null;
      const r = await puertas.conversarCasa(casa.mensajes, casa.ficha);
      if (!vigente()) return null;
      if ("error" in r) return { texto: r.error };
      mostrar({ ...casa, ficha: r.ficha, mensajes: [...casa.mensajes, { autor: "asistente", texto: r.mensaje }] }, r.mensaje, r.lista ? r.resumen : null);
      return null;
    });

  /** Con el texto del anuncio: arma la ficha y los textos, y pregunta una cosa a la vez o muestra cómo quedó. */
  const armar = () =>
    trabajar("casa", async ({ vigente }) => {
      const casa = estado().casa;
      const ct = casa?.conTexto;
      if (!casa || !ct?.texto) return null;
      const r = await puertas.armarCasa({ texto: ct.texto, modo: ct.modo, mensajes: casa.mensajes, ficha: casa.ficha, preguntadas: ct.preguntadas });
      if (!vigente()) return null;
      if (!r.ok) return { texto: r.motivo };
      const conTexto: CasaTextoGuardada = {
        ...ct,
        paso: "preguntas",
        textos: r.textos,
        preguntadas: r.pregunta ? [...ct.preguntadas, r.pregunta] : ct.preguntadas,
        sitio: r.sitio,
        puedeGuardar: r.puedeGuardar,
        resumen: r.resumen,
      };
      mostrar({ ...casa, ficha: r.ficha, conTexto, mensajes: [...casa.mensajes, { autor: "asistente", texto: r.mensaje }] }, r.mensaje, r.lista ? r.resumen : null);
      return null;
    });

  // ---- Lo que escribe la persona ----

  /** Un mensaje (o fotos) para la casa. Empieza una si no había. */
  function seguir(texto: string, fotos: File[]) {
    const antes = puertas.fotos.cuantas();
    const total = fotos.length ? puertas.fotos.anotar(fotos) : antes;
    const base: CasaEnCurso = activa() ?? { ficha: null, mensajes: [], tarjeta: null };
    const casa: CasaEnCurso = { ...base, conversacion: estado().actual, pausada: false, ...(total ? { fotos: total } : {}) };
    if (!texto) {
      ponerCasa(casa);
      const entraron = total - antes;
      const sobran = fotos.length - entraron;
      decir(
        entraron > 0
          ? `Anoté ${lasFotos(entraron)}: se ${entraron === 1 ? "la" : "las"} pongo a la casa al guardarla.${sobran > 0 ? ` No caben más de ${MAX_FOTOS_POR_CASA} por vez: ${sobran === 1 ? "la otra súbela" : `las otras ${sobran} súbelas`} en la casa después.` : ""}`
          : `Ya tengo ${total} fotos para esta casa, las que caben por vez. Las demás súbelas en la casa después de guardarla.`,
      );
      return;
    }
    const ct = casa.conTexto;
    if (casa.tarjeta && !fotos.length && ES_SI.test(texto)) {
      if (ct?.sitio) return void decir("Dime cómo: con los botones de arriba la guardo solo en el portal o la publico también en el sitio.");
      return confirmar();
    }
    if (ct?.paso === "texto") {
      ponerCasa({ ...casa, conTexto: { ...ct, paso: "modo", texto } });
      decir(
        `${fotos.length ? `Anoté ${lasFotos(total)}. ` : ""}¿Cómo dejo el texto? Puedo **mejorarlo y ordenarlo** (y pasarlo al inglés para el sitio) o **dejarlo tal cual** lo escribiste.`,
      );
      return;
    }
    if (ct?.paso === "modo") {
      ponerCasa({ ...casa, conTexto: { ...ct, texto: `${ct.texto ?? ""}\n\n${texto}`.trim() } });
      decir("Lo sumé al texto. Ahora dime cómo lo dejo: mejorarlo y ordenarlo, o tal cual.");
      return;
    }
    // Queda anotado antes de llamar al modelo: si falla, no hay que volver a escribirlo. Lo que se había mostrado para
    // confirmar ya no vale, porque le falta esto.
    ponerCasa({ ...casa, tarjeta: null, mensajes: [...casa.mensajes, { autor: "corredor", texto }] });
    void (ct ? armar() : conversar());
  }

  /** Casa nueva con fotos y el texto del anuncio: primero pide el texto. */
  function empezarConTexto(fotos: File[]) {
    const total = fotos.length ? puertas.fotos.anotar(fotos) : 0;
    ponerCasa({ ficha: null, mensajes: [], tarjeta: null, conversacion: estado().actual, pausada: false, ...(total ? { fotos: total } : {}), conTexto: VACIA });
    decir(
      total
        ? `Anoté ${lasFotos(total)} para la casa nueva. Ahora **pégame el texto de la casa** (el anuncio o tus notas) o cuéntamela con tus palabras. Si falta algo importante, te pregunto.`
        : "Vamos con la casa nueva. **Pégame el texto** (el anuncio o tus notas) o cuéntamela con tus palabras, y mándame las fotos cuando quieras. Si falta algo importante, te pregunto.",
    );
  }

  function elegirModo(modo: "mejorar" | "tal_cual") {
    const casa = estado().casa;
    if (!casa?.conTexto || estado().ocupada) return;
    agregar({ autor: "corredor", texto: modo === "mejorar" ? "Mejóralo y ordénalo" : "Déjalo tal cual" });
    ponerCasa({ ...casa, conTexto: { ...casa.conTexto, modo, paso: "preguntas" } });
    void armar();
  }

  /** Ya tiene lo esencial: se puede ver y guardar sin contestar lo que solo conviene. */
  function verComoQuedo() {
    const casa = estado().casa;
    if (!casa?.conTexto?.puedeGuardar || estado().ocupada) return;
    mostrar(casa, "Así quedó. ¿Está bien?", casa.conTexto.resumen);
  }

  function cambiarAlgo() {
    const casa = estado().casa;
    if (!casa) return;
    ponerCasa({ ...casa, tarjeta: null });
    decir("Dime qué cambio y la vuelvo a armar.");
  }

  // ---- En pausa ----

  function pausar() {
    const casa = estado().casa;
    if (!casa || casa.pausada) return;
    if (estado().ocupada?.que === "casa") cortar();
    ponerCasa({ ...casa, pausada: true });
  }

  /** «Seguir»: en la conversación que está a la vista, repitiendo lo que faltaba. */
  function retomar() {
    const casa = estado().casa;
    if (!casa || estado().ocupada) return;
    const ct = casa.conTexto;
    const ultimo = casa.mensajes.at(-1);
    const seguida = (): CasaEnCurso => ({ ...casa, conversacion: estado().actual, pausada: false });
    if (casa.tarjeta && casa.resumen?.length) {
      // En una conversación nueva, el mensaje la crea: la casa se queda en esa.
      const id = decir("Así va la casa. ¿Está bien?", { casa: casa.resumen });
      return ponerCasa({ ...seguida(), tarjeta: id });
    }
    if (ct ? ct.paso === "preguntas" && (!ct.textos || ultimo?.autor === "corredor") : ultimo?.autor === "corredor") {
      // Lo último que contó no se llegó a leer (se cortó o falló).
      decir("Sigo con la casa.");
      ponerCasa(seguida());
      return void (ct ? armar() : conversar());
    }
    const falta =
      ct?.paso === "texto"
        ? "Pégame el texto de la casa o cuéntamela con tus palabras."
        : ct?.paso === "modo"
          ? "¿Cómo dejo el texto: mejorarlo y ordenarlo, o tal cual?"
          : (ultimo?.texto ?? "Cuéntame lo que falta.");
    decir(`Sigo con la casa. ${falta}`);
    ponerCasa(seguida());
  }

  /** La quita para empezar otra. Al recuperarla vuelve en pausa, y la que se había empezado se deja. */
  function soltar() {
    const casa = estado().casa;
    if (!casa) return;
    if (estado().ocupada?.que === "casa") cortar();
    const fotos = puertas.fotos.sacar();
    ponerCasa(null);
    puertas.avisar("Dejaste la otra casa a medias.", () => {
      if (estado().ocupada?.que === "casa") cortar();
      puertas.fotos.sacar();
      if (fotos.length) puertas.fotos.anotar(fotos);
      ponerCasa({ ...casa, pausada: true });
    });
  }

  function dejar() {
    const casa = estado().casa;
    if (!casa || estado().ocupada?.que === "guardar") return;
    if (estado().ocupada?.que === "casa") cortar();
    const fotos = puertas.fotos.sacar();
    ponerCasa(null);
    const dicho = decir("Listo, no la guardé. Cuando quieras cargar otra, escríbeme «agrega esta casa: …».");
    puertas.avisar("Dejaste la casa a medias.", () => {
      if (fotos.length) puertas.fotos.anotar(fotos);
      ponerCasa(casa);
      cambiar(dicho, { texto: "Listo, la recuperé. Sigue cuando quieras." });
    });
  }

  // ---- Guardar ----

  /** «Sí, guardarla»: la única forma de que se guarde. Con `publicar`, además va al sitio web. */
  function confirmar(publicar = false) {
    const casa = estado().casa;
    const ficha = casa?.ficha;
    if (!ficha || !casa.tarjeta || estado().ocupada) return;
    void trabajar("guardar", async () => {
      let r: Awaited<ReturnType<typeof puertas.guardarCasa>>;
      try {
        r = await puertas.guardarCasa(ficha);
      } catch (e) {
        const falla = clasificarFalla(e, { enLinea: puertas.enLinea() });
        // No llegó a guardarla.
        if (falla === "sesion" || falla === "vieja") throw e;
        // Se cortó a medio camino y pudo quedar guardada: repetirlo a ciegas la dejaría dos veces.
        return {
          texto: "Se cortó mientras la guardaba y no sé si quedó. Míralo en Mis casas antes de guardarla otra vez.",
          enlace: { texto: "Ver Mis casas", href: "/panel/propiedades" },
          repetir: null,
        };
      }
      if ("error" in r) return { texto: r.error };
      let fotos: string | null;
      try {
        fotos = await puertas.fotos.subir(r.id);
      } catch {
        fotos = "No pude subir las fotos. Súbelas en la casa.";
      }
      ponerCasa(null);
      decir(`Listo, guardé **${r.titulo}** en tu portal. [Ver la casa](/panel/propiedades/${r.id})\n\n${fotos ?? SIN_FOTOS}`, {}, casa.conversacion);
      puertas.refrescar();
      const textos = casa.conTexto?.textos;
      return publicar && textos ? alSitio(r.id, textos, casa.conversacion) : null;
    });
  }

  /**
   * La publica en el sitio web. Ya está guardada con sus fotos: si el sitio falla, no se pierde nada y se puede repetir. Repetirla es el
   * mismo `envio`: si la primera vez sí llegó y lo que se cortó fue la respuesta, no queda dos veces en el sitio.
   */
  async function alSitio(casaId: string, textos: Record<string, unknown>, conversacion?: string | null, envio: string = crypto.randomUUID()): Promise<FallaTarea | null> {
    const repetir = () => {
      if (!estado().ocupada) void trabajar("guardar", () => alSitio(casaId, textos, conversacion, envio));
    };
    let p: Awaited<ReturnType<typeof puertas.publicarCasa>>;
    try {
      p = await puertas.publicarCasa({ casaId, textos, envio });
    } catch (e) {
      if (clasificarFalla(e, { enLinea: puertas.enLinea() }) === "sesion") throw e;
      return { texto: "La casa quedó guardada, pero no pude publicarla en el sitio ahora.", repetir };
    }
    if (!p.ok && p.yaVa) {
      decir(p.motivo, {}, conversacion);
      puertas.refrescar();
      return null;
    }
    if (!p.ok) return { texto: `La casa quedó guardada, pero no se publicó en el sitio: ${p.motivo}`, repetir };
    if (p.demo) {
      decir("En la demo no se publica en el sitio de verdad.", {}, conversacion);
      return null;
    }
    const quedo = p.codigo ? `Quedó publicada en el sitio web con el código **${p.codigo}**.` : "La mandé al sitio web; en unos minutos aparece.";
    decir(p.aviso ? `${quedo} ${p.aviso}` : quedo, p.fotos.length || p.urlCasa ? { sitio: { fotos: p.fotos, url: p.urlCasa } } : {}, conversacion);
    puertas.refrescar();
    return null;
  }

  return { activa, seguir, empezarConTexto, elegirModo, verComoQuedo, cambiarAlgo, pausar, retomar, soltar, dejar, confirmar };
}
