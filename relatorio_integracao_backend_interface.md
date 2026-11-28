# Relatório Técnico: Integração da Interface com o Backend e Roadmap para Produção
**Projeto:** mTSP Health Router • Roteamento Otimizado para Agentes Comunitários de Saúde (ACS)  
**Território Piloto:** Unidade Básica de Saúde Partenon (UBS Partenon) — Porto Alegre / RS  
**Objetivo:** Documentar as pontas soltas que o protótipo possui e que devem ser ajustadas para que o produto seja utilizado em um contexto real.

---

## 1. Visão Geral da Integração Realizada

O objetivo desta etapa foi conectar a interface de usuário do protótipo web ao algoritmo de otimização em Python (`acs_routing`), transformando telas que antes continham dados puramente fictícios em um **protótipo funcional de ponta a ponta**. 

O sistema agora calcula rotas **na hora** sob demanda, recebe parâmetros de entrada do usuário (famílias adicionais, justificativas textuais e flags de prioridade máxima, carga horária e percentual em campo), executa o solver heurístico multiobjetivo (GRASP) e distribui as visitas entre os agentes ao longo dos 5 dias úteis da semana.

```
                    ARQUITETURA DA INTEGRAÇÃO
┌────────────────────────────────────────────────────────────────────────┐
│                        CAMADA DE APRESENTAÇÃO                          │
│                                                                        │
│  [Tela Inicial] ──► [Novo Planejamento] ──► [Plano Atual] ──► [Fechamento]
│   (Métricas e        (Seleção e Urgência      (Cards ACS,      (Check-in de 
│    Painel UBS)        das 38 Famílias)         Roteiro/Dia)     Visitas)   
└───────▲────────────────────┬──────────────────────▲─────────────────┬──┘
        │                    │ POST /api/planejar   │                 │
        │ GET /api/planejamento/atual               │                 │ POST
        │                    ▼                      │                 │ /api/fechamento
┌───────┴───────────────────────────────────────────┴─────────────────▼──┐
│         BACKEND WEB MODULAR EM FLASK (acs_routing/acs_routing/)        │
│  • web.py: App Factory Flask, SQLite, Autenticação, CSRF e Rotas SSR   │
│  • prototype_api.py: Blueprint das 4 telas (prototipo/) e API /api/*   │
│  • route_planner_service.py: Serviço de domínio UBS Partenon ↔ GRASP   │
│  • route_export.py: Mapas vetoriais SVG, Fichas A4 HTML e PDF ReportLab│
└────────────────────────────────────┬───────────────────────────────────┘
                                     │ Executa na hora
                                     ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   MOTOR DE OTIMIZAÇÃO (acs_routing)                    │
│  • Estratificação de Risco Coelho-Savassi (R0, R1, R2, R3)             │
│  • Função de Recompensa Ponderada (reward.py)                          │
│  • Matriz de Viagem Haversine (TravelMatrix) a 5 km/h a pé             │
│  • Heurística Construtiva e Busca Local GRASP (weekly_planner.py)      │
│  • Preenchimento de Capacidade Ociosa (_fill_unused_capacity)          │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. O que Está Funcional e Dinâmico (Calculado na Hora)

Todas as funcionalidades a seguir foram integradas e respondem em tempo real no protótipo:

1. **Carga Dinâmica de Famílias Reais do Território:**
   - Foi estruturado um dataset georreferenciado (`prototipo/data/familias_partenon_microareas_1_8.csv`) cobrindo 38 famílias distribuídas nas microáreas 1 a 6 da UBS Partenon (Morro da Cruz, Santo Antônio, Vila João Pessoa, Campo da Tuca).
   - As famílias carregam atributos clínicos reais (Acamado, Desnutrição grave, Hipertensão, Diabetes, Maior de 70 anos, etc.) e coordenadas geográficas (latitude/longitude).
   - A tabela na tela **Novo Planejamento** (`tela_forms/code.html`) faz a requisição `GET /api/familias` e renderiza todas as 38 famílias dinamicamente com seus respectivos números de cadastro, nomes dos chefes de família, endereços e condições clínicas.

2. **Atribuição Manual de Prioridade Máxima na Interface:**
   - O usuário pode marcar qualquer família como **Prioridade Máxima**.
   - Ao ativar o checkbox, o campo **Motivo** é habilitado para digitação imediata da justificativa.
   - Esses dados são enviados no payload do formulário para o backend (`manual_priority: "urgente"`, `motivo: "..."`), aplicando um peso de recompensa 4x (`reward.py`) que força o solver a priorizar o agendamento dessa família.

3. **Cálculo Instantâneo com o Solver do Backend:**
   - Ao clicar em **"GERAR PLANEJAMENTO DA SEMANA"**, a interface envia os parâmetros para o endpoint `POST /api/planejar` (servido pelo Blueprint `prototype_api.py` em `acs_routing.web`).
   - O serviço de domínio (`route_planner_service.py`) monta a matriz de distâncias a pé (5 km/h) com `TravelMatrix.from_coordinates()` e executa o planejador semanal GRASP (`weekly_planner.plan_week`).
   - O resultado é armazenado exclusivamente em `sessionStorage` no navegador (descartado automaticamente ao fechar a aba/navegador, mantendo a base padrão isolada) e conta com fallback autônomo em `prototipo/assets/prototipo_engine.js` para uso offline.

4. **Visualização do Plano Individual e Modal de Roteiro Detalhado:**
   - A tela **Plano Atual** (`tela_agentes/code.html`) lê `GET /api/planejamento/atual` e atualiza automaticamente:
     - O contador superior: total de famílias alocadas (ex: 38 de 38).
     - O número de famílias e a estimativa de horas de cada ACS.
     - A tabela de **Resumo da Força de Trabalho por Microárea**, atualizando as contagens de famílias e visitas de risco R3 por microárea.
   - **Novo Modal Interativo "Ver Roteiro":** Cada agente possui um botão dedicado que abre uma janela com a distribuição dia a dia (Segunda a Sexta), mostrando cada família na ordem da rota, endereço, tags clínicas, duração prevista e badge de urgência.

5. **Sincronização do Painel da Tela Inicial:**
   - A tela **Início** (`tela_inicial/code.html`) consome o plano ativo e atualiza os 3 cards principais de métricas:
     - **Recursos Humanos:** total de ACS com rotas geradas.
     - **Meta Domiciliar:** total de famílias agendadas e percentual de cobertura.
     - **Atenção Prioritária:** contagem de visitas de risco R3 / urgentes.

6. **Relatório Operacional Textual e Exportação:**
   - O endpoint `GET /api/relatorio/plano` gera e serve em texto puro a discriminação completa do solver com tempos diários, durações de visita e classificação de risco para conferência ou impressão.

7. **Registro de Atendimentos no Fechamento do Dia:**
   - A tela **Atualização e Fechamento do Dia** (`tela_atualização/code.html`) conecta o modal de conclusão à rota `POST /api/fechamento`, persistindo os atendimentos realizados, ausências e recusas.

---

## 3. O que Ficou Simplificado ou Hardcoded para o Protótipo

Para permitir que a integração fosse entregue sem mudanças de alto risco na arquitetura, mantendo o protótipo leve e responsivo, os seguintes pontos foram mantidos hardcoded ou simplificados:

| Componente | No Protótipo Atual | Comportamento / Razão |
| :--- | :--- | :--- |
| **Identificação dos Agentes** | 6 Agentes fixos (Juliana, Carlos, Maria, Roberto, Patrícia, Marcos) | O algoritmo recebe e distribui dinamicamente as famílias entre 6 agentes, mas os nomes, números de matrícula e fotos no card continuam fixados no código HTML/servidor. |
| **Matriz de Viagem** | Estimativa Haversine (5,0 km/h a pé) | A distância entre duas casas é calculada pela distância euclidiana/geodésica plana em vez de um grafo de ruas real. |
| **Mapa Cartográfico** | Imagem estática representativa do Partenon | A visualização espacial usa a imagem esquemática da UBS Partenon já existente no protótipo, em vez de um mapa vetorial interativo com pins dinâmicos (Leaflet/Mapbox). |
| **Exportação de Fichas (PDF/ZIP)** | Redirecionamento para o Relatório do Solver (`/api/relatorio/plano`) | Os botões de exportar abrem a listagem textual formatada do solver. Não há ainda um gerador headless de documentos PDF formatados com brasão do Ministério da Saúde. |
| **Seleção do Dia no Fechamento** | Focado em um dia representativo (ex: Quinta-feira / Dia 4) | A tela de fechamento apresenta uma lista fixa de casas do turno diário para simular o registro de campo de um agente específico. |

---

## 4. O que é Preciso Implementar a Mais para Produção ("Encaixar Direitinho")

Para transformar este protótipo funcional em uma solução de nível governamental/empresarial homologada para uso diário na Atenção Primária à Saúde (APS), os seguintes módulos e arquiteturas precisam ser desenvolvidos:

```
                          ROADMAP PARA PRODUÇÃO
┌───────────────────────┐   ┌───────────────────────┐   ┌───────────────────────┐
│     1. BANCO DE       │   │  2. ROTEAMENTO REAL   │   │   3. INTEGRAÇÃO COM   │
│   DADOS RELACIONAL    │   │  COM TOPOGRAFIA OSRM  │   │     O E-SUS APS PEC   │
│   PostgreSQL/PostGIS  │──►│   Declividade morros  │──►│  Thrift API / Fichas  │
│  Modelagem completa   │   │  Porto Alegre / relevo│   │ CDS 02 e CDS 03 MS    │
└───────────────────────┘   └───────────────────────┘   └───────────────────────┘
            │                           │                           │
            ▼                           ▼                           ▼
┌───────────────────────┐   ┌───────────────────────┐   ┌───────────────────────┐
│   4. PWA / MOBILE     │   │   5. SEGURANÇA E      │   │  6. REPLANEJAMENTO    │
│    OFFLINE-FIRST      │   │     LGPD / AUDIT      │   │   DINÂMICO EM CAMPO   │
│  Sincronização em     │──►│ Perfis Enfermeiro/ACS │──►│ Falta de funcionário, │
│  locais sem sinal 4G  │   │ Gov.br e criptografia │   │ remanejamento urgente │
└───────────────────────┘   └───────────────────────┘   └───────────────────────┘
```

### 4.1. Camada de Dados e Persistência Estruturada (PostgreSQL + PostGIS)
- **Problema Atual:** Dados armazenados em arquivos CSV e JSON locais no disco.
- **Implementação Necessária:**
  - Banco de dados relacional com extensão geoespacial (`PostgreSQL` + `PostGIS`).
  - Modelagem relacional completa:
    - `t_unidade_saude` (UBS Partenon, coordenadas da sede, horário de funcionamento).
    - `t_microarea` (polígonos territoriais georreferenciados delimitando cada microárea).
    - `t_profissional_acs` (matrícula, microárea de atuação, regime horário, status ativo/férias).
    - `t_familia` e `t_individuo` (número de prontuário, logradouro, geocódigo, vulnerabilidade, histórico de visitas).
    - `t_planejamento_semana` e `t_rota_diaria` (histórico de todas as escalas calculadas, permitindo auditoria longitudinal).

### 4.2. Roteador Viário e Pedestre com Altimetria e Declividade (OSRM / OpenTripPlanner)
- **Problema Atual:** Distância geográfica Haversine com velocidade linear de 5 km/h desconsidera o relevo.
- **Desafio no Território do Partenon:** O Morro da Cruz e a Vila Maria da Conceição possuem ruas com inclinação severa (> 15% de declividade), escadarias, vielas não transitáveis e becos sem saída. Caminhar subindo o morro leva até 3 vezes mais tempo e esforço físico do que descer.
- **Implementação Necessária:**
  - Instalação de uma instância local do **OSRM (Open Source Routing Machine)** ou **GraphHopper** alimentada pela malha viária do OpenStreetMap da Região Metropolitana de Porto Alegre.
  - Perfil de pedestre com incorporação de dados de elevação (SRTM ou dados LiDAR da Prefeitura de Porto Alegre / Procempa).
  - Ajuste na matriz de viagem para calcular tempo de caminhada assimétrico: `tempo(A -> B)` diferente de `tempo(B -> A)` dependendo da subida/descida.

### 4.3. Integração Oficial com o e-SUS APS (Prontuário Eletrônico do Cidadão - PEC)
- **Problema Atual:** Dados de famílias inseridos via CSV e visitas registradas sem comunicação com a base do DATASUS.
- **Implementação Necessária:**
  - Conectar ao **Barramento Thrift do e-SUS APS**:
    - **Importação:** Leitura das fichas de *Cadastro Domiciliar e Territorial (CDS 2)* e *Cadastro Individual (CDS 3)* para extrair automaticamente moradores, estratificação de risco (Coelho-Savassi) e data da última visita realizada.
    - **Exportação:** Geração e transmissão da *Ficha de Visita Domiciliar e Territorial (CDS 4)* diretamente para a fila de transmissão do e-SUS APS PEC, evitando que o ACS tenha que redigitar as visitas no computador da UBS ao retornar de campo.

### 4.4. Aplicativo Móvel Offline-First para Tablets do SUS
- **Problema Atual:** A interface web precisa de conexão ativa com o servidor HTTP local.
- **Realidade Operacional:** Muitas encostas do Morro da Cruz têm áreas de sombra sem cobertura celular (4G/5G).
- **Implementação Necessária:**
  - Transformação da interface em um **Progressive Web App (PWA)** instalável ou aplicativo móvel híbrido (Flutter / React Native).
  - Banco de dados embutido no aparelho (`SQLite` ou `IndexedDB` com WatermelonDB).
  - Fluxo offline:
    1. O ACS conecta o tablet no Wi-Fi da UBS Partenon pela manhã e sincroniza a rota do dia.
    2. Realiza o roteiro em campo sem necessidade de sinal de rede, preenchendo o status e anotações de cada visita.
    3. Ao retornar para a UBS à tarde, o app sincroniza os dados automaticamente com o servidor central.

### 4.5. Segurança, Controle de Acesso e LGPD
- **Implementação Necessária:**
  - Autenticação e autorização RBAC (*Role-Based Access Control*):
    - **Enfermeiro / Coordenador da ESF:** Acesso a todas as microáreas, autoridade para cadastrar agentes, alterar restrições e aprovar o planejamento semanal.
    - **Agente Comunitário de Saúde (ACS):** Acesso restrito exclusivamente aos domicílios de sua própria microárea e às rotas delegadas a ele.
  - Criptografia em repouso e em trânsito (HTTPS/TLS) para cumprimento da Lei Geral de Proteção de Dados (LGPD - Lei nº 13.709/2018), dado o caráter sensível de informações sobre saúde mental, drogadição e doenças crônicas.

### 4.6. Replanejamento Dinâmico em Tempo Real (Contingências de Campo)
- **Implementação Necessária:**
  - Em casos de chuva torrencial (comum em Porto Alegre, afetando o acesso a encostas e córregos do Arroio Dilúvio), o coordenador deve poder acionar um "Plano de Contingência de Mau Tempo", restringindo visitas a áreas pavimentadas.
  - Se um ACS adoecer ou precisar cobrir uma campanha vacinal na unidade, o sistema deve rodar um algoritmo de "replanejamento de emergência", realocando apenas as visitas de prioridade máxima entre os agentes vizinhos.

---

## 5. Como Executar o Protótipo

Para iniciar o protótipo funcional em qualquer momento:

```bash
# Acessar a pasta do projeto
cd /Users/izacandotti/Documents/pci3/mTSP-health-router

# Executar o script de inicialização única
./iniciar_prototipo.sh
```

O script irá:
1. Localizar o ambiente virtual em `./acs_routing/.venv/bin/python`.
2. Iniciar o servidor HTTP na porta 8000 (caso ainda não esteja em execução).
3. Abrir automaticamente o navegador padrão na página inicial do protótipo:
   - **Página Inicial:** `http://localhost:8000/tela_inicial/code.html`
   - **Novo Planejamento (Cálculo na hora):** `http://localhost:8000/tela_forms/code.html`
   - **Plano Atual (Rotas dos Agentes):** `http://localhost:8000/tela_agentes/code.html`
   - **Fechamento do Dia:** `http://localhost:8000/tela_atualização/code.html`
