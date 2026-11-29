# Modelo de segurança

## Modelo de ameaças e premissas de confiança

- **Chave e declaração.** Uma assinatura Ed25519 identifica a chave que assinou o manifesto do commit e permite detectar alterações nos bytes assinados. A associação entre a chave e uma pessoa ou um agente exige evidências independentes. Quem controla a chave privada pode assinar informações incorretas de autoria ou de revisão.
- **Ancoragem e tempo.** Um registro finalizado na Solana guarda a declaração do mantenedor e o slot de execução. Uma assinatura válida e uma prova de Merkle demonstram que o registro assinado correspondente existia até aquele slot. O horário da rede é aproximado. O horário local da assinatura é declarado pelo signatário.
- **Escopo da verificação.** O contrato armazena a raiz e as métricas declaradas. Verificar a inclusão exige os registros e as provas. Conferir o hash exige o artefato. Verificar de forma independente a contribuição da IA exige evidências do processo de desenvolvimento.
- **Autoridade e revogação.** A verificação depende da rede esperada, do ID do programa, da sua política de atualização, da autoridade do repositório e das chaves dos mantenedores. Na versão 0.1, um mantenedor registrado com chave válida pode ancorar uma versão. A revogação impede novas âncoras por essa chave no repositório. Registros ancorados pela primeira vez no slot de revogação ou depois exigem prova independente de inclusão anterior à revogação.
- **Publicação via Git.** O hook local verifica nomes de caminhos em todo o histórico enviado, incluindo arquivos apagados depois. A proteção depende da instalação e execução do hook. Segredos com nomes inesperados podem passar pela verificação.

A [especificação do guardião de atualizações](upgrade-guard.md) descreve as premissas de confiança e os procedimentos de recuperação ao transferir a autoridade para o guardião proposto.
