# Início rápido

Instale o Git e o Node.js 22 ou posterior. Na raiz do projeto, execute `npm --prefix cli ci` e `npm --prefix cli run build`. Use `node /caminho/absoluto/cli/dist/index.js` como `pvs`. Execute os passos em um repositório Git com pelo menos um commit.

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

A [demonstração completa](../english/quickstart.md#run-the-full-prototype) assina cinco commits, publica uma ancoragem e verifica a transação, o artefato e a detecção de alterações no registro.

[Arquitetura](architecture.md) · [Referência da CLI](cli-reference.md) · [Modelo de segurança](security-model.md) · [Roteiro](roadmap.md) · [Especificação do guardião de atualizações](upgrade-guard.md)

<a name="windows-demo"></a>

## Executar a demonstração local no Windows x64

Extraia o pacote portátil para Windows x64 e execute `run-demo.cmd`. O pacote inclui as ferramentas e os arquivos SBF e inicia um validador local. Veja as [instruções de execução e empacotamento](../english/quickstart.md#windows-demo).

[Compile e execute a demonstração local no Linux x86_64](../english/quickstart.md#linux-demo).

<a name="local-demo"></a>

## Demonstração local

A demonstração assina cinco commits, ancora um registro de versão e verifica a transação finalizada e o artefato. Também testa se alterações no registro assinado ou no artefato são detectadas. Os [comandos da demonstração](../english/quickstart.md#run-the-full-prototype) estão disponíveis em inglês.
