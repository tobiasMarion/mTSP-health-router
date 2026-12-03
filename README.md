# ACS-ROUTING — Planejamento Semanal de Rotas para ACS

Protótipo web e motor de otimização em Python para o planejamento semanal de visitas domiciliares de **Agentes Comunitários de Saúde (ACS)**, de segunda a sexta-feira. O sistema prioriza famílias considerando a classificação de risco **Coelho-Savassi**, o atraso entre visitas e as prioridades definidas manualmente.

> **Nota:** este é um **protótipo com dados fictícios**, desenvolvido com base no cenário de referência da UBS Partenon, em Porto Alegre/RS.

---

## Como executar o protótipo no navegador

**Requisito:** Python 3.11 ou superior.

### 1. Instalar dependências

**macOS / Linux:**

```bash
cd acs_routing
python3 -m venv .venv
.venv/bin/pip install -e '.[web]'
```

**Windows (PowerShell):**

```powershell
cd acs_routing
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[web]"
```

### 2. Iniciar o servidor

Execute dentro do diretório `acs_routing`:

**macOS / Linux:**

```bash
.venv/bin/python -m acs_routing.web
```

**Windows (PowerShell):**

```powershell
.\.venv\Scripts\python -m acs_routing.web
```

No macOS/Linux, também é possível executar `./iniciar_prototipo.sh` na raiz do repositório para iniciar o servidor e abrir o navegador automaticamente.

### 3. Acessar o protótipo

Acesse [http://127.0.0.1:8000](http://127.0.0.1:8000).

O protótipo possui quatro telas principais:

1. **Início:** atalhos para criar um planejamento semanal, consultar o plano atual e acessar as opções de impressão e exportação.
2. **Novo Planejamento:** cadastro ou importação de famílias, definição de prioridades, seleção dos agentes e geração das rotas.
3. **Plano Atual:** visão geral das rotas por ACS, com mapa, informações das visitas e opções de consulta e exportação.
4. **Atualização e Fechamento do Dia:** registro das visitas realizadas, ausências e recusas ao final do turno.

---

## Como incluir dados

O protótipo disponibiliza uma base inicial com **38 famílias fictícias e 6 agentes**, pronta para testes.

Para utilizar outros dados:

- Acesse **Novo Planejamento** para cadastrar famílias manualmente ou importar uma base em formato **CSV**.
- Caso os dados estejam em uma planilha Excel, exporte-a primeiro para CSV.
- Clique em **Gerar Planejamento Semanal** para recalcular as rotas com os dados informados.
- Utilize **Restaurar Padrão (38)** para recuperar a base inicial.

As alterações realizadas nas quatro telas são armazenadas exclusivamente no `sessionStorage` do navegador. Assim, permanecem disponíveis durante a sessão, inclusive após recarregar a página, mas são descartadas ao encerrar a aba ou a sessão do navegador.

---

## Como gerar dados sintéticos

Para gerar uma base fictícia em CSV, execute o comando a partir da **raiz do repositório**:

```bash
# Gera 100 famílias (substitua 100 pela quantidade desejada)
python3 acs_routing/scripts/generate_synthetic_families.py 100
```

O arquivo será salvo em:

```text
acs_routing/data/families_porto_alegre_synthetic.csv
```

A base gerada pode ser utilizada na aplicação ou nos testes do planejador pela linha de comando.

---

## Como executar o algoritmo pela linha de comando

O planejador também pode ser executado independentemente da interface web, utilizando um arquivo CSV de famílias e um servidor OSRM configurado com perfil de caminhada (`foot`).

É necessário ter um servidor OSRM ativo e acessível. A instalação das dependências Python opcionais pode ser feita com:

```bash
cd acs_routing
.venv/bin/pip install -e ".[osrm]"
```

Em seguida, execute o planejador a partir da **raiz do repositório**:

```bash
acs_routing/.venv/bin/python -m acs_routing.main \
  --families-file acs_routing/data/families_porto_alegre_synthetic.csv \
  --ubs=-30.02267067,-51.06028531 \
  --osrm-url http://localhost:5000 \
  --agents-per-day 5
```

O exemplo utiliza coordenadas de referência dos experimentos com datasets sintéticos mais amplos de Porto Alegre. Elas não correspondem à UBS Partenon utilizada na base territorial do protótipo web.

Para o cenário da UBS Partenon, a coordenada de referência é `-30.0612,-51.1808`.

**Resultados apresentados:**

- sequência de visitas por dia e agente;
- duração total estimada de cada rota;
- recompensa calculada pelo algoritmo;
- quantidade de visitas por dia;
- cobertura por classe de risco (R0–R3);
- visitas realizadas no dia ideal ou em atraso;
- eventuais alertas do planejamento.

Exemplo de saída:

```text
Day 1, Agent 1: [0, 14, 7, 23, 0] (185.4 minutes, reward 642.0)
```

O identificador `0` representa a UBS, utilizada como ponto de partida e retorno da rota.

---

## Exportação e persistência dos dados

No protótipo, quando executado pelo servidor Flask, é possível gerar arquivos PDF com mapas vetoriais das rotas, sequências de visitas e fichas de campo em formato A4.

Se as telas forem abertas diretamente pelo navegador ou sem o backend e suas dependências disponíveis, a exportação utiliza um arquivo HTML autônomo com mapa SVG, que pode ser impresso ou salvo como PDF.

Todas as edições de famílias, prioridades, agentes, planejamentos e fechamentos ficam armazenadas exclusivamente no `sessionStorage` do navegador, sem gravação em banco de dados.

---

## Documentação técnica complementar

- **[Detalhes da Implementação](detalhes_da_implementacao.md)** — arquitetura da aplicação e integração entre interface e backend, classificação de risco Coelho-Savassi, algoritmo GRASP, cálculo de deslocamentos, dados de entrada, funcionalidades implementadas e limitações do protótipo.
- **[Adaptação ao Cenário Real do SUS](adaptacao_cenario_real_sus.md)** — análise do contexto operacional da APS, requisitos de segurança e LGPD e adaptações necessárias para implantação em um cenário real do SUS.