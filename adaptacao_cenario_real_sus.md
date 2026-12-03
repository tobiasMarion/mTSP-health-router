# Adaptação da Aplicação ao Cenário Real do SUS — Atenção Primária à Saúde

## 1. Contextualização e adaptação à rotina dos ACSs

A aplicação foi concebida para apoiar o planejamento e a organização das visitas domiciliares dos Agentes Comunitários de Saúde (ACSs), considerando as particularidades operacionais da Atenção Primária à Saúde (APS) no Sistema Único de Saúde (SUS).

Para o cenário de referência, considera-se uma rotina em que os profissionais não dispõem de dispositivos móveis institucionais para utilização durante o trabalho em campo. Dessa forma, a aplicação foi projetada para utilização em ambiente desktop na UBS, com geração de folhas de campo impressas para orientar a execução das visitas.

O fluxo operacional proposto compreende três etapas:

### 1.1. Início do turno — UBS

- O responsável pelo planejamento gera ou atualiza a programação semanal de visitas, conforme a necessidade.
- O sistema disponibiliza as rotas individuais dos agentes, organizadas por dia e microárea.
- As folhas de campo são impressas e entregues aos respectivos profissionais.

### 1.2. Execução das visitas — Campo

- O ACS utiliza a folha de campo impressa como referência para seguir a sequência de visitas planejada.
- Durante as visitas, registra manualmente as informações pertinentes, incluindo o resultado de cada visita e eventuais ocorrências que possam afetar o planejamento.

### 1.3. Retorno à UBS — Registro no sistema

- O ACS ou profissional responsável realiza a transcrição das informações coletadas para a aplicação.
- O sistema atualiza o histórico de execução das visitas.
- As informações registradas ficam disponíveis para consulta e elaboração dos próximos planejamentos.

### 1.4. Possibilidade de evolução: aplicação mobile

Futuramente, a aplicação poderá disponibilizar uma interface mobile com funcionamento offline, permitindo que os ACSs registrem diretamente as informações das visitas durante o trabalho em campo, com sincronização posterior dos dados.

Entretanto, sua implementação depende da disponibilização de dispositivos institucionais aos profissionais.

A versão atual mantém, portanto, a utilização em ambiente desktop, com impressão das rotas e posterior registro das informações coletadas.

---

## 2. Requisitos técnicos para implantação em ambiente real

As intervenções descritas a seguir representam uma proposta de evolução da arquitetura atual (`acs_routing/acs_routing/`) para viabilizar sua utilização em uma infraestrutura institucional de saúde.

### 2.1. Integração com o e-SUS APS (PEC/CDS)

O sistema deverá operar como uma ferramenta complementar de planejamento e otimização das visitas domiciliares, utilizando informações provenientes da infraestrutura municipal de saúde e permitindo a atualização dos registros de execução no sistema oficial.

A integração deverá respeitar os mecanismos e formatos de interoperabilidade disponibilizados pelo Ministério da Saúde, considerando as particularidades da instalação municipal do e-SUS APS.

**Importação de dados (e-SUS APS → `acs_routing`):**

- Substituir a carga estática de famílias por um processo de atualização dos dados cadastrais e territoriais.
- Utilizar informações pertinentes à Ficha de Cadastro Individual (FCI) e à Ficha de Cadastro Domiciliar e Territorial (FCDT).
- Considerar também os registros clínicos necessários à identificação das condições que influenciam a priorização das visitas.
- Mapear as informações obtidas para o modelo interno da aplicação, associando as condições identificadas às regras de classificação de risco implementadas em `risk.py`.
- Preservar a possibilidade de revisão e alteração manual dos níveis de risco por profissionais autorizados, com registro da justificativa e do responsável pela intervenção.

**Exportação dos registros (`acs_routing` → e-SUS APS):**

- Permitir a transferência dos registros de execução das visitas para o sistema oficial.
- Considerar a estrutura e os campos da Ficha de Visita Domiciliar e Territorial (FVDT) para representar as informações pertinentes às atividades realizadas pelos ACSs.
- Garantir a integridade dos registros transmitidos, evitando duplicidade de lançamentos e perda de informações.
- Permitir a identificação de registros pendentes, transmitidos, rejeitados ou que necessitem de correção.
- Manter a correspondência entre o planejamento elaborado pela aplicação e os registros efetivamente incorporados ao sistema oficial.

**Questões a resolver:**

- Quais mecanismos de interoperabilidade estão efetivamente disponíveis e autorizados na instalação municipal do e-SUS APS?
- Quais informações cadastrais, territoriais e clínicas poderão ser acessadas pela aplicação, considerando as permissões institucionais?
- Quais são as condições de compatibilidade e homologação necessárias para a transmissão dos registros de visitas ao PEC/CDS?
- Como tratar alterações cadastrais, inconsistências e atualizações realizadas diretamente no sistema oficial?

### 2.2. Segurança, persistência e conformidade com a LGPD

A implantação em ambiente institucional exige a substituição dos mecanismos simplificados de armazenamento do protótipo por uma infraestrutura que assegure a proteção dos dados pessoais e sensíveis, a rastreabilidade das operações e a disponibilidade das informações.

**Persistência e auditoria:**

- Substituir o `sessionStorage` e o SQLite local utilizados no protótipo por um banco de dados institucional.
- Manter o histórico de planejamentos, visitas realizadas, alterações cadastrais e intervenções manuais.
- Garantir a segregação dos dados e das permissões de acesso por estabelecimento (CNES), equipe e perfil profissional.
- Registrar operações relevantes em uma trilha de auditoria, incluindo usuário responsável, data, horário e natureza da alteração.
- Garantir mecanismos de backup e recuperação das informações.

**Autenticação e autorização:**

- Implementar um mecanismo institucional de identificação dos usuários.
- Implementar controle de acesso baseado em papéis (RBAC), restringindo funcionalidades e informações conforme as atribuições de cada profissional.
- Garantir que alterações nos dados e nos parâmetros de planejamento sejam realizadas exclusivamente por usuários autorizados.

**Proteção dos dados:**

- Proteger as informações durante a transmissão e o armazenamento.
- Restringir a exposição de informações identificáveis nas interfaces, arquivos exportados e registros de aplicação.
- Estabelecer políticas de retenção, descarte e recuperação dos dados.
- Garantir a rastreabilidade dos acessos e das operações realizadas com informações pessoais e sensíveis.

**Questões a resolver:**

- Quais requisitos de segurança e governança de dados são estabelecidos pela Secretaria Municipal de Saúde?
- Quais perfis profissionais poderão acessar, consultar e modificar as informações?
- Quais são as políticas institucionais de retenção, compartilhamento e descarte dos dados?
- Como será realizada a segregação das informações entre UBSs, equipes e microáreas?

### 2.3. Geocodificação e roteirização em infraestrutura institucional

Como a aplicação utiliza informações de localização dos domicílios para calcular as rotas, sua implantação deverá considerar requisitos de privacidade, disponibilidade e atualização dos dados geoespaciais.

**Geocodificação e informações territoriais:**

- Utilizar serviços de geocodificação compatíveis com os requisitos de segurança da infraestrutura institucional.
- Considerar bases oficiais de logradouros e informações cartográficas disponibilizadas pela prefeitura.
- Garantir a consistência entre os endereços cadastrados e as coordenadas geográficas utilizadas no planejamento.
- Evitar a exposição de endereços e coordenadas identificáveis de pacientes a serviços públicos externos de geocodificação.

**Cálculo de rotas:**

- Disponibilizar infraestrutura geoespacial compatível com o processamento das rotas dentro do ambiente institucional autorizado.
- Garantir a atualização periódica das informações cartográficas utilizadas no cálculo de distâncias e tempos estimados de deslocamento.
- Considerar as características da malha viária e as particularidades geográficas dos territórios atendidos.
- Garantir a disponibilidade dos serviços de geocodificação e roteirização necessários à execução dos planejamentos.

**Questões a resolver:**

- Quais bases cartográficas e informações territoriais oficiais estão disponíveis para utilização no município?
- Quais requisitos institucionais devem ser atendidos para proteger as informações de localização dos pacientes?

### 2.4. Validação operacional e parametrização por território

Os parâmetros atualmente definidos em `acs_routing/acs_routing/config.py` deverão ser adaptáveis às características operacionais de cada UBS e de suas respectivas microáreas.

**Parametrização:**

- Permitir a configuração dos tempos estimados de atendimento (`service_time`), pesos de prioridade (`risk_weight`), intervalos-alvo entre visitas (`target_interval`), duração dos turnos (`shift_minutes`) e bônus associados a atrasos (`delay_bonus_per_day`).
- Persistir as configurações, permitindo ajustes sem necessidade de alterações no código-fonte.
- Permitir parâmetros específicos por UBS, equipe ou território, quando necessário.
- Manter o histórico das alterações realizadas nos parâmetros utilizados pelo planejador.

**Validação com os profissionais:**

- Calibrar os parâmetros com base em observações da rotina dos ACSs e na avaliação dos supervisores.
- Comparar os tempos estimados pelo sistema com os tempos efetivamente observados em campo.
- Avaliar a qualidade das rotas considerando distância percorrida, quantidade de visitas, distribuição da carga de trabalho e cumprimento das prioridades estabelecidas.
- Validar as restrições clínicas, legais e de disponibilidade de recursos com os profissionais responsáveis.
- Avaliar a adequação dos planejamentos às condições reais de trabalho das equipes.

As recomendações geradas pela aplicação deverão permanecer sujeitas à validação dos responsáveis pelo planejamento, não substituindo a avaliação profissional nem os protocolos institucionais de atendimento.

**Questões a resolver:**

- Quais parâmetros devem ser específicos de cada UBS, equipe ou microárea?
- Quais indicadores serão utilizados para avaliar a qualidade dos planejamentos?

### 2.5. Atualização cadastral e manutenção dos dados territoriais

A utilização contínua da aplicação depende da atualização das informações utilizadas no planejamento. Alterações nos cadastros domiciliares e individuais podem modificar a composição das famílias, suas condições de saúde, sua localização e, consequentemente, as prioridades de atendimento.

Para garantir a consistência dos planejamentos, deverão ser considerados os seguintes requisitos:

- Atualização periódica dos cadastros domiciliares e individuais.
- Identificação de registros desatualizados, incompletos ou inconsistentes.
- Inclusão e remoção de famílias do planejamento conforme as alterações territoriais.
- Atualização das informações geográficas quando houver mudanças de endereço.
- Preservação do histórico das alterações cadastrais relevantes para a interpretação dos planejamentos anteriores.
- Identificação de alterações que possam exigir a revisão de planejamentos já elaborados.

**Questões a resolver:**

- Qual deverá ser a frequência de atualização dos dados cadastrais e territoriais?
- Como identificar alterações que exigem a revisão de um planejamento já gerado?
- Como tratar registros incompletos ou inconsistentes sem comprometer a execução do planejador?

### 2.6. Acompanhamento da execução das visitas

O planejamento elaborado pela aplicação representa uma previsão operacional e não garante que todas as visitas programadas sejam efetivamente realizadas.

Por esse motivo, o sistema deverá distinguir os estados de planejamento e execução, permitindo registrar diferentes desfechos para as visitas.

Entre as situações que deverão ser contempladas estão:

- Visita planejada.
- Visita realizada.
- Cidadão ausente.
- Visita recusada.
- Visita não realizada por outros motivos.

O registro desses resultados deverá permitir a atualização do histórico de execução e fornecer informações para os planejamentos seguintes.

**Questões a resolver:**

- Como representar os diferentes desfechos das visitas de acordo com os instrumentos oficiais do e-SUS APS?
- Quais situações deverão provocar a reprogramação automática ou a revisão manual das visitas?
- Como avaliar o cumprimento dos planejamentos e identificar recorrências de visitas não realizadas?

---

## 3. Matriz comparativa: protótipo atual vs. cenário de produção

| Componente | Protótipo atual | Cenário de produção |
|---|---|---|
| **Ambiente de utilização** | Aplicação web em navegador desktop. | Aplicação web hospedada em infraestrutura institucional, acessível nas UBSs autorizadas. |
| **Dispositivo de campo** | Folha de campo impressa em A4. | Folha de campo impressa em A4, com possibilidade de identificação por QR Code. |
| **Fonte de dados** | Arquivo CSV com dados sintéticos do território (`familias_partenon_microareas_1_8.csv`). | Dados institucionais atualizados a partir de fontes autorizadas do e-SUS APS e demais sistemas municipais pertinentes. |
| **Persistência** | `sessionStorage` e SQLite local. | Banco de dados institucional, com backup, controle de acesso e auditoria. |
| **Privacidade** | Identificadores e dados pessoais sintéticos, com utilização de ruas e coordenadas reais. | Dados reais protegidos por controles de acesso, criptografia e políticas institucionais de segurança. |
| **Classificação de risco** | Regras determinísticas de sentinelas (R0, R1, R2 e R3), com possibilidade de alteração manual. | Classificação baseada em dados institucionais e regras clínicas validadas, com possibilidade de revisão por profissionais autorizados. |
| **Planejamento** | Arquitetura hierárquica: otimização geográfica por Nearest Neighbor + 2-opt e planejamento STRIPS/PDDL para restrições clínicas, legais e de recursos. | Arquitetura de planejamento integrada aos dados institucionais, com parametrização territorial e validação operacional. |
| **Geocodificação e mapas** | Serviços configurados para o ambiente de desenvolvimento. | Serviços geoespaciais institucionais, com bases cartográficas atualizadas e proteção das informações de localização. |
| **Registro das visitas** | Registro das informações na aplicação após a execução em campo. | Registro integrado ao fluxo institucional, com acompanhamento dos desfechos e compatibilidade com os instrumentos oficiais de registro. |
| **Autenticação** | Acesso simplificado para demonstração do protótipo. | Autenticação institucional e controle de acesso baseado em papéis (RBAC). |
| **Configuração** | Parâmetros definidos no código-fonte. | Parâmetros persistidos e configuráveis por UBS, equipe ou território. |
| **Escalabilidade** | Execução local dos algoritmos e serviços da aplicação. | Infraestrutura institucional dimensionada conforme a quantidade de UBSs, equipes e planejamentos simultâneos. |

---

## 4. Considerações sobre a evolução arquitetural

A evolução para um ambiente de produção deverá preservar a separação de responsabilidades estabelecida na arquitetura atual, mantendo independentes as etapas de otimização geográfica, planejamento clínico-operacional e acompanhamento da execução.

Essa separação permite que as adaptações necessárias à integração institucional e à infraestrutura de produção sejam realizadas sem comprometer a lógica central do planejador.

### 4.1. Camada de otimização geográfica

Responsável pela organização espacial das visitas domiciliares, considerando a localização dos domicílios, as distâncias entre os pontos e a distribuição das visitas entre os agentes e os períodos de planejamento.

A evolução dessa camada deverá considerar a precisão dos dados geográficos, as características dos territórios e os tempos efetivos de deslocamento.

### 4.2. Camada de planejamento clínico-operacional

Responsável por determinar a viabilidade dos planejamentos a partir das restrições clínicas, legais, temporais e de disponibilidade de recursos.

A utilização de planejamento automatizado permite representar as condições necessárias à execução de determinadas atividades, considerando as qualificações profissionais, os equipamentos disponíveis e as restrições estabelecidas pelos protocolos aplicáveis.

A evolução dessa camada deverá preservar a consistência das restrições representadas e permitir sua validação pelos responsáveis técnicos.

### 4.3. Camada de execução e acompanhamento

Responsável pelo registro dos resultados das visitas, pelo acompanhamento do cumprimento dos planejamentos e pela disponibilização das informações necessárias às próximas execuções do planejador.

A integração dessa camada aos registros institucionais deverá garantir a consistência entre as atividades planejadas, as efetivamente realizadas e os dados registrados no sistema oficial.

---

## 5. Considerações finais

A adaptação da aplicação ao cenário real do SUS envolve não apenas a evolução da infraestrutura tecnológica, mas também a adequação dos fluxos de trabalho, dos mecanismos de integração e dos critérios de planejamento às condições operacionais das equipes de Atenção Primária à Saúde.

A utilização da UBS Partenon como unidade de referência permite contextualizar o desenvolvimento a partir de um território real, considerando suas características geográficas e a organização do trabalho dos ACSs.

Entretanto, a implantação em ambiente assistencial depende de validações adicionais junto à Secretaria Municipal de Saúde e aos profissionais envolvidos, especialmente quanto ao acesso aos dados institucionais, à interoperabilidade com o e-SUS APS, à segurança das informações e à adequação das regras de planejamento.

As propostas apresentadas constituem, portanto, um conjunto de requisitos e objetivos para a evolução do protótipo, não representando funcionalidades já implementadas nem uma especificação definitiva de implantação.