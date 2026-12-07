import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { inicioGuard } from './perfil.guard';
import { SesionService } from './sesion.service';

describe('Entrar a Inicio', () => {
  const probar = (conGestion: boolean) => {
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { parseUrl: (u: string) => u } },
        { provide: SesionService, useValue: { tienePermiso: () => conGestion } },
      ],
    });
    return TestBed.runInInjectionContext(() => inicioGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
  };

  it('quien tiene Gestión entra directo a Gestión', () => expect(probar(true)).toBe('/gestion/nueva'));
  it('sin Gestión, a Inicio', () => expect(probar(false)).toBe(true));
});
