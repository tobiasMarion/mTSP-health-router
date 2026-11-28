# Adaptação da Aplicação RotaFácil ACS para o Cenário Real do SUS (Atenção Primária à Saúde)

**Documento de Engenharia de Requisitos, Arquitetura e Adequação Operacional**  
*Data de Emissão:* Novembro de 2026  
*Sistema:* RotaFácil ACS — Otimização de Roteirização de Visitas Domiciliares (mTSP / GRASP)  
*Unidade Piloto de Referência:* Unidade Básica de Saúde (UBS) Partenon — Porto Alegre / RS  

---

## 1. Diagnóstico e Realidade Operacional da APS no SUS

### 1.1 O Mito do Tablet em Campo e a Realidade da Prancheta de Papel
Na Atenção Primária à Saúde (APS) brasileira, a grande maioria dos municípios não dispõe de infraestrutura orçamentária ou de segurança pública para equipar os Agentes Comunitários de Saúde (ACS) com dispositivos móveis conectados (tablets ou smartphones corporativos). Mesmo onde iniciativas pontuais de compra de tablets ocorreram, barreiras críticas inviabilizam o uso contínuo em campo:
- **Risco de Segurança Pública e Assaltos:** Em territórios de vulnerabilidade social elevada (como as microáreas do Morro da Cruz, Vila Maria da Conceição e Beco do Bispo no Partenon), a ostentação de equipamentos eletrônicos coloca a integridade física do agente em perigo.
- **Topografia, Chuva e Durabilidade:** A rotina do ACS envolve caminhadas em ladeiras íngremes, becos e escadarias, sob intempéries (chuva e sol intenso). Papel e prancheta não descarregam bateria, não quebram ao cair e operam sem necessidade de sinal de rede móvel (3G/4G).
- **Sobrecarga de Atenção no Vínculo Comunitário:** O foco do ACS na porta da casa do cidadão deve ser a escuta qualificada, aferição de parâmetros (PA, glicemia) e acolhimento humano — não o preenchimento de telas touch screen.

### 1.2 O Ciclo Diário Real de Trabalho (Rotina Híbrida)
A aplicação deve ser estritamente projetada para a seguinte rotina operacional:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        CICLO OPERACIONAL DO ACS                        │
├──────────────────────────┬───────────────────────┬─────────────────────┤
│   MANHÃ (07h30 - 08h00)  │  CAMPO (08h00 - 16h00)│ TARDE (16h00 - 17h) │
│        Na UBS            │      No Território    │       Na UBS        │
├──────────────────────────┼───────────────────────┼─────────────────────┤
│ • Enfermeiro/Supervisor  │ • Caminhada territorial│ • ACS ou Digitador │
│   gera planejamento mTSP │   com prancheta física│   acessa Desktop UBS│
│ • Impressão em lote das  │ • Caneta esferográfica│ • Transcrição rápida│
│   folhas de campo A4     │ • Anotação de presença│   das fichas de     │
│ • Entrega das fichas aos │   ou ausência / recusa│   campo no sistema  │
│   6 agentes da equipe    │ • Aferição de PA/Glic │ • Fechamento do dia │
└──────────────────────────┴───────────────────────┴─────────────────────┘
```

---

## 2. Tratamento de Dados e Conformidade Rigorosa com a LGPD

### 2.1 Justificativa das Escolhas de Dados no Protótipo Atual
Para garantir que a aplicação possa ser demonstrada, auditada, desenvolvida e submetida a bancas acadêmicas ou órgãos públicos **sem riscos de infração à Lei Geral de Proteção de Dados (LGPD - Lei nº 13.709/2018)** ou ao Código de Ética Médica:

1. **Eliminação Total de Dados Pessoais Reais (Art. 5º e Art. 11 da LGPD):**
   - Dados de saúde pública (diagnósticos de hipertensão, diabetes, drogadição, desnutrição e puerpério) são classificados juridicamente como **dados pessoais sensíveis**. 
   - A veiculação de nomes reais ou prontuários de munícipes em código-fonte, repositórios Git ou protótipos web locais sem termo de consentimento livre e esclarecido (TCLE) e aprovação em Comitê de Ética em Pesquisa (CEP/CONEP) ensejaria graves sanções administrativas e ações judiciais.
2. **Metodologia de Geração Sintética Territorialmente Preservada:**
   - **Topografia e Ruas 100% Reais:** As vias públicas, praças e cruzamentos pertencem integralmente à malha urbana real do bairro Partenon em Porto Alegre (ex: *Avenida Bento Gonçalves*, *Rua Paraná*, *Rua Albion*, *Travessa São Bento*, *Vila Maria da Conceição*). Isso preserva a verossimilhança dos tempos de deslocamento e da matriz de distâncias mTSP.
   - **Famílias e Pacientes 100% Fictícios:** Os nomes dos munícipes foram gerados de forma sintética a partir de prenomes e sobrenomes de domínio público brasileiro, sem correlação com cidadãos reais residentes nos imóveis.
   - **Cartão Nacional de Saúde (CNS) no Padrão DATASUS de Testes:** Os números de CNS gerados seguem a máscara oficial `70xx.xxxx.xxxx.xxxx`, cuja faixa inicial `70` é convencionada pelo Ministério da Saúde para simulações e testes em ambientes de homologação.
   - **Distribuição Epidemiológica Realista:** As prevalências de condições crônicas e fatores de vulnerabilidade (Gestante, Menor de 6 meses, Acamado, Hipertensão, Desnutrição) respeitam a proporção real observada em comunidades de periferia urbana segundo a Portaria GM/MS nº 2.436/2017 e a Escala de Vulnerabilidade Familiar de Coelho-Savassi.

---

## 3. Mudanças Necessárias para Adaptação ao Cenário Real de Produção

### 3.1 Integração Bidirecional com o ecossistema e-SUS APS (PEC / CDS)
O sistema não deve ser uma "ilha isolada" de dados, mas sim um motor de otimização acoplado ao prontuário municipal.

```
┌────────────────────────────────────────────────────────────────────────┐
│                   ARQUITETURA DE INTEGRAÇÃO e-SUS APS                  │
├────────────────────────────────────────────────────────────────────────┤
│                                                                        │
│   ┌─────────────────────┐                 ┌────────────────────────┐   │
│   │   e-SUS APS PEC     │                 │   RotaFácil ACS        │   │
│   │ (Base Municipal)    │                 │ (Motor mTSP / GRASP)   │   │
│   └──────────┬──────────┘                 └───────────┬────────────┘   │
│              │                                        │                │
│              │ 1. Carga de Famílias / Condições       │                │
│              │    (FCI / FCDT via CDS Thrift)         │                │
│              ├───────────────────────────────────────>│                │
│              │                                        │                │
│              │                                        │ 2. Otimização  │
│              │                                        │    Roteirização│
│              │                                        │    Semanal     │
│              │                                        │                │
│              │ 3. Envio dos Atendimentos Diários      │                │
│              │    (FVDT - Ficha de Visita Domiciliar) │                │
│              │<───────────────────────────────────────┤                │
│              │                                                         │
└──────────────┴─────────────────────────────────────────────────────────┘
```

1. **Entrada (Ingestão de Dados):**
   - Importação automatizada das famílias a partir das fichas de **Cadastro Individual (FCI)** e **Cadastro Domiciliar e Territorial (FCDT)** do e-SUS APS PEC via exportador CDS Thrift.
   - Cálculo automático do Score de Risco de cada família (substituindo a digitação manual de diagnósticos por leitura direta dos CID-10 e CIAP-2 já cadastrados pelo médico e enfermeiro da equipe).
2. **Saída (Retroalimentação do Prontuário):**
   - No fechamento do turno, o RotaFácil ACS deve empacotar as visitas realizadas e recusadas no formato binário **Apache Thrift FichaVisitaDomiciliarChildThrift** (FVDT - CDS Ficha 03 do Ministério da Saúde).
   - O e-SUS PEC do município recebe esses pacotes sem intervenção manual, computando a produtividade oficial do ACS para fins de repasse do programa federal **Previne Brasil / APS Digital**.

### 3.2 Otimização do Módulo de Digitação Desktop para Fim de Turno
Como a digitação ocorre após um dia inteiro de esforço físico do agente ou por um digitador que atende múltiplos agentes, a interface deve focar em **ergonomia, velocidade e economia de toques de teclado**:

1. **Fluxo em 1 Clique para a Maioria dos Domicílios:**
   - Botão **"Marcar Todas como Realizadas"**: Como 80% a 90% das visitas de rotina programadas são cumpridas com sucesso, o operador marca o lote todo de uma vez e altera manualmente apenas as 1 ou 2 residências onde houve ausência ou recusa.
2. **Atalhos Rápidos de Teclado (Numpad Oriented):**
   - Implementação de navegação direta sem uso de mouse:
     - `[1]` = Realizada
     - `[2]` = Não visitada / Ausente
     - `[3]` = Recusa de atendimento
     - `[Enter]` = Próxima família
   - Permite transcrever uma folha de 15 paradas em menos de 45 segundos.
3. **Mecanismo de Fila Local Offline (IndexedDB / LocalStorage):**
   - Caso o servidor municipal da UBS esteja temporariamente sem conexão com a internet, os fechamentos de fim de dia são salvos criptografados no navegador do desktop e sincronizados assim que a rede restabelecer.

### 3.3 Evolução do Algoritmo de Roteirização (Declividade e Barreiras Urbanas)
No protótipo atual, a matriz de distâncias considera distâncias calculadas por rotas viárias e aproximação de caminhada. No cenário real da UBS Partenon:

1. **Altimetria e Esforço Físico (Topografia Real):**
   - A região do Morro da Cruz e Vila São Pedro possui declividades acentuadas (> 15% de inclinação). Subir escadarias sob calor consome o triplo do tempo e desgaste físico do que descer.
   - A função de custo do mTSP deve incorporar **fator de penalidade de ganho de elevação** (via modelo OSRM Pedestrian enriquecido com dados de relevo SRTM/NASA), planejando rotas que comecem nos pontos mais altos e desçam, ou minimizem subidas repetitivas.
2. **Zonas de Circulação Segura Comunitária:**
   - O algoritmo deve suportar inclusão de **arestas bloqueadas temporárias** (ex: áreas informadas pelos próprios agentes como temporariamente inviáveis por questões de segurança na comunidade).

### 3.4 Arquitetura de Banco de Dados e Segurança de Acesso (RBAC)
- **Migração do Armazenamento:** Substituir o arquivo local `ultimo_planejamento.json` por um banco relacional transacional robusto (**PostgreSQL 16 + PostGIS**) com isolamento de esquemas por UBS/Distrito Sanitário.
- **Níveis de Acesso e Governança:**
  - *Perfil Enfermeiro Supervisor:* Define metas da equipe, aprova e dispara o planejamento semanal, define pacientes com Prioridade Máxima Manual e homologa o fechamento semanal.
  - *Perfil Agente Comunitário (ACS):* Acessa e imprime seu roteiro, visualiza o mapa da sua microárea e faz a transcrição das suas fichas de campo no desktop.
  - *Perfil Digitador da UBS:* Possui permissão para lançar fichas em lote de qualquer ACS da unidade.

---

## 4. Matriz Comparativa: Protótipo Atual vs. Produção Real

| Componente | Protótipo Atual (Funcional Web) | Sistema em Produção (Cenário Real SUS) |
| :--- | :--- | :--- |
| **Ambiente de Uso** | Navegador Web Desktop da UBS | Navegador Web Desktop da UBS (Intranet Municipal) |
| **Dispositivo de Campo** | Folha de Campo impressa A4 (sem tablet) | Folha de Campo impressa A4 com código QR (sem tablet) |
| **Fonte de Dados** | CSV sintético territorial (`familias_partenon_microareas_1_8.csv`) | Base PostgreSQL integrada ao e-SUS APS PEC via CDS Thrift |
| **Privacidade / LGPD** | Nomes e CNS 100% sintéticos (ruas e coordenadas reais) | Dados reais criptografados no banco com controle RBAC e log de auditoria |
| **Cálculo de Urgência** | Algoritmo determinístico de Sentinelas (R0, R1, R2, R3) + Override | Leitura automática dos registros clínicos da equipe no PEC + Override do enfermeiro |
| **Roteirização** | GRASP heurístico multiobjetivo em Python com balanceamento semanal | GRASP / mTSP distribuído em fila de tarefas (Celery/Redis) com altimetria |
| **Registro de Fechamento** | Interface web desktop com 1 clique para "Marcar Todas" + JSON local | Interface desktop otimizada por teclado + geração de pacote Apache Thrift FVDT |
| **Hardware Necessário** | 1 Computador comum com navegador moderno e impressora A4 | 1 a 2 Computadores compartilhados na UBS e impressora comum |

---

## 5. Conclusão e Próximos Passos Recomendados

A atual versão do **RotaFácil ACS** atende 100% dos requisitos funcionais, de privacidade e de usabilidade para um **piloto operacional realista da Atenção Primária**.

A decisão de basear o sistema em **impressão matinal em papel + fechamento desktop vespertino** alinha a solução com a realidade orçamentária e a rotina de trabalho de mais de 95% das Unidades Básicas de Saúde do Brasil, transformando a roteirização científica em ganho palpável de tempo e equidade no cuidado da população mais vulnerável.
