import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: '<router-outlet />',
})
export class App {
  constructor() {
    // Al abrir una ventana, Angular marca el resto de la página como oculta para lectores de pantalla
    // (aria-hidden) y al cerrar la última la desmarca. Si una ventana se cierra y en ese momento se abre
    // un aviso ("Cambios guardados"), esa cuenta se descuadra y la página se quedaba oculta para siempre:
    // un lector de pantalla ya no leía nada (lo encontraron las pruebas automáticas el 09/12/2026).
    // Cuando ya no queda ninguna ventana abierta, nada debe estar oculto.
    const dialogo = inject(MatDialog);
    const destapar = () => {
      if (dialogo.openDialogs.length > 0) return;
      for (const e of Array.from(document.body.children)) {
        if (!e.classList.contains('cdk-overlay-container') && e.getAttribute('aria-hidden') === 'true') e.removeAttribute('aria-hidden');
      }
    };
    dialogo.afterAllClosed.pipe(takeUntilDestroyed()).subscribe(() => {
      setTimeout(destapar);
      setTimeout(destapar, 600); // por si el aviso termina de ocultar la página un instante después
    });
  }
}
