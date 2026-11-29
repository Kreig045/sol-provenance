# Roteiro

O protótipo atual assina atestações de commits do Git, ancora um lote na Solana e verifica a versão finalizada e o hash da compilação, quando fornecido. A [demonstração local](quickstart.md#local-demo) percorre esse fluxo. Os marcos a seguir descrevem o trabalho planejado.

## Verificações locais antes da Devnet

Compile a partir de um clone limpo. Use o [pacote portátil para Windows x64](quickstart.md#windows-demo) para executar a CLI e a demonstração local de atualização. Registre a revisão exata, as versões das ferramentas e os hashes dos arquivos SBF. Confira se um buffer diferente mantém a v1 instalada e se a mesma aprovação ainda permite instalar a v2. A execução na Devnet é a última verificação antes do envio.

## Demonstração na Devnet

Use um programa de teste pequeno em Anchor com duas versões distinguíveis. Compile as duas a partir de um clone limpo e aprove o hash de uma delas. Execute a atualização por meio de uma PDA do guardião que detenha a autoridade de atualização do programa de teste.

Publique o Program ID, os comandos, o registro de versão assinado e as assinaturas das transações. O binário aprovado deve ser instalado. Se outro binário for apresentado com a mesma aprovação, o guardião deve rejeitá-lo antes de chamar o carregador. Confira a versão instalada e os bytes do executável após cada tentativa. Registre o tamanho do binário e as unidades de computação consumidas na transação bem-sucedida.

A demonstração cobre um único fluxo de aprovação. Os marcos financiados tratam da governança em equipe, dos controles de produção e da adoção por outras equipes.

## Marco 1 — Aprovações de versão e provas privadas

Adicione um limiar de aprovação com chaves distintas de mantenedores autorizados. Vincule cada aprovação ao programa de destino, à implantação e ao hash do executável. Preserve a leitura dos registros de versão existentes. Adicione provas de Merkle com sal para que uma pessoa possa verificar uma atestação selecionada sem receber o restante do registro.

**Critérios de aceitação.** Os testes cobrem um quórum de dois entre três, chaves duplicadas ou revogadas e a reutilização de aprovações em outro programa ou implantação. O destinatário verifica uma folha divulgada usando apenas seu registro, o sal, a prova e a raiz ancorada. Alterar o registro ou o sal invalida a prova.

**Entregas.** Publique os formatos versionados de aprovação e prova, exemplos em nível de bytes e um teste de compatibilidade com os registros de versão existentes.

## Marco 2 — Guardião de atualizações e revisão com Squads

Execute a atualização protegida por meio do Squads v4. Adicione à CLI uma revisão que compare a versão atual com a proposta, mostre o hash aprovado e o hash real do buffer e indique alterações no IDL do Anchor e nas dependências antes da votação. Documente a transferência e a recuperação da autoridade. Meça o custo do guardião em compilações reais e revise as regras de autoridade e de proteção contra reutilização de aprovações.

**Critérios de aceitação.** Uma proposta aprovada no Squads instala o buffer aprovado na Devnet. Uma proposta que passou pela votação com bytes diferentes é rejeitada. Os testes cobrem aprovações obsoletas, a chamada direta ao carregador sem a assinatura do guardião e o procedimento de recuperação documentado. Publique a faixa de tamanhos testada, as medições de computação e um exemplo de revisão que aponte uma mudança no IDL.

**Entregas.** Publique um exemplo de proposta no Squads, a saída da CLI antes da votação e o procedimento de recuperação. Registre tamanhos de executáveis, consumo de computação e versões do validador testadas. Inclua os achados da revisão de segurança e o tratamento de cada um.

## Marco 3 — Compilações verificadas e atestações externas

Publique uma integração de CI que gere uma compilação verificada e um registro de versão a partir de uma revisão fixa do código-fonte. Permita que um auditor ou analisador anexe à versão o hash assinado do relatório. Mostre a origem do relatório e a chave de assinatura a quem fizer a verificação.

**Critérios de aceitação.** Um checkout limpo reproduz a compilação do exemplo público. O verificador associa a compilação à versão, aceita um relatório válido de um signatário configurado e rejeita um relatório assinado para outro binário. O exemplo funciona sem depender de um serviço de análise hospedado.

**Entregas.** Fixe as versões das ferramentas e publique o manifesto da compilação, um relatório assinado de exemplo e os comandos de verificação. Registre a rejeição esperada de um relatório vinculado ao hash de outro executável.

## Marco 4 — Verificador público e piloto

Adicione um verificador no navegador para registros de versão e provas divulgadas. Publique um guia de implantação do programa de teste e use-o na Devnet com um mantenedor independente da Solana. Registre os problemas de integração e documente as ferramentas compatíveis e os limites de implantação.

**Critérios de aceitação.** O verificador mostra os hashes aprovado e instalado e as atestações que consegue validar. Uma segunda equipe pode seguir o guia a partir de um checkout limpo e reproduzir tanto a atualização aceita quanto a rejeitada. Publique o guia, os resultados e as limitações pendentes.

**Entregas.** Publique o verificador estático, o guia para um clone limpo e o relatório do piloto. Registre os bloqueios encontrados pela equipe, como foram resolvidos e as limitações que ainda se aplicam.

## Trabalho posterior

As integrações com MCP e editores poderão reutilizar as interfaces de revisão e assinatura quando estiverem estáveis. A implantação na Mainnet depende da revisão de segurança, do teste de recuperação e dos resultados do piloto.
