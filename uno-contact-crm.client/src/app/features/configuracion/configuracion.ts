import { Component } from '@angular/core';
import { MatTabsModule } from '@angular/material/tabs';
import { ListaOpciones } from './lista-opciones';
import { Perfiles } from './perfiles';
import { Puestos } from './puestos';
import { RecesosConfig } from './recesos-config';
import { ResultadosGenerales } from './resultados-generales';

/**
 * Administración → Configuración (01/12/2026): ajustes del sistema en pestañas, para que el menú no crezca
 * con una pantalla por catálogo. Regla del usuario: NADA se guarda solo; cada pestaña tiene Nuevo / Editar
 * con Cancelar y Guardar, Eliminar con confirmación y avisos de creado / actualizado / eliminado.
 */
@Component({
  selector: 'app-configuracion',
  imports: [MatTabsModule, ListaOpciones, Perfiles, Puestos, RecesosConfig, ResultadosGenerales],
  templateUrl: './configuracion.html',
  styleUrl: './configuracion.css',
})
export class Configuracion {}
