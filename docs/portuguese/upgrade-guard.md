# Especificação do guardião de atualizações

Status: proposta. O [formato de versão atual](architecture.md) permite ancorar o hash de um artefato. A ancoragem por si só não outorga autoridade para atualizar um programa.

## Aprovação da versão

A aprovação vincula os IDs do repositório e da versão ao Program ID de destino, ao slot da implantação atual, ao SHA-256 do executável proposto e ao seu tamanho em bytes. Confira se o endereço ProgramData corresponde ao programa de destino. A aprovação é emitida no cluster de destino e vale para uma única atualização bem-sucedida. Uma mudança na implantação atual invalida as aprovações pendentes para ela.

O guardião aceita aprovações do quórum de mantenedores configurado ou de um cofre Squads configurado. No fluxo do Squads, a proposta chama o guardião com os dados exatos da aprovação da versão, e o Squads exige o quórum de seus membros. A PDA do guardião detém a autoridade de atualização e assina a chamada ao carregador. Uma alteração na política de aprovação invalida as aprovações ainda não usadas sob a política anterior.

## Execução

Verifique a aprovação, o programa de destino, a propriedade das contas pelo carregador, ProgramData e a autoridade do buffer. Calcule o hash dos bytes de código no buffer, sem o cabeçalho da conta, e compare o hash e o tamanho com a aprovação. Comece com um buffer cuja região de código tenha exatamente o tamanho aprovado. Use o mesmo buffer para a conferência e a chamada ao carregador em uma só transação. Consuma a aprovação apenas quando a atualização for bem-sucedida.

Após a atualização, use o tamanho aprovado para calcular o hash do executável em ProgramData. Os bytes além desse tamanho devem ser preenchimento com zeros. Distinga o hash dos bytes exatos daquele retornado por `solana-verify`. Documente as regras de conversão ou comparação com casos de teste que cubram zeros finais.

Comece com loader-v3 na Devnet. Registre o consumo de computação e o maior tamanho testado de ponta a ponta com o guardião e o carregador. Rejeite buffers fora da faixa compatível antes de chamar o carregador. Os limites de produção dependem dessas medições.

## Revisão da versão

Antes da votação, a CLI mostra o programa e o cluster de destino, a versão ou commit atual e proposto, o estado da aprovação, o hash esperado da compilação, o hash real do buffer e o resultado da comparação. Uma divergência é um erro. Indique dados ausentes como indisponíveis.

Quando houver IDLs do Anchor para as duas versões, compare os nomes das instruções, os tipos e a ordem dos argumentos e as listas de contas obrigatórias. Sinalize instruções removidas e mudanças em contas obrigatórias, atributos de assinatura ou escrita e argumentos. Se as duas revisões estiverem disponíveis, indique se houve mudança em `Cargo.lock`. Essas informações auxiliam a revisão. As diferenças descrevem o IDL e o arquivo de dependências travadas. Os mantenedores continuam responsáveis por revisar o comportamento do programa e as mudanças nas dependências. Se o registro da versão contiver hashes desses arquivos, confira os hashes antes de exibir os arquivos como verificados.

## Evidências e divulgação

Uma atestação externa identifica a versão, o programa de destino, o hash do executável, o hash do relatório e o signatário. O verificador usa o signatário esperado ou a política configurada para validá-la. A assinatura identifica quem atestou aqueles bytes. A confiança na qualidade e nas conclusões da auditoria depende desse signatário.

Use um formato de prova versionado para folhas com sal. Gere um sal aleatório distinto por folha e guarde-o com os dados privados da prova até a divulgação. O registro divulgado e sua prova comprovam a inclusão na árvore ancorada. Os demais registros permanecem privados. A prova se refere apenas à folha divulgada e não demonstra a conformidade de toda a versão com uma política. Preserve a verificação do formato de árvore atual.

## Confiança e recuperação

O guardião pode exigir a correspondência do hash enquanto sua PDA detiver a autoridade de atualização do programa de destino e seu código e configuração estiverem sob a governança esperada. A aprovação mostra que a autoridade configurada aprovou o hash. Uma compilação reproduzível ou uma atestação independente vincula o hash ao código-fonte em uma evidência separada.

Documente como cancelar uma aprovação ainda não usada, trocar os aprovadores e recuperar o controle de um programa de teste. Demonstre a recuperação com a mesma governança usada nas atualizações. Se uma transferência retirar a autoridade da PDA do guardião, ele deixa de exigir a conferência do hash. O verificador deve mostrar a autoridade atual separada do histórico de aprovações.

Consulte [a implantação de programas Solana](https://solana.com/developers/docs/core/programs/program-deployment), [a gestão de programas no Squads](https://docs.squads.so/main/navigating-your-squad/developers-assets/programs) e [Solana Verified Builds](https://solana.com/developers/docs/programs/verified-builds).
