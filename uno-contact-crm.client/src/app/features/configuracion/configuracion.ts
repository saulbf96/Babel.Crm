import { Component, inject, signal } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatTabsModule } from '@angular/material/tabs';
import { SesionService } from '../../core/sesion/sesion.service';
import { ListaOpciones } from './lista-opciones';
import { Perfiles } from './perfiles';
import { Puestos } from './puestos';
import { RecesosConfig } from './recesos-config';
import { RecesosProgramados } from './recesos-programados';
import { ResultadosCampana } from './resultados-campana';
import { SesionConfig } from './sesion-config';

/**
 * Administración → Configuración (01/12/2026): ajustes del sistema en pestañas, para que el menú no crezca
 * con una pantalla por catálogo. Regla del usuario: NADA se guarda solo; cada pestaña tiene Nuevo / Editar
 * con Cancelar y Guardar, Eliminar con confirmación y avisos de creado / actualizado / eliminado.
 * Solo se configura la campaña en la que se está (03/12/2026); puestos y perfiles son los mismos en todas.
 */
@Component({
  selector: 'app-configuracion',
  imports: [MatButtonToggleModule, MatTabsModule, ListaOpciones, Perfiles, Puestos, RecesosConfig, RecesosProgramados, ResultadosCampana, SesionConfig],
  templateUrl: './configuracion.html',
  styleUrl: './configuracion.css',
})
export class Configuracion {
  protected readonly sesion = inject(SesionService).sesion;

  /** Dentro de Recesos: los tipos o lo programado por campaña. */
  protected readonly vistaRecesos = signal<'tipos' | 'programados'>('tipos');
}
