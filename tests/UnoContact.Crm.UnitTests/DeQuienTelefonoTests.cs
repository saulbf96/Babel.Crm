using UnoContact.Crm.Application.Gestion;

namespace UnoContact.Crm.UnitTests;

public sealed class DeQuienTelefonoTests
{
    [Fact]
    public void Referido_guarda_nombre_parentesco_y_nota()
    {
        var d = DeQuienTelefono.Normalizar(new("referido", " Laura Pérez ", "Hermano(a)", " Marcar más tarde "));
        Assert.Equal(new DeQuienTelefono("REFERIDO", "LAURA PÉREZ", "Hermano(a)", "Marcar más tarde"), d);
    }

    [Fact]
    public void Referido_sin_nombre_ni_nota_se_acepta() =>
        Assert.Equal(new DeQuienTelefono("REFERIDO", null, "Otro", null), DeQuienTelefono.Normalizar(new("REFERIDO", " ", "Otro", "")));

    [Fact]
    public void Titular_no_lleva_datos_de_referido() =>
        Assert.Equal(new DeQuienTelefono("TITULAR"), DeQuienTelefono.Normalizar(new("TITULAR", "LAURA", "Hermano(a)", "x")));

    [Fact]
    public void Sin_dato_es_null()
    {
        Assert.Null(DeQuienTelefono.Normalizar(null));
        Assert.Null(DeQuienTelefono.Normalizar(new(" ", "LAURA", "Hermano(a)", "x")));
    }

    [Theory]
    [InlineData("REFERIDO", null)]
    [InlineData("REFERIDO", "Inventado")]
    [InlineData("AVAL", "Otro")]
    public void Rechaza_lo_que_no_es_valido(string pertenece, string? parentesco) =>
        Assert.Throws<ArgumentException>(() => DeQuienTelefono.Normalizar(new(pertenece, null, parentesco)));
}
