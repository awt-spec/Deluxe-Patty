import type { Repositorio } from "../datos/repositorio";
import type { AccionPendiente, Conversacion, Corredor, Intencion, UsoDelta, UsoMensual } from "../datos/tipos";
import type { EditorFotos } from "../fotos/editor";
import { ErrorWhatsApp, codigoWhatsApp, esErrorDeConfiguracion, esErrorTransitorio, porQueNoLlego, type EnviadorWhatsApp } from "../whatsapp/enviar";
import { normalizarInteractivo, textoDeInteractivo, type MensajeInteractivo } from "../whatsapp/interactivo";
import type { Medios } from "../whatsapp/media";
import { armarAviso, ordenarParaWhatsApp } from "../whatsapp/formato";
import { telefonoE164 } from "../whatsapp/telefono";
import type { Cerebro } from "./cerebro";
import type { Consumo } from "./costo";
import { errorSeguro } from "../monitoreo/errores";
import { datosSinRespaldo } from "./texto-seguro";

export interface Dependencias {
  repo: Repositorio;
  cerebro: Cerebro;
  whatsapp: EnviadorWhatsApp;
  /** Plantilla aprobada por Meta con un parámetro {{1}}, para escribirle al corredor fuera de la ventana de 24 h. */
  plantillaAviso: string;
  /** Plantilla aprobada con {{1}} corredor, {{2}} fecha y hora, {{3}} propiedad: recordatorio de visita. */
  plantillaRecordatorio: string;
  registrar?: (evento: string, datos: Record<string, unknown>) => void;
  /** Mejora de fotos con IA; sin configurar si falta OPENAI_API_KEY. */
  fotos?: EditorFotos;
  /** Descarga de archivos de WhatsApp y transcripción de notas de voz. Sin configurar: se avisa al corredor como antes. */
  medios?: Medios;
  /** Reloj inyectable para pruebas. */
  ahora?: () => Date;
  /**
   * Varios mensajes seguidos del mismo cliente: cuánto esperar antes de contestar para hacerlo una sola vez, al último
   * (0 o sin valor: no se espera; así corren las pruebas y el simulador).
   */
  esperaAgruparMs?: number;
  /** Espera inyectable para pruebas (agrupar mensajes, reintentos). */
  dormir?: (ms: number) => Promise<void>;
  /**
   * Hasta cuándo (milisegundos de época) hay tiempo para contestar este aviso de WhatsApp (lib/asistente/plazo.ts).
   * Lo pone el webhook; sin valor (panel, simulador, pruebas), cada llamada usa su tope con un reintento.
   */
  plazo?: number;
}

const MINUTOS_DIA = 24 * 60;

/** Hasta dónde se busca hacia atrás una respuesta que siga por aprobar en el mismo chat. */
const MENSAJES_CON_PROPUESTA = 40;

/** Fecha local (AAAA-MM-DD) del corredor: las claves "una vez al día" cambian a su medianoche. */
export function diaDelCorredor(corredor: Pick<Corredor, "zona_horaria">, ahora: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: corredor.zona_horaria || "America/Costa_Rica", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
}

/**
 * Aviso al corredor con la plantilla (sirve fuera de la ventana de 24 horas). Queda guardado en su conversación con la
 * asistente para que su estado de entrega se vea (y si Meta no lo entrega, se le avise a soporte). true si salió.
 * Un corredor inactivo (demo) nunca manda nada.
 */
/** Ventana de 24 horas del corredor, con 10 minutos de margen (como en `enviarAlCorredor`). */
const VENTANA_AVISO_MS = 24 * 60 * 60_000 - 10 * 60_000;

export async function avisarAlCorredor(
  deps: Pick<Dependencias, "repo" | "whatsapp" | "plantillaAviso"> & { ahora?: () => Date },
  corredor: Pick<Corredor, "id" | "whatsapp_corredor" | "whatsapp_phone_number_id" | "activo">,
  texto: string,
  log: (evento: string, datos: Record<string, unknown>) => void,
): Promise<boolean> {
  const destino = telefonoE164(corredor.whatsapp_corredor);
  if (!destino || !corredor.whatsapp_phone_number_id) {
    log("error_aviso_sin_destino", { corredorId: corredor.id });
    return false;
  }
  if (corredor.activo === false) {
    log("aviso_simulado", { corredorId: corredor.id });
    return false;
  }
  // Con su ventana de 24 horas abierta el aviso va como texto libre, en varias líneas y ordenado; si no (o si el texto
  // falla), por la plantilla, que lo aplana en una línea.
  let conversacionId: string | null = null;
  let abierta = false;
  try {
    const contacto = await deps.repo.contactoCorredor(corredor.id, destino);
    conversacionId = (await deps.repo.conversacionActiva(corredor.id, contacto.id)).id;
    const ultimo = await deps.repo.ultimoMensajeDe(corredor.id, contacto.id);
    abierta = !!ultimo && (deps.ahora?.() ?? new Date()).getTime() - ultimo.getTime() < VENTANA_AVISO_MS;
  } catch (e) {
    log("aviso_sin_ventana", { corredorId: corredor.id, error: errorSeguro(e) });
  }
  let waId: string | null = null;
  let tipo: "texto" | "plantilla" = "plantilla";
  if (abierta) {
    try {
      waId = await deps.whatsapp.texto(corredor.whatsapp_phone_number_id, destino, texto);
      tipo = "texto";
    } catch (error) {
      log("aviso_texto_fallo", { corredorId: corredor.id, codigo: codigoWhatsApp(error), error: errorSeguro(error) });
    }
  }
  if (!waId) {
    try {
      waId = await deps.whatsapp.plantilla(corredor.whatsapp_phone_number_id, destino, deps.plantillaAviso, [texto]);
    } catch (error) {
      log("error_aviso_corredor", { corredorId: corredor.id, codigo: codigoWhatsApp(error), error: errorSeguro(error) });
      return false;
    }
  }
  // El aviso también es un mensaje de la cuenta y cuenta contra el tope (sin volver a revisar el umbral, para no
  // encadenar avisos).
  await deps.repo.registrarUso(corredor.id, { mensajesSalientes: 1 }).catch((e: unknown) =>
    log("error_uso_aviso", { corredorId: corredor.id, error: errorSeguro(e) }),
  );
  try {
    if (!conversacionId) throw new Error("sin_conversacion");
    await deps.repo.guardarMensaje({
      corredor_id: corredor.id,
      conversacion_id: conversacionId,
      direccion: "saliente",
      autor: "sistema",
      tipo,
      contenido: texto,
      wa_message_id: waId,
      estado_entrega: "enviado",
    });
  } catch (e) {
    // Guardarlo es un extra (sirve para ver su estado): el aviso ya salió.
    log("aviso_sin_guardar", { corredorId: corredor.id, error: errorSeguro(e) });
  }
  return true;
}

/** Reclama una clave de `alertas` (con la del corredor adentro); si la base falla, no frena el flujo. */
export async function unaVez(
  deps: Pick<Dependencias, "repo">,
  clave: string,
  minutos: number,
  log: (evento: string, datos: Record<string, unknown>) => void,
  corredorId: string,
): Promise<boolean> {
  try {
    return await deps.repo.reclamarAlerta(clave, minutos);
  } catch (e) {
    log("error_reclamar", { corredorId, error: errorSeguro(e) });
    return false;
  }
}

export class Contexto {
  constructor(
    readonly deps: Dependencias,
    readonly corredor: Corredor,
    readonly conversacion: Conversacion,
    readonly telefonoCliente: string,
    readonly log: (evento: string, datos: Record<string, unknown>) => void,
  ) {}

  private get phoneNumberId(): string {
    // Garantizado: el corredor se encontró por este id.
    return this.corredor.whatsapp_phone_number_id!;
  }

  async usoClaude(llamadas: number, consumo: Consumo) {
    if (llamadas === 0) return;
    await this.uso({
      llamadasClaude: llamadas,
      tokensEntrada: consumo.tokensEntrada,
      tokensSalida: consumo.tokensSalida,
      costoClaudeUsd: consumo.costoUsd,
    });
  }

  /** Suma uso y, al cruzar el umbral de aviso, le avisa al corredor una sola vez por mes. */
  async uso(delta: UsoDelta): Promise<UsoMensual> {
    const uso = await this.deps.repo.registrarUso(this.corredor.id, delta);
    if (uso.mensajes_total < this.corredor.aviso_mensajes_mes || uso.aviso_tope_enviado_at) return uso;
    // La marca del mes queda solo si el aviso salió: si Meta lo rechaza, el próximo mensaje lo vuelve a intentar. El
    // turno corto evita que dos mensajes a la vez lo manden dos veces.
    if (!(await this.unaVez(`aviso_tope_envio:${this.corredor.id}:${uso.mes}`, 5))) return uso;
    const avisado = await this.avisarCorredor(
      armarAviso({
        titulo: `Tu asistente lleva ${uso.mensajes_total} de ${this.corredor.tope_mensajes_mes} mensajes de WhatsApp este mes`,
        porQue: `al llegar a ${this.corredor.tope_mensajes_mes} deja de contestar sola y los chats te quedan a ti`,
        queHacer: "si necesitas más mensajes este mes, escríbele a soporte",
      }),
    );
    if (avisado) await this.deps.repo.marcarAvisoTope(this.corredor.id, uso.mes);
    return uso;
  }

  /**
   * Responde al cliente. En piloto en sombra (respuesta_automatica = false) solo guarda el borrador
   * para que el corredor lo apruebe. Devuelve true si quedó como borrador.
   */
  async responderCliente(
    textoModelo: string,
    intencion: Intencion | null,
    accion: AccionPendiente | null = null,
    paraRevisar = false,
  ): Promise<boolean> {
    const { repo, whatsapp } = this.deps;
    // WhatsApp no lee markdown: lo que escribió el modelo se pasa a su formato antes de guardarlo y enviarlo (el
    // borrador que ve el corredor es lo mismo que le llegaría al cliente).
    const texto = ordenarParaWhatsApp(textoModelo);
    const borrador = !this.corredor.respuesta_automatica || paraRevisar;
    this.respuestaEnviada = false;
    const id = await repo.guardarMensaje({
      corredor_id: this.corredor.id,
      conversacion_id: this.conversacion.id,
      direccion: "saliente",
      autor: "asistente",
      contenido: texto,
      intencion,
      estado_borrador: borrador ? "pendiente" : null,
      accion: borrador ? accion : null,
    });
    if (borrador && id !== null) await this.retirarAnteriores(id);
    if (borrador || id === null) return borrador;
    await this.entregar(id, texto, () => whatsapp.texto(this.phoneNumberId, this.telefonoCliente, texto));
    return false;
  }

  /**
   * Una sola respuesta por aprobar en cada chat: la nueva ya toma en cuenta todo lo que dijo el cliente, y aprobar también la de
   * antes le mandaría dos. La de antes queda en el chat como "no se envió" y sin corrección, porque el corredor no la juzgó: como nunca
   * salió no tiene número de WhatsApp, y ahí queda dicho que se quitó sola. Las cuentas de lo que el corredor no quiso mandar son las
   * descartadas con `wa_message_id` vacío.
   */
  private async retirarAnteriores(nueva: string): Promise<void> {
    const { repo } = this.deps;
    try {
      const recientes = await repo.historial(this.corredor.id, this.conversacion.id, MENSAJES_CON_PROPUESTA);
      // Solo las de antes: si dos mensajes se atienden a la vez, cada uno retiraría la del otro y no quedaría ninguna.
      const anteriores = recientes.slice(0, Math.max(0, recientes.findIndex((m) => m.id === nueva)));
      for (const m of anteriores) {
        if (m.estado_borrador === "pendiente") await repo.resolverBorrador(this.corredor.id, m.id, { estado_borrador: "descartado", wa_message_id: `retirada:${m.id}` });
      }
    } catch (error) {
      // La nueva ya quedó por aprobar y Revisar muestra solo la última de cada chat: no se pierde nada.
      this.log("error_retirar_propuesta", { corredorId: this.corredor.id, conversacionId: this.conversacion.id, error: errorSeguro(error) });
    }
  }

  /**
   * Como `responderCliente`, para un texto que escribió el modelo: si trae una fecha, una hora o un monto que no está en
   * `fuentes` (fichas, lo que enseñó el corredor, la conversación), no sale solo aunque la respuesta automática esté
   * prendida. Queda como borrador en Revisar y el corredor recibe un aviso para aprobarlo o corregirlo. Al cliente no se
   * le cambia ninguna cifra por otra. Devuelve true si quedó como borrador.
   */
  async responderRevisado(textoModelo: string, intencion: Intencion | null, fuentes: (string | null | undefined)[]): Promise<boolean> {
    const dudas = this.corredor.respuesta_automatica ? datosSinRespaldo(textoModelo, fuentes) : [];
    if (dudas.length === 0) return this.responderCliente(textoModelo, intencion);
    // Solo la cuenta: ni el texto ni las cifras van a los registros.
    this.log("respuesta_para_revisar", { corredorId: this.corredor.id, conversacionId: this.conversacion.id, cantidad: dudas.length });
    await this.responderCliente(textoModelo, intencion, null, true);
    await this.avisarCorredor(
      armarAviso({
        titulo: `Revisa la respuesta para ${this.nombre ?? "un cliente"} antes de que salga`,
        porQue: `dice ${dudas.slice(0, 3).join(", ")} y no lo encontré en tus datos`,
        mensaje: ordenarParaWhatsApp(textoModelo),
        queHacer: "apruébala o corrígela en Revisar del panel",
        telefono: this.telefonoCliente,
      }),
    );
    return true;
  }

  /**
   * Responde con botones o una lista. Solo se llama al contestar un mensaje del cliente (la ventana de 24 horas está
   * abierta). En piloto en sombra, o sin enviador interactivo, o si el mensaje no queda válido, va exactamente como
   * `responderCliente` con el texto plano (`textoDeInteractivo`): el borrador que aprueba el corredor sale como texto.
   * Lo que se guarda en `mensajes` es siempre el texto legible. Si Meta rechaza el interactivo por algo permanente
   * (no pasajero), se manda el texto plano; lo pasajero ya lo reintentó el enviador y se trata como cualquier envío fallido.
   * Devuelve true si quedó como borrador.
   */
  async responderInteractivo(mensaje: MensajeInteractivo, intencion: Intencion | null, accion: AccionPendiente | null = null): Promise<boolean> {
    const { repo, whatsapp } = this.deps;
    // Lo que escribió el modelo pasa por el mismo formato de WhatsApp que el texto plano (nada de markdown en el cuerpo).
    const valido = normalizarInteractivo({ ...mensaje, cuerpo: ordenarParaWhatsApp(mensaje.cuerpo) });
    const plano = textoDeInteractivo(valido ?? mensaje);
    if (!valido || !whatsapp.interactivo || !this.corredor.respuesta_automatica) return this.responderCliente(plano, intencion, accion);
    const texto = ordenarParaWhatsApp(plano);
    this.respuestaEnviada = false;
    const id = await repo.guardarMensaje({
      corredor_id: this.corredor.id,
      conversacion_id: this.conversacion.id,
      direccion: "saliente",
      autor: "asistente",
      contenido: texto,
      intencion,
      estado_borrador: null,
      accion: null,
    });
    if (id === null) return false;
    const enviarInteractivo = whatsapp.interactivo.bind(whatsapp);
    await this.entregar(id, texto, async () => {
      try {
        return await enviarInteractivo(this.phoneNumberId, this.telefonoCliente, valido);
      } catch (error) {
        if (esErrorTransitorio(error)) throw error;
        this.log("interactivo_rechazado", { corredorId: this.corredor.id, codigo: codigoWhatsApp(error) });
        return whatsapp.texto(this.phoneNumberId, this.telefonoCliente, texto);
      }
    });
    return false;
  }

  /** Manda un mensaje ya guardado; si falla, lo marca y le avisa al corredor (una vez por conversación y hora). */
  private async entregar(id: string, texto: string, enviar: () => Promise<string>): Promise<void> {
    const { repo } = this.deps;
    // El enviador ya reintentó lo pasajero (límite de Meta, 5xx, red). Si igual falla, el cliente se quedó sin
    // respuesta: se le dice al corredor (una vez por conversación y hora) en vez de dejarlo en silencio.
    let waId: string;
    try {
      waId = await enviar();
    } catch (error) {
      await repo.actualizarMensaje(this.corredor.id, id, { estado_entrega: "fallido" });
      const codigo = codigoWhatsApp(error);
      this.log("error_envio_cliente", { corredorId: this.corredor.id, mensajeId: id, codigo, error: errorSeguro(error) });
      if (await this.unaVez(`entrega_fallida:${this.corredor.id}:${this.conversacion.id}`, 60)) {
        await this.avisarCorredor(
          armarAviso({
            titulo: `No le pude mandar la respuesta a ${this.nombre ?? "un cliente"}`,
            porQue: porQueNoLlego(codigo),
            mensaje: texto,
            queHacer: "escríbele desde tu WhatsApp o desde el chat en el panel",
            telefono: this.telefonoCliente,
          }),
        );
      }
      if (esErrorDeConfiguracion(codigo, error instanceof ErrorWhatsApp ? error.status : undefined)) {
        this.log("error_whatsapp_config", { corredorId: this.corredor.id, codigo });
      }
      return;
    }
    // Ya le llegó al cliente: si anotarlo falla, se registra, pero nunca se marca como fallido ni se le dice al
    // corredor que no salió.
    this.respuestaEnviada = true;
    try {
      await repo.actualizarMensaje(this.corredor.id, id, { wa_message_id: waId, estado_entrega: "enviado" });
    } catch (error) {
      this.log("error_guardar_envio", { corredorId: this.corredor.id, mensajeId: id, error: errorSeguro(error) });
    }
    try {
      await this.uso({ mensajesSalientes: 1 });
    } catch (error) {
      this.log("error_guardar_envio", { corredorId: this.corredor.id, mensajeId: id, error: errorSeguro(error) });
    }
  }

  /** Cómo se nombra al cliente en los avisos al corredor (nombre y teléfono; van por WhatsApp, nunca a registros). */
  nombreCliente(): string {
    return this.nombre ? `${this.nombre} (${this.telefonoCliente})` : this.telefonoCliente;
  }

  /** La última respuesta de `responderCliente` le llegó a WhatsApp (no quedó como borrador ni falló). */
  respuestaEnviada = false;

  /** Nombre del cliente para los avisos; lo pone procesarMensaje. */
  nombre: string | null = null;

  /**
   * Lo que está en la lista de escalamiento va al corredor; al cliente solo se le avisa que le escribe, y solo si el
   * aviso al corredor salió (nunca se le promete al cliente algo que el corredor no sabe). true si se avisó.
   */
  async escalar(intencion: Intencion | null, aviso: string): Promise<boolean> {
    await this.deps.repo.actualizarConversacion(this.corredor.id, this.conversacion.id, { estado: "escalada" });
    const avisado = await this.avisarCorredor(aviso);
    if (!avisado) {
      // Queda en "Te esperan" del panel y del plan; soporte recibe la alerta de error_aviso_corredor.
      this.log("escalada_sin_aviso", { corredorId: this.corredor.id, conversacionId: this.conversacion.id });
      return false;
    }
    await this.responderCliente(
      `Gracias por escribir. Esto lo ve ${this.corredor.nombre_contacto} personalmente y le escribe en cuanto pueda.`,
      intencion,
    );
    return true;
  }

  avisarCorredor(texto: string): Promise<boolean> {
    return avisarAlCorredor(this.deps, this.corredor, texto, this.log);
  }

  /** Clave de `alertas` reclamada: true solo la primera vez dentro de `minutos`. */
  unaVez(clave: string, minutos: number): Promise<boolean> {
    return unaVez(this.deps, clave, minutos, this.log, this.corredor.id);
  }

  /** Clave que vale por el día local del corredor. */
  claveDelDia(prefijo: string): string {
    return `${prefijo}:${this.corredor.id}:${this.conversacion.id}:${diaDelCorredor(this.corredor, this.deps.ahora?.() ?? new Date())}`;
  }

  static readonly MINUTOS_DIA = MINUTOS_DIA;

}
