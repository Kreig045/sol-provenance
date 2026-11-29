# Inicio rápido

Instala Node.js 22 o posterior y Git. Desde la raíz del proyecto ejecuta `npm --prefix cli ci` y `npm --prefix cli run build`. Usa `node /ruta/absoluta/cli/dist/index.js` como `pvs`. Ejecuta estos comandos en un repositorio Git con al menos un commit.

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

La [demostración completa](../english/quickstart.md#run-the-full-prototype) firma cinco commits, publica un anclaje y verifica la transacción, el artefacto y la detección de cambios en el registro.

[Arquitectura](architecture.md) · [Referencia de la CLI](cli-reference.md) · [Modelo de seguridad](security-model.md) · [Hoja de ruta](roadmap.md) · [Especificación del guardián de actualizaciones](upgrade-guard.md)

<a name="windows-demo"></a>

## Ejecutar la demostración local en Windows x64

Extrae el paquete portátil de Windows x64 y ejecuta `run-demo.cmd`. El paquete contiene las herramientas y los archivos SBF, y arranca un validador local. Consulta las [instrucciones de ejecución y empaquetado](../english/quickstart.md#windows-demo).

[Compila y ejecuta la demostración local en Linux x86_64](../english/quickstart.md#linux-demo).

<a name="local-demo"></a>

## Demostración local

La demostración firma cinco commits, ancla un registro de lanzamiento y verifica la transacción finalizada y el artefacto. También comprueba que se detecten cambios en el registro firmado o en el artefacto. Los [comandos de la demostración](../english/quickstart.md#run-the-full-prototype) están disponibles en inglés.
