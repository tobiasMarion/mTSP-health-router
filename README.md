# ACS-ROUTING

Ferramenta para o **planejamento semanal de visitas domiciliares** de agentes comunitários de saúde (ACS). A CLI monta rotas de segunda a sexta-feira priorizando famílias por **risco (Coelho-Savassi)**, periodicidade, atraso e restrições de dia fixo, usando **tempos reais de deslocamento a pé** obtidos via [OSRM](https://project-osrm.org/). O pacote também inclui uma [interface web](#interface-web) e uma interface gráfica local.

## Sumário

- [Visão geral](#visão-geral)
- [Requisitos](#requisitos)
- [Instalação](#instalação)
- [Interface web](#interface-web)
- [Uso](#uso)
- [Gerar dados sintéticos](#gerar-dados-sintéticos)
- [Interface gráfica local](#interface-gráfica-local)
- [Dados de entrada](#dados-de-entrada)
- [Como o algoritmo funciona](#como-o-algoritmo-funciona)
- [Configuração](#configuração)
- [OSRM](#osrm)
- [Validação](#validação)
- [Organização dos módulos](#organização-dos-módulos)
- [Estado atual e limitações](#estado-atual-e-limitações)

---

## Visão geral

O ACS-ROUTING recebe:

- um CSV de famílias;
- as coordenadas da UBS;
- um servidor OSRM com perfil `foot`;
- opcionalmente, um arquivo de configuração, um arquivo de estado e um CSV de visitas realizadas.

E produz um planejamento semanal de segunda a sexta-feira, com **uma ou mais rotas por dia** (uma por agente disponível), **sem atribuir a mesma família mais de uma vez na semana**. O planejamento considera risco familiar, periodicidade das visitas, atrasos, restrições de dia fixo, tempo de atendimento, deslocamentos e a duração máxima do turno.

A saída traz, para cada dia/agente, a sequência de IDs visitados (`0` = UBS), a duração total e a recompensa da rota, seguidas de um relatório operacional semanal.

## Requisitos

- Python ≥ 3.11
- `numpy` ≥ 1.24 (obrigatório)
- `requests` ≥ 2.31 (extra `osrm`)
- Servidor OSRM com perfil `foot` (veja [OSRM](#osrm))

O pacote está em `acs_routing/` e é distribuído como `acs-routing` versão `0.1.0`.

## Instalação

```powershell
cd acs_routing
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[osrm]"
```

## Interface web

A aplicação web em Flask (`acs_routing.web`) serve por padrão o **protótipo de 4 telas do SUS** (`prototipo/`: Início, Novo Planejamento, Plano Atual com mapa vetorial de rotas e Atualização/Fechamento do Dia), conectado aos endpoints REST e de exportação visual/PDF (`/api/status`, `/api/familias`, `/api/planejar`, `/api/planejamento/atual`, `/api/fechamento`, `/api/pdf/plano`, `/api/exportar/pdf`, `/api/imprimir/ficha`). As alterações feitas pelo usuário no protótipo ficam armazenadas em `sessionStorage` apenas enquanto a aba estiver aberta.

As rotas do painel SSR original da versão web continuam disponíveis integralmente em `/painel-legado`, `/novo`, `/planos`, `/planos/<id>/csv`, `/planos/<id>/mapa` e `/planos/<id>/rotas/<agente>/<dia>.gpx` (ou como página inicial definindo `ACS_WEB_LEGACY_UI=1`).

```bash
cd acs_routing
python3 -m venv .venv
.venv/bin/pip install -e '.[web]'
.venv/bin/python -m acs_routing.web
```

Também é possível iniciar o servidor e abrir o navegador automaticamente a partir da raiz do repositório com `./iniciar_prototipo.sh`.

Abra `http://127.0.0.1:8000`. No Windows, use `python` e `.venv\Scripts\python` em lugar dos comandos Linux. O banco é criado em `acs_routing/instance/acs_web.sqlite3` por padrão; configure `ACS_WEB_DATABASE` para outro caminho persistente. Para servir em outro computador, execute com um servidor WSGI, por exemplo `waitress-serve --listen=127.0.0.1:8080 --call acs_routing.web:create_app`, atrás de um proxy HTTPS. Defina `ACS_WEB_PASSWORD` e uma `ACS_WEB_SECRET_KEY` longa e estável antes de disponibilizar dados reais em rede.

O plano cobre **segunda a sexta** e usa a estimativa local de deslocamento de carro do aplicativo desktop (distância geográfica, 30 km/h). O modo OSRM da CLI continua separado. Nesta primeira versão web, o tempo em campo é igual para todos os agentes; microáreas são exibidas, mas ainda não restringem a atribuição de famílias. Gerar um plano **não** altera a data da última visita: essa data só muda quando a visita é registrada como realizada.

No cadastro, busque o endereço e confira o ponto selecionado no mapa, ou escolha o ponto diretamente. A busca usa o Nominatim público por padrão, para dados sintéticos. Para usar uma instância própria, configure `ACS_GEOCODER_URL` com seu endereço `/search`, acessível pelo navegador e com CORS habilitado. O serviço público Nominatim proíbe o envio de informações pessoais ou confidenciais; use uma instância sob controle da instituição para dados reais. Na tela do plano, o mapa da semana e os mapas por dia consultam a geometria viária do OSRM, cujo endereço pode ser configurado em `ACS_MAP_OSRM_URL`; quando indisponível, exibem linhas retas. A consulta envia as coordenadas ao servidor configurado. Os mapas também são preparados para a impressão em PDF. Os tempos do planejamento continuam sendo estimativas em linha reta; os arquivos GPX contêm os pontos em ordem, sem geometria viária. A origem é o centro geográfico virtual das famílias. Planos criados antes do registro de coordenadas no histórico precisam ser gerados novamente para exibir mapas ou baixar GPX.

## Uso

Exemplo mínimo (um agente por dia):

```powershell
python -m acs_routing.main `
  --families-file families.csv `
  --ubs=-23.55,-46.63 `
  --osrm-url http://localhost:5000
```

Exemplo com persistência de estado, histórico de visitas e múltiplos agentes:

```powershell
python -m acs_routing.main `
  --families-file families.csv `
  --ubs=-23.55,-46.63 `
  --osrm-url http://localhost:5000 `
  --state-file state.json `
  --completed-file completed.csv `
  --agents-per-day 5
```

| Argumento | Obrigatório | Descrição |
|---|---|---|
| `--families-file` | sim | CSV de famílias |
| `--ubs` | sim | Coordenadas da UBS no formato `lat,lon` |
| `--osrm-url` | sim | URL base de um servidor OSRM acessível |
| `--config` | não | Configuração em JSON ou TOML |
| `--state-file` | não | Estado em JSON, lido e atualizado a cada execução |
| `--completed-file` | não | CSV `id,visit_date` com visitas realizadas |
| `--agents-per-day` | não | Número de agentes/rotas por dia (padrão: `1`) |

> **Atenção:** use `--ubs=lat,lon` (com `=`). Como as coordenadas costumam ser negativas, sem o `=` o `argparse` interpreta o valor como se fosse uma opção.

## Gerar dados sintéticos

O script `acs_routing/scripts/generate_synthetic_families.py` cria um CSV de famílias sintéticas de Porto Alegre para testes. Execute o comando a partir da raiz do repositório e informe quantas famílias deseja gerar:

```bash
python3 acs_routing/scripts/generate_synthetic_families.py [PREENCHER]
```

O argumento é opcional; se omitido, o script gera 100 famílias. O arquivo é salvo em `acs_routing/data/families_porto_alegre_synthetic.csv`, independentemente da pasta atual, e uma nova execução substitui esse arquivo.

Cada linha recebe um ID sequencial, coordenadas aleatórias dentro da área configurada para Porto Alegre e valores sintéticos para os indicadores de saúde e condições domiciliares. O tamanho domiciliar é sorteado para definir os campos de pessoas por cômodo; cerca de 14% das famílias recebem restrições de dia e periodicidade. A data da última visita é sorteada para ficar entre 7 e 120 dias antes da execução. Como os dados são aleatórios, novas execuções normalmente produzem conteúdo diferente.

O CSV segue o formato esperado pelo carregador do projeto e pode ser usado, por exemplo, assim:

```bash
python3 -m acs_routing.main \
  --families-file acs_routing/data/families_porto_alegre_synthetic.csv \
  --ubs=-30.02267067,-51.06028531 \
  --osrm-url http://localhost:5000
```

## Dados de entrada

### CSV de famílias (`--families-file`)

| Coluna | Obrigatória | Descrição |
|---|---|---|
| `id` | sim | Identificador único da família |
| `lat`, `lon` | sim | Coordenadas geográficas |
| `bedridden`, `physical_disability`, `mental_disability`, `poor_sanitation`, `severe_malnutrition`, `drug_addiction`, `unemployment`, `illiteracy`, `under_6_months`, `over_70_years`, `hypertension`, `diabetes` | sim | Sentinelas binárias (`0` ou `1`) |
| `people_per_room` **ou** `people_per_room_gt_1` + `people_per_room_eq_1` | sim | Densidade domiciliar (uma das duas formas) |
| `last_visit_date` | não | Data da última visita (`YYYY-MM-DD`). Se ausente, usa `initial_last_visit_date` |
| `manual_priority` | não | Prioridade escolhida: `baixa`, `normal`, `alta` ou `urgente` (padrão: `normal`) |
| `fixed_day` | não | Dia fixo de visita, de 1 a 5 |
| `fixed_period_weeks`, `fixed_phase_weeks` | não* | Periodicidade e fase da visita fixa. *Obrigatórias quando `fixed_day` é informado |

O carregador valida IDs duplicados, coordenadas, sentinelas, datas, classificação de risco e campos de periodicidade.

### Visitas realizadas (`--completed-file`)

```text
id,visit_date
```

As visitas atualizam a data de última visita das famílias. Visitas realizadas **a partir do início da semana planejada** são excluídas do planejamento daquela semana.

### Estado persistido (`--state-file`)

Quando informado, o estado JSON mantém as famílias e suas datas de última visita, e é atualizado a cada execução. O CSV continua sendo validado, mas **o estado salvo passa a ser a fonte dos dados de planejamento**.

## Como o algoritmo funciona

1. **Classificação de risco.** Calcula a pontuação Coelho-Savassi a partir das sentinelas e classifica cada família:

   | Classe | Pontuação |
   |---|---|
   | R0 | < 5 |
   | R1 | 5–6 |
   | R2 | 7–8 |
   | R3 | ≥ 9 |

2. **Recompensa por família e dia.**
   - Famílias com **dia fixo ativo** recebem recompensa alta somente no dia fixado.
   - Famílias **flexíveis** recebem recompensa conforme o peso de risco, o dia ideal, a distância até o dia ideal e o atraso.
   - O atraso gera um bônus por dia, limitado por um teto.
   - Recompensas abaixo de `epsilon_fraction` do máximo são zeradas.

3. **Tempos de deslocamento.** Solicita uma matriz assimétrica de durações ao endpoint `/table` do OSRM (perfil `foot`). A matriz é guardada em estrutura contígua e convertida de segundos para minutos.

4. **Construção GRASP.** Mantém uma rota independente para cada combinação dia/agente e uma máscara global de famílias já usadas. Cada candidato é pontuado por:

   ```text
   recompensa / (deslocamento + tempo de atendimento)
   ```

   O melhor candidato global elegível é inserido na própria rota. Só são aceitas inserções que ainda permitam retornar à UBS dentro do turno.

5. **Busca local.** Refina cada rota com 2-Opt, inserção e substituição. Os movimentos exigem ganho mínimo (`min_gain`) e respeitam o limite do turno. Famílias com dia fixo ativo não são substituídas.

6. **Iterações.** Repete construção e refinamento `n_iter` vezes, com sub-seeds determinísticas derivadas de `seed`, e mantém a semana com a maior recompensa total.

7. **Relatório operacional.** Calcula demanda × capacidade, percentual de visitas no dia ideal, distribuição de atrasos, visitas por dia e alertas de dias fixos inviáveis.

## Configuração

Os valores padrão ficam em `acs_routing/config.py` e podem ser sobrescritos por JSON ou TOML (via `--config`). **Campos desconhecidos geram erro.**

```toml
n_iter = 100
initial_date = "2026-10-12"   # início da semana planejada (padrão: hoje)

[service_time]
R0 = 10
R1 = 15
R2 = 20
R3 = 30
```

| Parâmetro | Padrão | Descrição |
|---|---:|---|
| `shift_minutes` | `360` | Duração máxima do turno (min) |
| `n_iter` | `50` | Iterações do GRASP |
| `alpha` | `0.3` | Mantido por compatibilidade; a construção atual é gulosa |
| `seed` | `42` | Semente determinística |
| `service_time` | R0–R3: `10/15/20/30` | Minutos de atendimento por visita |
| `risk_weight` | R0–R3: `1/2/4/8` | Peso de cada classe de risco |
| `target_interval` | R0–R3: `90/60/30/14` | Dias entre visitas |
| `a_fixed` / `a_flex` | `2500` / `100` | Escala das recompensas fixa / flexível |
| `delay_bonus_per_day` / `delay_bonus_cap` | `0.02` / `1.25` | Bônus por dia de atraso e teto |
| `sigma` | `1.0` | Largura da gaussiana do dia ideal |
| `epsilon_fraction` | `0.01` | Corte de recompensas desprezíveis |
| `use_neighbor_prefilter` / `neighbor_count` | `False` / `50` | Pré-filtro geográfico opcional |
| `k` | `14` | Estimativa de visitas/dia, usada apenas no relatório |
| `osrm_profile` | `foot` | Perfil de roteamento do OSRM |
| `initial_date` | hoje | Início da semana planejada |
| `initial_last_visit_date` | `2026-01-01` | Data assumida quando não há última visita |

> **Importante:** tempos de atendimento, pesos de risco e intervalos-alvo são **premissas configuráveis** e devem ser validados com a unidade de saúde antes de qualquer uso operacional.

## OSRM

O fluxo operacional usa uma instância OSRM com perfil de caminhada:

```powershell
osrm-extract -p /opt/foot.lua region.osm.pbf
osrm-partition region.osrm
osrm-customize region.osrm
osrm-routed --algorithm mld --max-table-size 1000 region.osrm
```

Para validar o servidor, a partir de `acs_routing/`:

```powershell
python -m scripts.validate_osrm `
  --osrm-url http://localhost:5000 `
  --coords-file coordinates.csv
```

O CSV de coordenadas do validador deve conter as colunas `lat,lon`, com a **UBS na primeira linha**. O validador verifica o formato da matriz, a diagonal zero, a assimetria e a consistência com chamadas `/route`.

## Validação

Depois de salvar um plano, é possível verificá-lo de forma independente:

```powershell
python -m acs_routing.main `
  --config config.toml `
  --families-file families.csv `
  --ubs=-23.55,-46.63 `
  --osrm-url http://localhost:5000 `
  --state-file plan.json

python -m scripts.validate_plan `
  --plan-file plan.json `
  --config config.toml `
  --ubs=-23.55,-46.63 `
  --osrm-url http://localhost:5000
```

O validador verifica restrições rígidas, totais persistidos e o limite de optimalidade da recompensa primária. A optimalidade global só é certificada quando o plano atinge a soma da maior recompensa possível de cada família elegível. Tempo de deslocamento e equilíbrio de carga são reportados separadamente, pois **não** são o objetivo de seleção atual do GRASP.

## Organização dos módulos

| Módulo | Função |
|---|---|
| `config.py` | Configurações imutáveis e carga JSON/TOML |
| `models.py` | `Family`, `Route`, `WeekState` e mapeamento de IDs para nós da matriz |
| `families_loader.py` | Leitura e validação do CSV de famílias |
| `risk.py` | Pontuação e classificação Coelho-Savassi |
| `reward.py` | Recompensas fixas/flexíveis, periodicidade, dia ideal e atraso |
| `travel_matrix.py` | Matriz assimétrica e cliente OSRM `/table` |
| `construction.py` | Construção simultânea de rotas por dia/agente |
| `local_search.py` | 2-Opt, inserção e substituição |
| `grasp.py` | Iterações e seleção da melhor semana |
| `route_utils.py` | Cálculo de duração e deltas de movimentos |
| `weekly_planner.py` | Orquestração semanal e exclusão de visitas concluídas |
| `state.py` | Persistência JSON e atualização de visitas |
| `reports.py` | Relatórios operacionais |
| `validation.py` | Verificações independentes de rota, atribuição, tempo, recompensa e objetivo principal |
| `main.py` | Ponto de entrada da CLI |
| `web.py` | Aplicação Flask principal (`create_app`), SQLite, autenticação, rotas SSR e registro de Blueprints |
| `prototype_api.py` | Blueprint Flask para o protótipo de 4 telas (`prototipo/`) e endpoints JSON/PDF/HTML (`/api/*`) |
| `route_planner_service.py` | Serviço de domínio que adapta dados territoriais (UBS Partenon) ao solver GRASP semanal |
| `route_export.py` | Renderização vetorial de mapas de rota (SVG), fichas A4 imprimíveis e PDFs (ReportLab) |
| `scripts/validate_osrm.py` | Validação de um servidor OSRM em execução |
| `scripts/validate_plan.py` | Validação de um plano salvo |
| `scripts/experimentos_ciclo3.py` | Execução de experimentos computacionais do Ciclo 3 |

## Estado atual e limitações

### Implementado

- Planejamento semanal multiagente (`--agents-per-day`), sem repetição de famílias na semana.
- Classificação de risco, recompensas com dia fixo/flexível e bônus de atraso.
- Construção GRASP e busca local (2-Opt, inserção, substituição) respeitando o turno de cada rota.
- Persistência de estado em arquivo JSON e incorporação de visitas realizadas via CSV.
- Relatório operacional semanal e validadores independentes (`validate_osrm`, `validate_plan`).
- Testes de regressão para alocação multiagente, unicidade de famílias, limites individuais de turno, relatórios e comportamento padrão de um agente.

### Trabalho futuro (não implementado)

- Busca local **entre dias**.
- Substituição da persistência em arquivos JSON/CSV por uma **camada de banco de dados**.
- Execução da validação OSRM ao vivo como etapa de verificação.
