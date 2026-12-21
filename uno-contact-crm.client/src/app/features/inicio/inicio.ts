import { Component } from '@angular/core';
import { Bienvenida } from '../../shared/bienvenida/bienvenida';

/** Pantalla de inicio de quien no tiene Gestión (los demás entran directo a Gestión, con la misma bienvenida). */
@Component({
  selector: 'app-inicio',
  imports: [Bienvenida],
  template: `<app-bienvenida ayuda="Elige un módulo en el menú de la izquierda." />`,
})
export class Inicio {}
