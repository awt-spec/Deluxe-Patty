"use client";

import { Component, createRef, type ReactNode } from "react";

/**
 * Lo de adentro sigue en su lugar de la ventana aunque más arriba aparezca o se vaya algo: al pausar o reactivar un anuncio, «Qué hacer
 * hoy» pierde o gana una fila y la lista se corría bajo el dedo. El navegador lo corrige solo a veces.
 */
export class Quieta extends Component<{ className?: string; children: ReactNode }> {
  private caja = createRef<HTMLDivElement>();

  /** Antes del cambio: a qué altura está, si ya es lo que se está viendo (si no, manda lo de arriba). */
  getSnapshotBeforeUpdate(): number | null {
    const arriba = this.caja.current?.getBoundingClientRect().top ?? Infinity;
    return arriba < window.innerHeight / 2 ? arriba : null;
  }

  componentDidUpdate(_props: unknown, _estado: unknown, antes: number | null) {
    if (antes === null || !this.caja.current) return;
    const corrida = this.caja.current.getBoundingClientRect().top - antes;
    if (corrida) window.scrollBy({ top: corrida, behavior: "instant" });
  }

  render() {
    return (
      <div ref={this.caja} className={this.props.className}>
        {this.props.children}
      </div>
    );
  }
}
