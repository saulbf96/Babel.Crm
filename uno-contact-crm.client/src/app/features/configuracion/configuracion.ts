import { Component, signal } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatTabsModule } from '@angular/material/tabs';
import { ListaOpciones } from './lista-opciones';
import { Perfiles } from './perfiles';
import { Puestos } from './puestos';
import { RecesosConfig } from './recesos-config';
import { RecesosProgramados } from './recesos-programados';
import { ResultadosGenerales } from './resultados-generales';

/**
 * Administración → Configuración (01/12/2026): ajustes del sistema en pestañas, para que el menú no crezca
 * con una pantalla por catálogo. Regla del usuario: NADA se guarda solo; cada pestaña tiene Nuevo / Editar
 * con Cancelar y Guardar, Eliminar con confirmación y avisos de creado / actualizado / eliminado.
 */
@Component({
  selector: 'app-configuracion',
  imports: [MatButtonToggleModule, MatTabsModule, ListaOpciones, Perfiles, Puestos, RecesosConfig, RecesosProgramados, ResultadosGenerales],
  templateUrl: './configuracion.html',
  styleUrl: './configuracion.css',
})
export class Configuracion {
  /** Dentro de Recesos: los tipos o lo programado por campaña. */
  protected readonly vistaRecesos = signal<'tipos' | 'programados'>('tipos');
}
