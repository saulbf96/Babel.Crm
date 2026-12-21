using UnoContact.Crm.Application.Campanas;

namespace UnoContact.Crm.UnitTests;

/// <summary>Layout de campañas (30/11/2026): reglas y detección de columnas del archivo de ejemplo.</summary>
public sealed class CampanasLayoutTests
{
    private static CampoLayout Campo(string columna, string tipo, string destino, bool obligatorio = false) =>
        new(0, columna, string.Empty, tipo, destino, obligatorio, true);

    [Fact]
    public void Layout_valido_no_tiene_errores_y_la_llave_queda_obligatoria()
    {
        var campos = ReglasLayout.Normalizar(
        [
            Campo(" CLIENTE_UNICO ", "texto", "llave"),
            Campo("NOMBRE_CTE", TiposDato.Texto, DestinosCampo.Nombre),
            Campo("SALDO_TOTAL", TiposDato.Decimal, DestinosCampo.Saldo),
            Campo("TELEFONO1", TiposDato.Telefono, DestinosCampo.Telefono),
            Campo("TELEFONO2", TiposDato.Telefono, DestinosCampo.Telefono),
            Campo("PRODUCTO", TiposDato.Texto, DestinosCampo.Adicional),
            Campo("GENERO_CLIENTE", TiposDato.Texto, DestinosCampo.Ignorar),
        ]);


        Assert.Empty(ReglasLayout.Validar(campos));
        Assert.Equal("CLIENTE_UNICO", campos[0].Columna);
        Assert.Equal("CLIENTE_UNICO", campos[0].Etiqueta); // sin etiqueta = nombre de la columna
        Assert.True(campos[0].Obligatorio);
        Assert.Equal([1, 2, 3, 4, 5, 6, 7], campos.Select(c => c.Orden));
        Assert.False(campos[6].VisibleGestor); // lo ignorado no se ve en el Gestor
    }

    [Fact]
    public void Sin_llave_o_con_dos_llaves_es_error()
    {
        var sinLlave = ReglasLayout.Normalizar([Campo("A", TiposDato.Texto, DestinosCampo.Adicional)]);
        var dosLlaves = ReglasLayout.Normalizar(
            [Campo("A", TiposDato.Texto, DestinosCampo.Llave), Campo("B", TiposDato.Texto, DestinosCampo.Llave)]);

        Assert.Contains("Marca una sola columna como número de cuenta.", ReglasLayout.Validar(sinLlave));
        Assert.Contains("Marca una sola columna como número de cuenta.", ReglasLayout.Validar(dosLlaves));
    }

    [Fact]
    public void Columnas_repetidas_sin_importar_mayusculas_es_error()
    {
        var campos = ReglasLayout.Normalizar(
            [Campo("CUENTA", TiposDato.Texto, DestinosCampo.Llave), Campo("cuenta", TiposDato.Texto, DestinosCampo.Adicional)]);

        Assert.Contains(ReglasLayout.Validar(campos), e => e.StartsWith("Columnas repetidas"));
    }

    [Fact]
    public void Tipos_deben_cuadrar_con_el_destino()
    {
        var campos = ReglasLayout.Normalizar(
        [
            Campo("CUENTA", TiposDato.Fecha, DestinosCampo.Llave),
            Campo("SALDO", TiposDato.Texto, DestinosCampo.Saldo),
            Campo("TEL", TiposDato.Entero, DestinosCampo.Telefono),
        ]);

        var errores = ReglasLayout.Validar(campos);
        Assert.Contains("El número de cuenta debe ser texto o entero.", errores);
        Assert.Contains("El saldo debe ser decimal o entero.", errores);
        Assert.Contains(errores, e => e.StartsWith("Las columnas de teléfono deben ser tipo Teléfono"));
    }

    [Fact]
    public void Analizar_detecta_tipos_y_propone_destinos()
    {
        string?[][] filas =
        [
            ["CLIENTE_UNICO", "NOMBRE_CTE", "SALDO_TOTAL", "PRODUCTO", "TELEFONO1", "FECHA_PAGO", "CP", "VACIA", "NOMBRE_AVAL"],
            ["1-2-3456-78901", "JUAN PEREZ", "1250.5", "CONSUMO", "5512345678", "2026-11-01", "01234", null, "X"],
            ["1-2-3456-78902", "ANA LOPEZ", "300", "CREDIMAX", "5587654321", "2026-11-15", "06700", "", "Y"],
            [null, null, null, null, null, null, null, null, null], // renglón en blanco: no cuenta
        ];

        var analisis = AnalizadorColumnas.Analizar(filas, "LEGAL.xlsx");
        var c = analisis.Columnas.ToDictionary(x => x.Columna);

        Assert.Equal(2, analisis.Filas);
        Assert.Equal((TiposDato.Texto, DestinosCampo.Llave), (c["CLIENTE_UNICO"].TipoSugerido, c["CLIENTE_UNICO"].DestinoSugerido));
        Assert.Equal(DestinosCampo.Nombre, c["NOMBRE_CTE"].DestinoSugerido);
        Assert.Equal((TiposDato.Decimal, DestinosCampo.Saldo), (c["SALDO_TOTAL"].TipoSugerido, c["SALDO_TOTAL"].DestinoSugerido));
        Assert.Equal((TiposDato.Telefono, DestinosCampo.Telefono), (c["TELEFONO1"].TipoSugerido, c["TELEFONO1"].DestinoSugerido));
        Assert.Equal(TiposDato.Fecha, c["FECHA_PAGO"].TipoSugerido);
        Assert.Equal(TiposDato.Texto, c["CP"].TipoSugerido); // ceros a la izquierda: texto
        // Vacía: no se ignora (puede venir llena otro día); Dato adicional tipo Texto.
        Assert.Equal((100, DestinosCampo.Adicional, TiposDato.Texto), (c["VACIA"].PorcentajeVacios, c["VACIA"].DestinoSugerido, c["VACIA"].TipoSugerido));
        Assert.Equal(DestinosCampo.Adicional, c["NOMBRE_AVAL"].DestinoSugerido); // no es el nombre del cliente
        Assert.True(c["CLIENTE_UNICO"].ValoresUnicos);
    }

    [Fact]
    public void Columna_sin_nombre_se_llama_por_su_posicion_y_las_vacias_del_final_se_quitan()
    {
        var analisis = AnalizadorColumnas.Analizar([["A", " ", "C", "", null], ["1", "x", "3", null, null]], "x.csv");

        Assert.Equal(["A", "COLUMNA_2", "C"], analisis.Columnas.Select(c => c.Columna));
        Assert.Equal(["A", "COLUMNA_2", "C"], Application.Adm.MapeadorCarga.LimpiarEncabezados(["A", "", "C", " "]));
    }

    [Fact]
    public void Analizar_rechaza_encabezados_repetidos_o_vacios()
    {
        Assert.Throws<ArgumentException>(() => AnalizadorColumnas.Analizar([["A", "a"]], "x.csv"));
        Assert.Throws<ArgumentException>(() => AnalizadorColumnas.Analizar([], "x.csv"));
    }
}
