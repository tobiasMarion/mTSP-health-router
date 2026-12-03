# Implementação e Integração do Sistema


## 1. Arquitetura da aplicação

A aplicação integra uma interface web ao backend Python do projeto `acs_routing`, utilizando Flask para disponibilizar as funcionalidades de planejamento e acompanhamento das visitas domiciliares.

A implementação é organizada em três componentes principais:

- **Interface web:** apresenta as telas de gerenciamento, planejamento semanal, visualização das rotas e fechamento diário. O estado da sessão do protótipo é mantido no `sessionStorage` do navegador.
- **Backend Flask:** disponibiliza os endpoints da aplicação e realiza a comunicação entre a interface e os serviços de domínio.
- **Núcleo de planejamento:** processa os dados das famílias, calcula prioridades e executa o algoritmo de otimização das rotas.

O serviço `route_planner_service.py` adapta os dados do cenário da UBS Partenon aos modelos utilizados pelo núcleo de planejamento. A renderização de mapas e documentos é organizada no módulo `route_export.py`.

### 1.1 Painel SSR legado (mantido isolado)

Por compatibilidade com a integração web anterior e com a suíte de testes (`acs_routing/tests/test_web.py`), o arquivo `acs_routing/acs_routing/web.py` mantém isoladas as rotas do painel SSR legado (`/painel-legado`, `/novo`, `/planos`, `/login` e `/logout`), acessíveis diretamente por URL ou como página inicial mediante `ACS_WEB_LEGACY_UI=1`.

Esse fluxo legado é independente das quatro telas principais do protótipo (que operam exclusivamente com `sessionStorage` e `/api/*`) e mantém os seguintes recursos específicos:

- persistência em **SQLite** (`acs_routing/instance/acs_web.sqlite3`, configurável via `ACS_WEB_DATABASE`) para famílias, agentes, histórico de planos e visitas concluídas;
- importação direta de arquivos **Excel (`.xlsx`)** além de CSV, via `openpyxl` (`POST /familias/importar`);
- mapas interativos em Leaflet com consulta opcional a geocodificação (`ACS_GEOCODER_URL`) e OSRM (`ACS_MAP_OSRM_URL`), exportação em CSV/GPX e impressão pelo navegador (`window.print()`).

## 2. Funcionamento do algoritmo de planejamento

O planejamento semanal combina a classificação de risco das famílias com a otimização da distribuição e da sequência das visitas.

### 2.1 Classificação de risco

A classificação utiliza a escala de Coelho-Savassi, considerando sentinelas domiciliares para calcular a pontuação de cada família.

| Classe | Pontuação |
|---|---:|
| R0 | Menor que 5 |
| R1 | 5–6 |
| R2 | 7–8 |
| R3 | 9 ou mais |

As classes de risco influenciam a prioridade das visitas, o tempo estimado de atendimento e o intervalo-alvo entre visitas.

### 2.2 Cálculo de recompensas

A função de recompensa considera diferentes condições para determinar a conveniência de visitar cada família em determinado dia:

- classificação de risco;
- proximidade do dia ideal de visita;
- tempo transcorrido desde a última visita;
- existência de dias fixos de atendimento;
- prioridades definidas manualmente.

Famílias com dia fixo ativo recebem prioridade no dia estabelecido. Para as demais, a recompensa considera os fatores de risco e a necessidade de atendimento.

### 2.3 Otimização das rotas

O algoritmo utiliza **GRASP (Greedy Randomized Adaptive Search Procedure)** para construir o planejamento semanal, considerando os agentes, os dias disponíveis, os deslocamentos e os tempos de atendimento.

A construção das rotas considera a relação entre recompensa e custo de deslocamento e atendimento, respeitando o limite de duração do turno e evitando a repetição de famílias na mesma semana.

Em seguida, uma busca local aplica operações de 2-Opt, inserção e substituição para melhorar as rotas construídas. O processo é repetido conforme o número de iterações configurado, selecionando o planejamento com maior recompensa total.

### 2.4 Cálculo dos deslocamentos

O cálculo depende do modo de execução:

- **Aplicação web e modo local:** utiliza distâncias geográficas calculadas pela fórmula de Haversine, com velocidade média de caminhada de 5 km/h.
- **Execução pela CLI:** permite utilizar o OSRM com perfil de caminhada (`foot`), considerando tempos de deslocamento assimétricos entre pontos.

## 3. Dados e configuração

O protótipo utiliza uma base CSV com 38 famílias georreferenciadas, contendo identificadores, coordenadas e atributos utilizados na classificação de risco e no planejamento.

Também são considerados dados sobre a última visita, prioridades manuais e restrições de dias fixos, quando disponíveis.

Os principais parâmetros do planejamento são configuráveis, incluindo:

- duração máxima do turno;
- tempo de atendimento por classe de risco;
- peso de cada classe de risco;
- intervalo-alvo entre visitas;
- número de iterações do GRASP;
- parâmetros da função de recompensa;
- data inicial do planejamento.

Essa configuração permite ajustar o comportamento do algoritmo sem alterar diretamente sua implementação.

## 4. Funcionalidades implementadas

A integração entre interface e backend disponibiliza as seguintes funcionalidades:

- **Gerenciamento das famílias:** consulta dos registros utilizados no planejamento.
- **Priorização manual:** sinalização de famílias prioritárias e registro de justificativas.
- **Planejamento semanal:** execução do algoritmo para distribuir as visitas entre seis ACS ao longo de cinco dias úteis.
- **Visualização das rotas:** apresentação das visitas por agente e dia, com endereços, indicadores clínicos, prioridades e duração estimada.
- **Painel de acompanhamento:** exibição de informações sobre a equipe, a cobertura e as visitas prioritárias.
- **Relatórios:** apresentação dos resultados do planejamento.
- **Fechamento diário:** registro de visitas realizadas, ausências e recusas.

A execução do planejamento é disponibilizada pelo endpoint `POST /api/planejar`, enquanto o registro do fechamento diário utiliza `POST /api/fechamento`.

## 5. Testes e limitações do protótipo

O projeto possui testes unitários e de integração para componentes do núcleo de planejamento, carregamento de dados, interface desktop e aplicação web.

Entre as limitações atuais, destacam-se:

- utilização de uma base CSV, sem sincronização com sistemas institucionais;
- identificação e informações dos agentes previamente definidas no protótipo;
- cálculo de deslocamento pela fórmula de Haversine na aplicação web, sem consideração da malha viária e da topografia;
- representação geográfica simplificada;
- ausência de persistência institucional do histórico de planejamento e execução;
- busca local realizada dentro de cada dia, sem otimização conjunta entre dias diferentes;
- ausência de restrições explícitas de atribuição por microárea e de declividade no solver principal.

## 6. Documentação complementar

Os requisitos, as adaptações necessárias e as possibilidades de evolução para aplicação em um cenário real do SUS estão descritos em documento específico:

[**Adaptação ao Cenário Real do SUS**](adaptacao_cenario_real_sus.md).