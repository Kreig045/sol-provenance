# Inicio rápido

Instala Node.js 22 o posterior y Git. Desde la raíz del proyecto ejecuta `npm --prefix cli ci` y `npm --prefix cli run build`. Usa `node /ruta/absoluta/cli/dist/index.js` como `pvs`. Ejecuta estos comandos en un repositorio Git con al menos un commit.

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

La [demostración completa](../english/quickstart.md#run-the-full-prototype) firma cinco commits, publica un anclaje y verifica la transacción, el artefacto y la detección de cambios en el registro.

[Arquitectura](architecture.md) · [Referencia de la CLI](cli-reference.md) · [Modelo de seguridad](security-model.md)
