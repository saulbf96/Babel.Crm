import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { TipoGestion } from '../../core/gestion/gestion.models';
import { SesionService } from '../../core/sesion/sesion.service';
import { AvisosService } from '../../shared/avisos/avisos.service';
import { REGLA_INICIAL } from '../gestion/negociacion-reglas';
import { OpcionDialogo } from './opcion-dialogo';
import { Tipificacion } from './tipificacion';
import { avisoAlAbrir, errorOpcion, filasDe, limpiar, lugaresPara, mover, poner, quePide, quitar } from './tipificacion-reglas';

const o = (idTipoGestion: number, idPadre: number | null, nombre: string, mas: Partial<TipoGestion> = {}): TipoGestion => ({
  idTipoGestion,
  idPadre,
  nombre,
  contacto: 'TITULAR',
  accion: 'COMENTARIO',
  regla: null,
  campos: null,
  ...mas,
});
const arbol = [
  o(1, null, 'ACLARACIÓN'),
  o(2, null, 'SEGUIMIENTO'),
  o(3, 1, 'QUEJA'),
  o(4, 1, 'FRAUDE'),
  o(5, null, 'NO CONTESTA', { contacto: 'NO' }),
];
const ids = (t: TipoGestion[]) => t.map((x) => x.idTipoGestion);

describe('Editor de tipificación: reglas', () => {
  it('como carpetas: lo de adentro sale al abrir', () => {
    expect(filasDe(arbol, 'si', new Set()).map((f) => [f.opcion.idTipoGestion, f.adentro])).toEqual([[1, 2], [2, 0]]);
    expect(filasDe(arbol, 'si', new Set([1])).map((f) => [f.opcion.idTipoGestion, f.nivel, f.primera, f.ultima])).toEqual([
      [1, 0, true, false],
      [3, 1, true, false],
      [4, 1, false, true],
      [2, 0, false, true],
    ]);
  });

  it('mover solo cambia el lugar entre las del mismo nivel', () => {
    expect(ids(mover(arbol, arbol[3], -1))).toEqual([1, 2, 4, 3, 5]);
    expect(ids(mover(arbol, arbol[1], 1))).toEqual([1, 2, 3, 4, 5]); // ya era la última con contacto
  });

  it('quitar se lleva lo de adentro', () => {
    expect(ids(quitar(arbol, 1))).toEqual([2, 5]);
  });

  it('poner adentro de una opción que pedía algo: avisa y deja de pedirlo', () => {
    const promesa = o(2, null, 'PROMESA', { accion: 'PROMESA', regla: REGLA_INICIAL, campos: [{ etiqueta: 'Folio', tipo: 'TEXTO', obligatorio: false }] });
    expect(avisoAlAbrir(promesa)).toContain('ya no pedirá la promesa ni sus preguntas');
    expect(avisoAlAbrir(arbol[0])).toBe('');
    const r = poner([promesa], o(-1, 2, 'PARCIAL'));
    expect(r[0]).toMatchObject({ accion: 'COMENTARIO', regla: null, campos: null });
    expect(ids(poner(arbol, { ...arbol[2], idPadre: null }))).toEqual([1, 2, 4, 5, 3]); // cambió de lugar: al final
  });

  it('no se puede meter dentro de sí misma ni pasar a "no hubo contacto"', () => {
    expect(lugaresPara(arbol[0], arbol).map((l) => l.texto)).toEqual(['Primer nivel']);
    expect(lugaresPara(arbol[1], arbol).map((l) => l.texto)).toEqual(['Primer nivel', 'Aclaración']);
  });

  it('revisa nombre, pagos, descuento y preguntas', () => {
    const promesa = (regla: object) => errorOpcion(o(-1, null, 'X', { accion: 'PROMESA', regla: { ...REGLA_INICIAL, ...regla } }), arbol);
    expect(errorOpcion(o(-1, 1, ' queja '), arbol)).toContain('Ya hay otra');
    expect(errorOpcion(o(-1, null, 'Queja'), arbol)).toBeNull(); // en otro lugar sí se puede
    expect(promesa({})).toBeNull();
    expect(promesa({ pagosMinimo: 3, pagosMaximo: 2 })).toContain('mínimo');
    expect(promesa({ pagosMaximo: 3 })).toContain('cada cuándo');
    expect(promesa({ calculo: 'SALDO', descuentoMaximo: 100 })).toContain('descuento');
    const pregunta = (etiqueta: string, opciones: string[] = []) => errorOpcion(o(-1, null, 'X', { campos: [{ etiqueta, tipo: 'LISTA', obligatorio: false, opciones }] }), arbol);
    expect(pregunta(' ')).toContain('texto de cada pregunta');
    expect(pregunta('Motivo', [' '])).toContain('opciones de “Motivo”');
    expect(pregunta('Motivo', ['A'])).toBeNull();
  });

  it('guarda solo lo que aplica y dice qué se le pide al gestor', () => {
    const l = limpiar(o(1, null, ' parcial ', { accion: 'PROMESA', regla: { ...REGLA_INICIAL, frecuencias: ['MENSUAL'], descuentoMaximo: 5 } }));
    expect(l.nombre).toBe('PARCIAL');
    expect(l.regla).toEqual(REGLA_INICIAL);
    expect(quePide(l)).toEqual(['Monto', 'Fecha de pago', 'Dónde va a pagar (opcional)', 'Razón de mora', 'Fuente de ingreso (opcional)', 'Comentario (se escribe solo)']);
  });
});

describe('Editor de tipificación: pantalla', () => {
  const reglas = { propio: true, promesaDiasMaximo: 30, promesaTopeSaldo: false, promesasActivasMaximo: 1 };
  let fixture: ComponentFixture<Tipificacion>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const boton = (texto: string) =>
    [...el().querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === texto || b.textContent!.includes(texto));
  const listo = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  async function iniciar(propio = true, permiso = true): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SesionService, useValue: { tienePermiso: () => permiso } },
        { provide: AvisosService, useValue: { exito: vi.fn(), aviso: vi.fn(), error: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Tipificacion);
    fixture.componentRef.setInput('idCartera', 14);
    fixture.componentRef.setInput('nombre', 'PRUEBA');
    fixture.detectChanges();
    http.expectOne('/api/configuracion/campanas/14/tipificacion').flush({ reglas: { ...reglas, propio }, nodos: arbol });
    http.expectOne('/api/configuracion/calificaciones-telefono').flush([]);
    await new Promise((r) => setTimeout(r)); // que termine de cargar
    await listo();
  }

  it('con la lista general solo se ve; editarla pide su permiso', async () => {
    await iniciar(false, false);
    expect(boton('Editar Seguimiento')).toBeUndefined();
    expect(boton('Editar la lista general')).toBeUndefined();
    expect(boton('Crear lista propia')).toBeDefined();
  });

  it('si la lista general no carga, se queda en la de la campaña', async () => {
    await iniciar(false);
    boton('Editar la lista general')!.click();
    http.expectOne('/api/configuracion/tipificacion-general').flush(null, { status: 500, statusText: 'Error' });
    http.expectOne('/api/configuracion/calificaciones-telefono').flush([]);
    await new Promise((r) => setTimeout(r));
    await listo();
    expect(boton('Editar la lista general')).toBeDefined();
    expect(boton('Editar Seguimiento')).toBeUndefined();
  });

  it('agregar y quitar quedan pendientes hasta Guardar cambios', async () => {
    await iniciar();
    expect(boton('Guardar cambios')).toBeUndefined();
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(((_: unknown, c: { data: { opcion: TipoGestion } }) => ({
      afterClosed: () => of({ ...c.data.opcion, nombre: 'CARGO DOBLE' }),
    })) as never);
    boton('Agregar adentro de Aclaración')!.click();
    await listo();
    expect(el().textContent).toContain('Cargo doble'); // se abre la carpeta para que se vea

    boton('Quitar Seguimiento')!.click();
    await listo();
    boton('Sí, quitar')!.click();
    await listo();
    boton('Guardar cambios')!.click();
    const peticion = http.expectOne((r) => r.method === 'PUT');
    expect(peticion.request.body.quitados).toEqual([2]);
    expect(ids(peticion.request.body.nodos)).toEqual([1, 3, 4, 5, -1]);
    expect(peticion.request.body.nodos.at(-1)).toMatchObject({ idPadre: 1, nombre: 'CARGO DOBLE' });
    peticion.flush({ reglas, nodos: arbol });
    await listo();
    expect(boton('Guardar cambios')).toBeUndefined();
  });

  it('la vista previa recorre el árbol como el gestor', async () => {
    await iniciar();
    boton('Ver como lo ve el gestor')!.click();
    await listo();
    for (const texto of ['Sí', 'Aclaración', 'Queja']) {
      [...el().querySelectorAll<HTMLButtonElement>('.previa button')].find((b) => b.textContent!.trim() === texto)!.click();
      await listo();
    }
    expect(el().querySelector('.pide')?.textContent).toContain('Comentario');
  });
});

describe('Ventana de una opción', () => {
  it('arma una promesa con sus reglas y una pregunta de lista', async () => {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: { opcion: o(-1, 1, ''), nueva: true, tipos: arbol, calificaciones: [] } },
      ],
    });
    const f = TestBed.createComponent(OpcionDialogo);
    const el = f.nativeElement as HTMLElement;
    const listo = async () => {
      f.detectChanges();
      await f.whenStable();
      f.detectChanges();
    };
    const poner = async (selector: string, valor: string) => {
      const c = el.querySelector<HTMLInputElement>(selector)!;
      c.value = valor;
      c.dispatchEvent(new Event(c.tagName === 'SELECT' ? 'change' : 'input'));
      await listo();
    };
    const enviar = async () => {
      el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
      await listo();
    };
    await listo();
    await enviar();
    expect(el.querySelector('.error')?.textContent).toContain('Escribe el nombre');

    await poner('[name=nombre]', 'Buen fin');
    await poner('[name=accion]', 'PROMESA');
    await poner('[name=calculo]', 'SALDO');
    await poner('[name=descuento]', '10');
    await poner('[name=maximo]', '3');
    await enviar();
    expect(el.querySelector('.error')?.textContent).toContain('cada cuándo');
    [...el.querySelectorAll<HTMLInputElement>('mat-checkbox input')][2].click(); // cada mes
    [...el.querySelectorAll('button')].find((b) => b.textContent!.includes('Agregar pregunta'))!.click();
    await listo();
    await poner('[aria-label="Pregunta 1"]', 'Motivo');
    await poner('[aria-label="Qué se contesta en la pregunta 1"]', 'LISTA');
    await poner('textarea', 'Enfermedad\n\nDesempleo');
    await enviar();

    expect(close).toHaveBeenCalledWith(
      expect.objectContaining({
        nombre: 'BUEN FIN',
        idPadre: 1,
        regla: { ...REGLA_INICIAL, calculo: 'SALDO', descuentoMaximo: 10, pagosMaximo: 3, frecuencias: ['MENSUAL'] },
        campos: [{ etiqueta: 'Motivo', tipo: 'LISTA', obligatorio: false, opciones: ['Enfermedad', 'Desempleo'] }],
      }),
    );
  });
});
