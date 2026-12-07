import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AvisosService } from '../shared/avisos/avisos.service';
import { NotaRapida } from './nota-rapida';
import { DatosNota } from './nota-rapida.service';

const API = '/api/nota-rapida';
const nueva: DatosNota = { texto: '', color: 'amarillo', estado: 'cerrada', x: null, y: null, fantasma: false };

describe('Nota rápida', () => {
  let f: ComponentFixture<NotaRapida>;
  let http: HttpTestingController;
  let error: ReturnType<typeof vi.fn>;
  const q = <T extends HTMLElement>(s: string) => f.nativeElement.querySelector(s) as T | null;
  const pedido = (method: string) => http.expectOne({ method, url: API });

  async function avanzar(ms = 0): Promise<void> {
    await vi.advanceTimersByTimeAsync(ms);
    f.detectChanges();
  }
  async function entrar(guardada: DatosNota): Promise<void> {
    f = TestBed.createComponent(NotaRapida);
    f.detectChanges();
    pedido('GET').flush(guardada);
    await avanzar();
  }
  async function escribir(t: string): Promise<void> {
    const a = q<HTMLTextAreaElement>('textarea')!;
    a.value = t;
    a.dispatchEvent(new Event('input'));
    await avanzar();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    error = vi.fn();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AvisosService, useValue: { error } }],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('al entrar está como se dejó', async () => {
    await entrar({ ...nueva, texto: 'llamar a las 5', color: 'verde', estado: 'abierta', x: 40, y: 30 });
    expect(q<HTMLTextAreaElement>('textarea')!.value).toBe('llamar a las 5');
    expect(q('.nota')!.classList).toContain('verde');
    expect(q('.contador')!.textContent).toBe('14/2000');
  });

  it('se guarda sola, una vez, al dejar de escribir', async () => {
    await entrar({ ...nueva, estado: 'abierta' });
    await escribir('a');
    await avanzar(300);
    await escribir('ab');
    await avanzar(499);
    http.expectNone(API);
    await avanzar(1);
    const r = pedido('PUT');
    expect(r.request.body).toMatchObject({ texto: 'ab', estado: 'abierta' });
    r.flush(null);
    await avanzar(10_000);
  });

  it('sin conexión avisa, no pierde lo escrito y lo vuelve a intentar', async () => {
    await entrar({ ...nueva, estado: 'abierta' });
    await escribir('importante');
    await avanzar(500);
    pedido('PUT').error(new ProgressEvent('error'));
    await avanzar();
    expect(q('.contador')!.textContent).toContain('Sin conexión');
    await avanzar(5000);
    const r = pedido('PUT');
    expect(r.request.body.texto).toBe('importante');
    r.flush(null);
    await avanzar();
    expect(q('.contador')!.textContent).toBe('10/2000');
  });

  it('si no se pudo leer, no deja escribir encima de lo guardado', async () => {
    f = TestBed.createComponent(NotaRapida);
    f.detectChanges();
    pedido('GET').error(new ProgressEvent('error'));
    await avanzar();
    void f.componentInstance.abrir();
    pedido('GET').error(new ProgressEvent('error'));
    await avanzar(1000);
    expect(q('.nota')).toBeNull();
    expect(error).toHaveBeenCalled();
    void f.componentInstance.abrir(); // ya hay conexión
    pedido('GET').flush({ ...nueva, texto: 'sigue aquí' });
    await avanzar();
    expect(q<HTMLTextAreaElement>('textarea')!.value).toBe('sigue aquí');
    f.destroy();
  });

  it('al cerrar sesión se guarda lo último antes de salir', async () => {
    await entrar({ ...nueva, estado: 'abierta' });
    await escribir('lo último');
    let salio = false;
    void f.componentInstance.guardarAlSalir().then(() => (salio = true));
    await avanzar();
    expect(salio).toBe(false);
    const r = pedido('PUT');
    expect(r.request.body.texto).toBe('lo último');
    r.flush(null);
    await avanzar();
    expect(salio).toBe(true);
    f.destroy();
    await avanzar(10_000);
  });

  it('minimizar, cerrar y el modo fantasma conservan el texto', async () => {
    await entrar({ ...nueva, texto: 'hola', estado: 'abierta' });
    q('.ojo')!.click();
    await avanzar();
    expect(q('.papel')!.hasAttribute('inert')).toBe(true);
    q('.ojo')!.click();
    await avanzar();
    q('[aria-label="Minimizar nota"]')!.click();
    await avanzar();
    q('.burbuja')!.click();
    await avanzar();
    q('[aria-label="Cerrar nota"]')!.click();
    await avanzar(500);
    const r = pedido('PUT');
    expect(r.request.body).toEqual({ ...nueva, texto: 'hola', estado: 'cerrada' });
    r.flush(null);
    await avanzar();
  });
});
