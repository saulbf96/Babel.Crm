using System.Text.Json;
using UnoContact.Crm.Application.Configuracion;
using UnoContact.Crm.Application.Gestion;

namespace UnoContact.Crm.UnitTests;

public sealed class ServicioArbolTipificacionTests
{
    private static readonly NodoArbol SinContacto = new(5, null, "No contesta", "NO", "COMENTARIO", 14);
    private static NodoArbol Nodo(int id, int? padre, string nombre, string accion = "COMENTARIO", ReglaPromesa? regla = null, params CampoGestion[] campos) =>
        new(id, padre, nombre, "TITULAR", accion, 1, regla, campos);

    private static string Error(params NodoArbol[] nodos) =>
        Assert.Throws<ArgumentException>(() => ServicioArbolTipificacion.Validar(nodos)).Message;

    [Fact]
    public void Acepta_niveles_nuevos_y_el_orden_es_el_de_la_lista()
    {
        var r = ServicioArbolTipificacion.Validar(
        [
            SinContacto,
            Nodo(-1, null, " aclaración ", "PAGO"),
            Nodo(-2, -1, "Banco"),
            Nodo(-3, -2, "Cargo doble", campos: new CampoGestion(" Folio ", "TEXTO", true)),
            Nodo(-4, -2, "Otro"),
            Nodo(8, null, "Seguimiento"),
        ]);



        Assert.Equal([("NO CONTESTA", 1), ("ACLARACIÓN", 1), ("BANCO", 1), ("CARGO DOBLE", 1), ("OTRO", 2), ("SEGUIMIENTO", 2)], r.Select(n => (n.Nombre, n.Orden)));
        // Con opciones adentro ya no hace nada por sí misma: solo abre el siguiente nivel.
        Assert.Equal(("COMENTARIO", (byte?)null), (r[1].Accion, r[1].IdCalificacion));
        Assert.Equal((null, 5), (r[3].Id, r[0].Id));
        Assert.Equal("Folio", r[3].Campos![0].Etiqueta);
    }

    [Fact]
    public void No_deja_un_arbol_que_el_gestor_no_pueda_usar()
    {
        var a = Nodo(1, null, "A");
        Assert.Contains("al menos una", Error(a));
        Assert.Contains("al menos una", Error(SinContacto));
        Assert.Contains("sin nombre", Error(SinContacto, a with { Nombre = " " }));
        Assert.Contains("dos veces", Error(SinContacto, a, Nodo(2, null, "a ")));
        Assert.Contains("ya no existe", Error(SinContacto, Nodo(1, 99, "A")));
        Assert.Contains("mezcla", Error(SinContacto, a, Nodo(2, 5, "B")));
        Assert.Contains("niveles", Error(SinContacto, a, Nodo(2, 3, "B"), Nodo(3, 2, "C"))); // en círculo
        Assert.Contains("niveles", Error([SinContacto, a, .. Enumerable.Range(2, 10).Select(i => Nodo(i * 10, i == 2 ? 1 : (i - 1) * 10, $"N{i}"))]));
        Assert.Contains("sin contacto", Error(a, SinContacto with { Accion = "PROMESA" }));
        Assert.Contains("cómo se calcula", Error(SinContacto, Nodo(1, null, "A", "PROMESA")));
    }

    [Fact]
    public void La_regla_de_la_promesa_debe_poderse_cumplir()
    {
        string Con(ReglaPromesa r) => Error(SinContacto, Nodo(1, null, "A", "PROMESA", r));
        Assert.Contains("mínimo", Con(new("LIBRE", "NO", 3, 2, ["MENSUAL"])));
        Assert.Contains("1 a 60", Con(new("LIBRE", "NO", 1, 61, ["MENSUAL"])));
        Assert.Contains("cada cuándo", Con(new("LIBRE", "NO", 1, 2, ["DIARIO"])));
        Assert.Contains("descuento", Con(new("SALDO", DescuentoMaximo: 100)));
        Assert.Contains("de dónde", Con(new("OTRO")));

        // Lo que no aplica se limpia solo.
        var r = ServicioArbolTipificacion.Validar([SinContacto, Nodo(1, null, "A", "PROMESA", new("LIBRE", "NO", 1, 1, ["MENSUAL"], 50))])[1].Regla!;
        Assert.Empty(r.Frecuencias!);
        Assert.Equal(0, r.DescuentoMaximo);
    }

    [Fact]
    public void Las_preguntas_llevan_texto_y_las_listas_sus_opciones()
    {
        string Con(params CampoGestion[] c) => Error(SinContacto, Nodo(1, null, "A", campos: c));
        Assert.Contains("sin texto", Con(new CampoGestion(" ", "TEXTO")));
        Assert.Contains("qué se contesta", Con(new CampoGestion("X", "ARCHIVO")));
        Assert.Contains("1 a 50", Con(new CampoGestion("X", "LISTA", false, [" "])));
        Assert.Contains("iguales", Con(new CampoGestion("X", "TEXTO"), new CampoGestion("x", "FECHA")));
        Assert.Contains("hasta 15", Con([.. Enumerable.Range(1, 16).Select(i => new CampoGestion($"P{i}", "TEXTO"))]));
    }

    [Fact]
    public void Lee_la_regla_como_la_guarda_el_script_64()
    {
        var r = JsonSerializer.Deserialize<ReglaPromesa>(
            """{"calculo":"SALDO","inicial":"OPCIONAL","pagosMinimo":1,"pagosMaximo":60,"frecuencias":["SEMANAL"],"descuentoMaximo":99.99}""",
            JsonSerializerOptions.Web)!;
        Assert.Equal(("SALDO", 99.99m, "OBLIGATORIO", "OPCIONAL"), (r.Calculo, r.DescuentoMaximo, r.RazonMora, r.LugarPago));
    }
}



