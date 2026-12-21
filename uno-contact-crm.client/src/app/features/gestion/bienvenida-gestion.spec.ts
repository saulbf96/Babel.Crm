import { HttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { GestionService } from '../../core/gestion/gestion.service';
import { HerramientasService } from '../../core/herramientas/herramientas.service';
import { RecesoService } from '../../core/herramientas/receso.service';
import { inicioGuard } from '../../core/sesion/perfil.guard';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { Inicio } from '../inicio/inicio';
import { Gestion } from './gestion';

/** Recorrido real: inicia sesión, el guard lo manda a Gestión y ahí sale el logo con su animación. */
it('quien tiene Gestión ve el logo animado en Gestión al iniciar sesión, una sola vez', async () => {
  const lista = () => vi.fn().mockResolvedValue([]);
  const sesion = { idEmpleado: 1, usuario: 'ANA', idCartera: 14, cartera: 'LEGAL', perfiles: [], menu: [], permisos: ['gestion-nueva'] };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'inicio', canActivate: [inicioGuard], component: Inicio },
        { path: 'gestion/nueva', component: Gestion },
        { path: 'otra', children: [] },
      ]),
      { provide: HttpClient, useValue: { post: () => of({ debeCambiarContrasena: false }), get: () => of(sesion) } },
      { provide: GestionService, useValue: { tipos: lista(), opciones: lista(), reglas: vi.fn().mockResolvedValue(null), productividad: vi.fn().mockResolvedValue(null) } },
      { provide: HerramientasService, useValue: { agenda: lista() } },
      { provide: RecesoService, useValue: { activo: signal(null), tipos: signal([]), ocupado: signal(false) } },
      { provide: AvisosService, useValue: {} },
      { provide: MatDialog, useValue: {} },
    ],
  });
  const pantalla = await RouterTestingHarness.create();
  await TestBed.inject(SesionService).iniciarSesion('ANA', 'x');
  await pantalla.navigateByUrl('/inicio');
  const seccion = () => (pantalla.routeNativeElement as HTMLElement).querySelector('app-bienvenida section');

  expect(TestBed.inject(Router).url).toBe('/gestion/nueva');
  expect(seccion()?.classList).toContain('animar');
  expect(seccion()?.textContent).toContain('ANA');

  await pantalla.navigateByUrl('/otra');
  await pantalla.navigateByUrl('/gestion/nueva');
  expect(seccion()?.classList).not.toContain('animar');
});
