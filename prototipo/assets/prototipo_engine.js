/**
 * Motor Compartilhado do Protótipo RotaFácil ACS - UBS Partenon (Porto Alegre / RS)
 *
 * Responsabilidades:
 * 1. Persistência temporária em sessionStorage (apenas enquanto a aba/janela estiver aberta).
 * 2. Estratificação de risco Coelho-Savassi e cálculo de rotas mTSP (Haversine 5 km/h + clusterização + 2-Opt).
 * 3. Geração de visualização cartográfica vetorial (SVG) e fluxo passo a passo das rotas de cada agente.
 * 4. Modal nativo <dialog> para visualização, impressão A4 e download das rotas/fichas.
 */
(function (global) {
  "use strict";

  const SESSION_KEY = "mtsp_prototipo_session_v1";
  const UBS_PARTENON = {
    nome: "UBS Partenon (Sede)",
    endereco: "Av. Bento Gonçalves, 3722 - Partenon",
    lat: -30.0612,
    lon: -51.1808,
  };

  const DIAS_SEMANA_NOMES = {
    1: "Segunda-feira",
    2: "Terça-feira",
    3: "Quarta-feira",
    4: "Quinta-feira",
    5: "Sexta-feira",
    6: "Sábado",
  };

  const DIA_CORES = {
    1: "#2563eb", // Segunda - Azul
    2: "#16a34a", // Terça - Verde
    3: "#9333ea", // Quarta - Roxo
    4: "#ea580c", // Quinta - Laranja
    5: "#dc2626", // Sexta - Vermelho
    6: "#0d9488", // Sábado - Teal
  };

  const AGENTE_CORES = [
    "#005bab",
    "#00873f",
    "#9333ea",
    "#ea580c",
    "#dc2626",
    "#0d9488",
    "#b45309",
    "#4f46e5",
  ];

  const SENTINEL_POINTS = {
    bedridden: 3,
    physical_disability: 3,
    mental_disability: 3,
    poor_sanitation: 3,
    severe_malnutrition: 3,
    drug_addiction: 2,
    unemployment: 2,
    illiteracy: 1,
    under_6_months: 1,
    over_70_years: 1,
    hypertension: 1,
    diabetes: 1,
    people_per_room_gt_1: 3,
    people_per_room_eq_1: 2,
  };

  const CONDICAO_PARA_SENTINELA = {
    "Acamado": "bedridden",
    "Deficiência física": "physical_disability",
    "Deficiência mental": "mental_disability",
    "Saneamento precário": "poor_sanitation",
    "Desnutrição grave": "severe_malnutrition",
    "Drogadição": "drug_addiction",
    "Desemprego": "unemployment",
    "Analfabetismo": "illiteracy",
    "Menor de 6 meses": "under_6_months",
    "Maior de 70 anos": "over_70_years",
    "Hipertensão Arterial Sistêmica": "hypertension",
    "Diabetes Mellitus": "diabetes",
  };

  const RISK_WEIGHT = { R0: 1, R1: 2, R2: 4, R3: 8 };
  const SERVICE_TIME = { R0: 15, R1: 20, R2: 25, R3: 30 };

  const MICROAREA_CENTERS = {
    "MA-01": { lat: -30.0565, lon: -51.1830, label: "MA-01 • Morro da Cruz / Encosta" },
    "MA-02": { lat: -30.0616, lon: -51.1820, label: "MA-02 • Partenon Central / Beco dos Trilhos" },
    "MA-03": { lat: -30.0575, lon: -51.1770, label: "MA-03 • Vila João Pessoa / Maria da Conceição" },
    "MA-04": { lat: -30.0645, lon: -51.1835, label: "MA-04 • Campo da Tuca" },
    "MA-05": { lat: -30.0660, lon: -51.1790, label: "MA-05 • Av. Bento Gonçalves" },
    "MA-06": { lat: -30.0620, lon: -51.1785, label: "MA-06 • Santo Antônio / Caladão" },
    "MA-07": { lat: -30.0555, lon: -51.1820, label: "MA-07 • Vila São José" },
    "MA-08": { lat: -30.0575, lon: -51.1772, label: "MA-08 • Jardim Botânico / Faixa Leste" },
  };

  const DEFAULT_AGENTES = [
    {
      id: 1,
      nome: "Juliana Ribeiro Ferreira",
      matricula: "4821-UBS",
      microarea: "MA-03 - Vila João Pessoa",
      microarea_code: "MA-03",
      horas_dia: 6,
      dias_ativos: [1, 2, 3, 4, 5],
      dias_label: "Segunda a Sexta (5 dias)",
      ativo: true,
    },
    {
      id: 2,
      nome: "Carlos Eduardo Santos",
      matricula: "4809-UBS",
      microarea: "MA-01 - Morro da Cruz Encosta",
      microarea_code: "MA-01",
      horas_dia: 6,
      dias_ativos: [1, 2, 3, 4, 5],
      dias_label: "Segunda a Sexta (5 dias)",
      ativo: true,
    },
    {
      id: 3,
      nome: "Maria Conceição Silva",
      matricula: "4792-UBS",
      microarea: "MA-02 - Partenon Central",
      microarea_code: "MA-02",
      horas_dia: 6,
      dias_ativos: [1, 2, 3, 4, 5],
      dias_label: "Segunda a Sexta (5 dias)",
      ativo: true,
    },
    {
      id: 4,
      nome: "Roberto Albuquerque Lima",
      matricula: "4833-UBS",
      microarea: "MA-04 - Campo da Tuca",
      microarea_code: "MA-04",
      horas_dia: 6,
      dias_ativos: [1, 2, 3, 4, 5],
      dias_label: "Segunda a Sexta (5 dias)",
      ativo: true,
    },
    {
      id: 5,
      nome: "Patrícia Soares Mendes",
      matricula: "4850-UBS",
      microarea: "MA-05 - Av. Bento Gonçalves",
      microarea_code: "MA-05",
      horas_dia: 6,
      dias_ativos: [1, 2, 3, 4, 5],
      dias_label: "Segunda a Sexta (5 dias)",
      ativo: true,
    },
    {
      id: 6,
      nome: "Marcos Vinícius Rocha",
      matricula: "4867-UBS",
      microarea: "MA-06 - Santo Antônio / Caladão",
      microarea_code: "MA-06",
      horas_dia: 6,
      dias_ativos: [1, 2, 3, 4, 5],
      dias_label: "Segunda a Sexta (5 dias)",
      ativo: true,
    },
  ];

  // Conjunto inicial das 38 famílias fictícias georreferenciadas (UBS Partenon)
  const RAW_DEFAULT_FAMILIAS = [
    [1, "Clarice Fontoura Ramos", "7091.2824.1409.5506", "Rua Frei Germano, 38", "MA-01", -30.066623, -51.192014, { hypertension: true, people_per_room_eq_1: true }, "2026-09-13"],
    [2, "Darcy Manoel de Oliveira", "7096.9935.2424.7912", "Beco dos Trilhos, 56", "MA-02", -30.071737, -51.193389, { bedridden: true, over_70_years: true }, "2026-09-17"],
    [3, "Daiane Silveira da Rocha", "7074.1434.4257.9928", "Vila Maria da Conceição, Travessa 4, 74", "MA-03", -30.062432, -51.182724, { poor_sanitation: true, severe_malnutrition: true, unemployment: true, under_6_months: true, people_per_room_gt_1: true }, "2026-09-18"],
    [4, "Walmor Antunes Ferreira", "7010.3615.7924.6574", "Rua Albion, 92", "MA-05", -30.065831, -51.189741, { physical_disability: true, hypertension: true, diabetes: true }, "2026-09-20"],
    [5, "Paulo Roberto Soares", "7023.2519.7224.2584", "Rua Juarez Távora, 110", "MA-04", -30.063884, -51.185881, { illiteracy: true, people_per_room_eq_1: true }, "2026-09-18"],
    [6, "Iolanda Castro Silva", "7015.8527.9785.3045", "Rua Dona Firmina, 128", "MA-01", -30.049145, -51.184844, { drug_addiction: true }, "2026-09-27"],
    [7, "Severino Bento dos Santos", "7047.6925.4150.2139", "Rua Paulino Azurenha, 146", "MA-02", -30.0714, -51.189363, { bedridden: true }, "2026-09-19"],
    [8, "Neusa Maria Guimarães", "7020.4814.2654.7227", "Beco do Bispo, 164", "MA-03", -30.065829, -51.177129, { mental_disability: true, people_per_room_eq_1: true }, "2026-09-21"],
    [9, "Antônio Carlos Silveira", "7030.7065.6820.4432", "Rua Saldanha da Gama, 182", "MA-04", -30.056416, -51.175145, { unemployment: true, diabetes: true }, "2026-09-12"],
    [10, "Teresa Fagundes Nunes", "7087.3803.9751.5010", "Avenida Bento Gonçalves, 200", "MA-05", -30.068578, -51.184816, { over_70_years: true, hypertension: true }, "2026-09-27"],
    [11, "Jorge Luís Peixoto", "7038.6313.1916.4752", "Rua Coronel Aparício Borges, 218", "MA-06", -30.052777, -51.172049, { poor_sanitation: true, people_per_room_gt_1: true }, "2026-09-22"],
    [12, "Luciana Borges Vieira", "7044.2084.4456.6155", "Rua Pedro Boticário, 236", "MA-06", -30.067397, -51.181223, { physical_disability: true, people_per_room_eq_1: true }, "2026-09-24"],
    [13, "Edson Medeiros Lima", "7028.5339.3287.5040", "Travessa São Luís, 254", "MA-07", -30.05462, -51.180031, { illiteracy: true }, "2026-09-28"],
    [14, "Carmem Lúcia Freitas", "7064.7543.6930.4593", "Rua Tenente Ary Tarragô, 272", "MA-07", -30.048564, -51.19205, { unemployment: true, hypertension: true, diabetes: true }, "2026-09-25"],
    [15, "Valter Ribeiro Costa", "7021.1771.2796.3504", "Beco da Esperança, 290", "MA-08", -30.057441, -51.172438, { severe_malnutrition: true }, "2026-09-23"],
    [16, "Marlene Dorneles Pinto", "7086.2040.7304.7252", "Rua Barão do Amazonas, 308", "MA-08", -30.058199, -51.182159, { under_6_months: true }, "2026-09-18"],
    [17, "Sebastião Alves Moreira", "7080.1188.2876.9797", "Rua Frei Germano, 326", "MA-01", -30.054479, -51.173142, { drug_addiction: true }, "2026-09-20"],
    [18, "Rosana Beatriz Duarte", "7024.5808.8123.3591", "Beco dos Trilhos, 344", "MA-02", -30.061611, -51.167586, { bedridden: true }, "2026-09-18"],
    [19, "Cláudio Roberto Machado", "7074.3927.9317.2743", "Vila Maria da Conceição, Travessa 4, 362", "MA-03", -30.051608, -51.187247, { mental_disability: true }, "2026-09-26"],
    [20, "Vera Regina Fagundes", "7087.4258.3504.7126", "Rua Albion, 380", "MA-05", -30.0542, -51.180019, { over_70_years: true }, "2026-09-26"],
    [21, "Geraldo Magela Pires", "7010.6310.9005.1319", "Rua Juarez Távora, 398", "MA-04", -30.069815, -51.185311, { hypertension: true, diabetes: true }, "2026-09-19"],
    [22, "Elza Nogueira Martins", "7040.1949.4946.2290", "Rua Dona Firmina, 416", "MA-01", -30.070444, -51.18162, { physical_disability: true, people_per_room_eq_1: true }, "2026-09-12"],
    [23, "Gilberto Gilmar Souza", "7078.3060.3103.8787", "Rua Paulino Azurenha, 434", "MA-02", -30.049776, -51.191246, { unemployment: true }, "2026-09-26"],
    [24, "Sônia Maria Azevedo", "7087.7932.4470.9835", "Beco do Bispo, 452", "MA-03", -30.054374, -51.175504, { hypertension: true }, "2026-09-19"],
    [25, "Arnaldo Batista Filho", "7061.7118.8177.9479", "Rua Saldanha da Gama, 470", "MA-04", -30.061664, -51.188763, { poor_sanitation: true, people_per_room_gt_1: true }, "2026-09-12"],
    [26, "Aparecida de Fátima Silva", "7053.1344.4770.4608", "Avenida Bento Gonçalves, 488", "MA-05", -30.072327, -51.174965, { illiteracy: true }, "2026-09-11"],
    [27, "Nilton César Ramos", "7039.2104.1514.6413", "Rua Coronel Aparício Borges, 506", "MA-06", -30.070799, -51.18906, { severe_malnutrition: true }, "2026-09-25"],
    [28, "Zulmira Prado Silveira", "7037.9834.3167.8744", "Rua Pedro Boticário, 524", "MA-06", -30.066668, -51.182011, { under_6_months: true }, "2026-09-23"],
    [29, "Osmarina Pereira Lima", "7034.2545.2588.8062", "Travessa São Luís, 542", "MA-07", -30.063997, -51.183867, { bedridden: true }, "2026-09-11"],
    [30, "Heitor Conrado Schmitt", "7096.2612.1993.7596", "Rua Tenente Ary Tarragô, 560", "MA-07", -30.055023, -51.172182, { over_70_years: true }, "2026-09-13"],
    [31, "Noemi Castilhos Rocha", "7041.4139.4116.9786", "Beco da Esperança, 578", "MA-08", -30.061733, -51.183544, { mental_disability: true, people_per_room_eq_1: true }, "2026-09-18"],
    [32, "Moacir Sampaio Dias", "7069.5092.2235.8260", "Rua Barão do Amazonas, 596", "MA-08", -30.053107, -51.170521, { hypertension: true }, "2026-09-13"],
    [33, "Ivone Camargo Flores", "7016.9856.1241.2528", "Rua Frei Germano, 614", "MA-01", -30.050267, -51.170739, { poor_sanitation: true }, "2026-09-15"],
    [34, "Leonel Vargas Dorneles", "7062.8956.8886.4502", "Beco dos Trilhos, 632", "MA-02", -30.051748, -51.169127, { drug_addiction: true }, "2026-09-15"],
    [35, "Jussara Terezinha Gomes", "7058.1035.7396.5345", "Vila Maria da Conceição, Travessa 4, 650", "MA-03", -30.050264, -51.172646, { unemployment: true }, "2026-09-19"],
    [36, "Milton Silva Ferreira", "7064.8973.3536.4111", "Rua Albion, 668", "MA-05", -30.065379, -51.167139, { diabetes: true }, "2026-09-28"],
    [37, "Marilena Santos Souza", "7079.1998.6138.1936", "Rua Juarez Távora, 686", "MA-04", -30.071297, -51.181896, { over_70_years: true }, "2026-09-26"],
    [38, "Rubens Prado Silveira", "7030.1931.9320.2312", "Rua Dona Firmina, 704", "MA-01", -30.052068, -51.194144, { hypertension: true }, "2026-09-12"],
  ];

  // ---------------------------------------------------------------------------
  // Utilitários básicos
  // ---------------------------------------------------------------------------
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function normalizarMicroareaCode(maStr) {
    const m = String(maStr || "").match(/MA[-\s]?0?(\d)/i) || String(maStr || "").match(/(\d)/);
    if (!m) return "MA-01";
    const n = Math.max(1, Math.min(8, parseInt(m[1], 10)));
    return "MA-0" + n;
  }

  function formatDateBR(d) {
    const dt = d instanceof Date ? d : new Date();
    const dd = String(dt.getDate()).padStart(2, "0");
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const yyyy = dt.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  function formatHHMM(minutesFromMidnight) {
    const total = Math.round(minutesFromMidnight);
    const hh = String(Math.floor(total / 60) % 24).padStart(2, "0");
    const mm = String(total % 60).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  function hashString(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function gerarCoordenadaNaMicroarea(microarea, seedText) {
    const code = normalizarMicroareaCode(microarea);
    const center = MICROAREA_CENTERS[code] || MICROAREA_CENTERS["MA-01"];
    const h = hashString(seedText || code);
    const angle = ((h % 360) * Math.PI) / 180;
    const radiusLat = 0.0022 + ((h >>> 8) % 100) * 0.000035;
    const radiusLon = 0.0028 + ((h >>> 16) % 100) * 0.000045;
    return {
      lat: Number((center.lat + Math.sin(angle) * radiusLat).toFixed(6)),
      lon: Number((center.lon + Math.cos(angle) * radiusLon).toFixed(6)),
    };
  }

  // ---------------------------------------------------------------------------
  // Estratificação Coelho-Savassi
  // ---------------------------------------------------------------------------
  function construirSentinelas(condicoes, sentinelasExistentes) {
    const base = {
      bedridden: false,
      physical_disability: false,
      mental_disability: false,
      poor_sanitation: false,
      severe_malnutrition: false,
      drug_addiction: false,
      unemployment: false,
      illiteracy: false,
      under_6_months: false,
      over_70_years: false,
      hypertension: false,
      diabetes: false,
      people_per_room_gt_1: false,
      people_per_room_eq_1: false,
    };
    if (sentinelasExistentes && typeof sentinelasExistentes === "object") {
      Object.keys(base).forEach((k) => {
        base[k] = Boolean(sentinelasExistentes[k]);
      });
    }
    if (Array.isArray(condicoes)) {
      condicoes.forEach((c) => {
        const key = CONDICAO_PARA_SENTINELA[c];
        if (key) base[key] = true;
      });
    }
    return base;
  }

  function extrairCondicoesDeSentinelas(sent) {
    const lista = [];
    if (sent.bedridden) lista.push("Acamado");
    if (sent.physical_disability) lista.push("Deficiência física");
    if (sent.mental_disability) lista.push("Deficiência mental");
    if (sent.severe_malnutrition) lista.push("Desnutrição grave");
    if (sent.drug_addiction) lista.push("Drogadição");
    if (sent.under_6_months) lista.push("Menor de 6 meses");
    if (sent.over_70_years) lista.push("Maior de 70 anos");
    if (sent.hypertension) lista.push("Hipertensão Arterial Sistêmica");
    if (sent.diabetes) lista.push("Diabetes Mellitus");
    if (sent.poor_sanitation) lista.push("Saneamento precário");
    if (sent.unemployment) lista.push("Desemprego");
    if (sent.illiteracy) lista.push("Analfabetismo");
    if (lista.length === 0) lista.push("Acompanhamento de rotina (baixa urgência)");
    return lista;
  }

  function calcularScore(sent) {
    return Object.keys(SENTINEL_POINTS).reduce((acc, key) => {
      return acc + (sent && sent[key] ? SENTINEL_POINTS[key] : 0);
    }, 0);
  }

  function classificarRisco(score) {
    if (score < 5) return "R0";
    if (score <= 6) return "R1";
    if (score <= 8) return "R2";
    return "R3";
  }

  function duracaoVisitaMin(riskClass, prioridadeMaxima) {
    const base = SERVICE_TIME[riskClass] || 15;
    return prioridadeMaxima ? Math.max(30, base) : base;
  }

  function buildDefaultFamilias() {
    return RAW_DEFAULT_FAMILIAS.map((row) => {
      const [id, nome, cns, endereco, microarea, lat, lon, partialSent, lastVisit] = row;
      const sentinelas = construirSentinelas([], partialSent);
      const score = calcularScore(sentinelas);
      const riskClass = classificarRisco(score);
      const condicoes = extrairCondicoesDeSentinelas(sentinelas);
      return {
        id,
        nome,
        cns,
        endereco,
        microarea,
        lat,
        lon,
        sentinelas,
        score,
        risk_class: riskClass,
        condicoes,
        prioridade_maxima: false,
        motivo: "",
        last_visit_date: lastVisit,
        is_custom: false,
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Persistência em sessionStorage (perde ao fechar aba/navegador)
  // ---------------------------------------------------------------------------
  let memoryFallbackSession = null;

  function criarSessaoInicial() {
    return {
      version: 1,
      created_at: new Date().toISOString(),
      familias: buildDefaultFamilias(),
      agentes: clone(DEFAULT_AGENTES),
      plano: null,
      fechamentos: {},
      fonte_dados: "familias_partenon_microareas_1_8.csv (Lote Padrão)",
    };
  }

  function loadSession() {
    // Limpa eventuais restos antigos de localStorage para garantir comportamento estrito de sessão
    try {
      if (global.localStorage && global.localStorage.getItem("ultimo_planejamento")) {
        global.localStorage.removeItem("ultimo_planejamento");
      }
    } catch (_) {}

    try {
      const raw = global.sessionStorage.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.familias) && Array.isArray(parsed.agentes)) {
          memoryFallbackSession = parsed;
          return parsed;
        }
      }
    } catch (_) {
      if (memoryFallbackSession) return memoryFallbackSession;
    }

    const fresh = criarSessaoInicial();
    saveSession(fresh);
    return fresh;
  }

  function saveSession(sessionObj) {
    memoryFallbackSession = sessionObj;
    try {
      global.sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionObj));
    } catch (err) {
      console.warn("[RotaFácil] sessionStorage indisponível, mantendo em memória da aba:", err);
    }
    return sessionObj;
  }

  function resetSession() {
    const fresh = criarSessaoInicial();
    saveSession(fresh);
    calcularRotasSemana();
    return loadSession();
  }

  // ---------------------------------------------------------------------------
  // Geometria Haversine (5.0 km/h a pé) e Otimização mTSP + 2-Opt
  // ---------------------------------------------------------------------------
  function haversineMeters(a, b) {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const sin1 = Math.sin(dLat / 2);
    const sin2 = Math.sin(dLon / 2);
    const h = sin1 * sin1 + Math.cos(lat1) * Math.cos(lat2) * sin2 * sin2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function travelMinutes(meters, speedKmh = 5.0) {
    const metersPerMin = (speedKmh * 1000) / 60;
    return meters / metersPerMin;
  }

  function tourDistanceMeters(order, ubs) {
    if (!order || order.length === 0) return 0;
    let total = haversineMeters(ubs, order[0]);
    for (let i = 0; i < order.length - 1; i++) {
      total += haversineMeters(order[i], order[i + 1]);
    }
    total += haversineMeters(order[order.length - 1], ubs);
    return total;
  }

  function optimizeDaySequence(visits, ubs) {
    if (!visits || visits.length <= 1) return visits ? visits.slice() : [];

    // 1. Construção por vizinho mais próximo a partir da UBS (com leve preferência inicial por urgência)
    const remaining = visits.slice();
    const order = [];
    let current = ubs;

    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestCost = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const cand = remaining[i];
        const dist = haversineMeters(current, cand);
        // No primeiro trecho saindo da UBS, prioriza levemente urgências
        const urgencyFactor = order.length === 0 && (cand.prioridade_maxima || cand.risk_class === "R3") ? 0.75 : 1.0;
        const cost = dist * urgencyFactor;
        if (cost < bestCost) {
          bestCost = cost;
          bestIdx = i;
        }
      }
      const chosen = remaining.splice(bestIdx, 1)[0];
      order.push(chosen);
      current = chosen;
    }

    // 2. Busca local 2-Opt para eliminar cruzamentos na rota fechada (UBS -> order -> UBS)
    if (order.length >= 3) {
      let improved = true;
      let passes = 0;
      while (improved && passes < 50) {
        improved = false;
        passes++;
        for (let i = 0; i < order.length - 1; i++) {
          for (let j = i + 1; j < order.length; j++) {
            const prevNode = i === 0 ? ubs : order[i - 1];
            const nextNode = j === order.length - 1 ? ubs : order[j + 1];
            const currentEdges =
              haversineMeters(prevNode, order[i]) + haversineMeters(order[j], nextNode);
            const swappedEdges =
              haversineMeters(prevNode, order[j]) + haversineMeters(order[i], nextNode);
            if (swappedEdges + 0.5 < currentEdges) {
              // Reverte segmento [i..j]
              let l = i;
              let r = j;
              while (l < r) {
                const tmp = order[l];
                order[l] = order[r];
                order[r] = tmp;
                l++;
                r--;
              }
              improved = true;
            }
          }
        }
      }
    }

    // 3. Orientação: se houver visita de prioridade máxima / R3, escolhe o sentido do ciclo em que aparece primeiro
    if (order.length >= 2) {
      const firstUrgentFwd = order.findIndex((f) => f.prioridade_maxima || f.risk_class === "R3");
      if (firstUrgentFwd > Math.floor(order.length / 2)) {
        order.reverse();
      }
    }

    return order;
  }

  function calcularTempoDiaMinutos(order, ubs) {
    if (!order || order.length === 0) return { totalMin: 0, walkMin: 0, serviceMin: 0, totalMeters: 0 };
    const distMeters = tourDistanceMeters(order, ubs);
    const walkMin = travelMinutes(distMeters, 5.0);
    const serviceMin = order.reduce(
      (acc, f) => acc + duracaoVisitaMin(f.risk_class, f.prioridade_maxima),
      0
    );
    return {
      totalMin: walkMin + serviceMin,
      walkMin,
      serviceMin,
      totalMeters: distMeters,
    };
  }

  function calcularRotasSemana(opcoes) {
    const t0 = performance.now ? performance.now() : Date.now();
    const session = loadSession();

    const familiasInput = (opcoes && opcoes.familias) || session.familias || [];
    const agentesConfig = (opcoes && opcoes.agentes) || session.agentes || DEFAULT_AGENTES;

    // Normaliza famílias e garante coordenadas e risco Coelho-Savassi atualizados
    const familias = familiasInput.map((raw) => {
      const conds = Array.isArray(raw.condicoes) && raw.condicoes.length > 0
        ? raw.condicoes.slice()
        : extrairCondicoesDeSentinelas(raw.sentinelas || {});
      const sentinelas = construirSentinelas(conds, raw.sentinelas);
      const score = calcularScore(sentinelas);
      const risk_class = classificarRisco(score);
      const maCode = normalizarMicroareaCode(raw.microarea);
      const hasCoords = Number.isFinite(Number(raw.lat)) && Number.isFinite(Number(raw.lon));
      const coords = hasCoords
        ? { lat: Number(raw.lat), lon: Number(raw.lon) }
        : gerarCoordenadaNaMicroarea(maCode, `${raw.id}-${raw.nome}-${raw.endereco}`);

      return {
        ...raw,
        microarea: maCode,
        lat: coords.lat,
        lon: coords.lon,
        sentinelas,
        score,
        risk_class,
        condicoes: conds,
        prioridade_maxima: Boolean(raw.prioridade_maxima),
        motivo: String(raw.motivo || ""),
      };
    });

    session.familias = familias;

    let agentesAtivos = agentesConfig.filter((a) => a.ativo !== false);
    if (agentesAtivos.length === 0) {
      agentesAtivos = [clone(agentesConfig[0] || DEFAULT_AGENTES[0])];
      agentesAtivos[0].ativo = true;
    }

    // Mapeia capacidade e buckets por agente
    const buckets = new Map();
    agentesAtivos.forEach((ag) => {
      const diasAtivos =
        Array.isArray(ag.dias_ativos) && ag.dias_ativos.length > 0
          ? ag.dias_ativos.slice().sort((a, b) => a - b)
          : [1, 2, 3, 4, 5];
      const horasDia = Math.max(1, Math.min(12, Number(ag.horas_dia) || 6));
      const maCode = normalizarMicroareaCode(ag.microarea_code || ag.microarea);
      const maCenter = MICROAREA_CENTERS[maCode] || UBS_PARTENON;

      buckets.set(ag.id, {
        agente: {
          ...ag,
          microarea_code: maCode,
          horas_dia: horasDia,
          dias_ativos: diasAtivos,
        },
        center: maCenter,
        maxDayMinutes: horasDia * 60,
        maxWeekMinutes: horasDia * 60 * diasAtivos.length,
        familias: [],
        estServiceMin: 0,
      });
    });

    // Ordena famílias por prioridade para alocação (Urgente > R3 > R2 > R1 > R0 > última visita mais antiga)
    const familiasOrdenadas = familias.slice().sort((a, b) => {
      if (a.prioridade_maxima !== b.prioridade_maxima) return a.prioridade_maxima ? -1 : 1;
      const rw = (RISK_WEIGHT[b.risk_class] || 1) - (RISK_WEIGHT[a.risk_class] || 1);
      if (rw !== 0) return rw;
      if (b.score !== a.score) return b.score - a.score;
      return String(a.last_visit_date || "").localeCompare(String(b.last_visit_date || ""));
    });

    // Atribui cada família ao agente responsável pela microárea ou ao mais próximo com capacidade
    familiasOrdenadas.forEach((fam) => {
      const matching = Array.from(buckets.values()).filter(
        (b) => b.agente.microarea_code === fam.microarea && b.estServiceMin + 35 <= b.maxWeekMinutes
      );

      let targetBucket = null;
      if (matching.length > 0) {
        matching.sort((a, b) => a.familias.length - b.familias.length);
        targetBucket = matching[0];
      } else {
        // Escolhe o agente ativo mais próximo geograficamente ponderado pela carga atual
        const candidates = Array.from(buckets.values()).sort((a, b) => {
          const distA = haversineMeters(a.center, fam);
          const distB = haversineMeters(b.center, fam);
          const loadPenaltyA = a.familias.length * 160;
          const loadPenaltyB = b.familias.length * 160;
          return distA + loadPenaltyA - (distB + loadPenaltyB);
        });
        targetBucket = candidates[0];
      }

      if (targetBucket) {
        targetBucket.familias.push(fam);
        targetBucket.estServiceMin += duracaoVisitaMin(fam.risk_class, fam.prioridade_maxima) + 8;
      }
    });

    // Para cada agente, clusteriza em seus dias ativos e otimiza cada rota diária via 2-Opt
    const visitedIds = new Set();
    const pendingFamilies = [];
    const agentesResultado = [];
    let distanciaTotalSemanaKm = 0;

    agentesAtivos.forEach((agCfg) => {
      const bucket = buckets.get(agCfg.id);
      const diasAtivos = bucket.agente.dias_ativos;
      const maxDayMinutes = bucket.maxDayMinutes;
      const famList = bucket.familias;

      // Buckets por dia (1..5 ou 1..6)
      const diasMap = new Map();
      [1, 2, 3, 4, 5].forEach((d) => diasMap.set(d, []));
      diasAtivos.forEach((d) => {
        if (!diasMap.has(d)) diasMap.set(d, []);
      });

      const targetPerDay = Math.max(1, Math.ceil(famList.length / Math.max(1, diasAtivos.length)));

      // Separa urgentes / R3 primeiro para garantir agendamento no início da semana
      const urgentes = famList.filter((f) => f.prioridade_maxima || f.risk_class === "R3");
      const regulares = famList.filter((f) => !f.prioridade_maxima && f.risk_class !== "R3");

      function tentarInserirNoDia(diaNum, fam) {
        const currentList = diasMap.get(diaNum);
        const testOrder = optimizeDaySequence(currentList.concat([fam]), UBS_PARTENON);
        const metrics = calcularTempoDiaMinutos(testOrder, UBS_PARTENON);
        if (metrics.totalMin <= maxDayMinutes || currentList.length === 0) {
          currentList.push(fam);
          return true;
        }
        return false;
      }

      // Distribui urgentes nos primeiros dias ativos
      urgentes.forEach((fam, idx) => {
        const preferredStart = idx % Math.min(2, diasAtivos.length);
        let placed = false;
        for (let offset = 0; offset < diasAtivos.length; offset++) {
          const diaNum = diasAtivos[(preferredStart + offset) % diasAtivos.length];
          if (tentarInserirNoDia(diaNum, fam)) {
            placed = true;
            break;
          }
        }
        if (!placed) pendingFamilies.push(fam);
      });

      // Distribui regulares por proximidade espacial ao centroide do dia + equilíbrio de carga
      regulares.forEach((fam) => {
        const candidates = diasAtivos
          .slice()
          .sort((d1, d2) => {
            const list1 = diasMap.get(d1);
            const list2 = diasMap.get(d2);

            // Se um dia ainda está vazio e outro já atingiu a meta diária, favorece o vazio
            const c1 = list1.length === 0
              ? fam
              : {
                  lat: list1.reduce((s, x) => s + x.lat, 0) / list1.length,
                  lon: list1.reduce((s, x) => s + x.lon, 0) / list1.length,
                };
            const c2 = list2.length === 0
              ? fam
              : {
                  lat: list2.reduce((s, x) => s + x.lat, 0) / list2.length,
                  lon: list2.reduce((s, x) => s + x.lon, 0) / list2.length,
                };

            const dist1 = list1.length === 0 ? 0 : haversineMeters(c1, fam);
            const dist2 = list2.length === 0 ? 0 : haversineMeters(c2, fam);
            const over1 = list1.length >= targetPerDay ? (list1.length - targetPerDay + 1) * 900 : list1.length * 140;
            const over2 = list2.length >= targetPerDay ? (list2.length - targetPerDay + 1) * 900 : list2.length * 140;
            return dist1 + over1 - (dist2 + over2);
          });

        let placed = false;
        for (const diaNum of candidates) {
          if (tentarInserirNoDia(diaNum, fam)) {
            placed = true;
            break;
          }
        }
        if (!placed) pendingFamilies.push(fam);
      });

      // Monta estrutura final por dia com sequência otimizada e horários passo a passo
      const rotasPorDia = {};
      let totalVisitasAgente = 0;
      let tempoTotalAgenteMin = 0;
      let distanciaTotalAgenteKm = 0;

      const todasChavesDias = Array.from(diasMap.keys()).sort((a, b) => a - b);
      todasChavesDias.forEach((diaNum) => {
        const diaFamilias = diasMap.get(diaNum) || [];
        const optimized = optimizeDaySequence(diaFamilias, UBS_PARTENON);

        let clockMin = 8 * 60; // Início do turno: 08:00 na UBS
        let prevPoint = UBS_PARTENON;
        let walkSumMin = 0;
        let serviceSumMin = 0;
        let distSumMeters = 0;

        const visitasDetalhadas = optimized.map((fam, idx) => {
          const distAnteriorM = Math.round(haversineMeters(prevPoint, fam));
          const walkMin = Number(travelMinutes(distAnteriorM, 5.0).toFixed(1));
          const duracaoMin = duracaoVisitaMin(fam.risk_class, fam.prioridade_maxima);

          clockMin += walkMin;
          const horarioChegada = formatHHMM(clockMin);
          clockMin += duracaoMin;
          const horarioSaida = formatHHMM(clockMin);

          walkSumMin += walkMin;
          serviceSumMin += duracaoMin;
          distSumMeters += distAnteriorM;
          prevPoint = fam;

          visitedIds.add(fam.id);
          totalVisitasAgente++;

          return {
            ordem: idx + 1,
            id: fam.id,
            nome: fam.nome,
            cns: fam.cns,
            endereco: fam.endereco,
            microarea: fam.microarea,
            lat: fam.lat,
            lon: fam.lon,
            score: fam.score,
            risk_class: fam.risk_class,
            condicoes: fam.condicoes,
            prioridade_maxima: fam.prioridade_maxima,
            motivo: fam.motivo,
            duracao_visita_min: duracaoMin,
            distancia_anterior_m: distAnteriorM,
            tempo_deslocamento_min: walkMin,
            horario_chegada: horarioChegada,
            horario_saida: horarioSaida,
          };
        });

        let retornoUbsM = 0;
        let retornoUbsMin = 0;
        let horarioRetornoUbs = "08:00";

        if (visitasDetalhadas.length > 0) {
          retornoUbsM = Math.round(haversineMeters(prevPoint, UBS_PARTENON));
          retornoUbsMin = Number(travelMinutes(retornoUbsM, 5.0).toFixed(1));
          distSumMeters += retornoUbsM;
          walkSumMin += retornoUbsMin;
          clockMin += retornoUbsMin;
          horarioRetornoUbs = formatHHMM(clockMin);
        }

        const tempoDiaTotal = Number((walkSumMin + serviceSumMin).toFixed(1));
        const distDiaKm = Number((distSumMeters / 1000).toFixed(2));
        tempoTotalAgenteMin += tempoDiaTotal;
        distanciaTotalAgenteKm += distDiaKm;

        rotasPorDia[String(diaNum)] = {
          dia_numero: diaNum,
          dia_nome: DIAS_SEMANA_NOMES[diaNum] || `Dia ${diaNum}`,
          ativo: diasAtivos.includes(diaNum),
          tempo_minutos: tempoDiaTotal,
          tempo_deslocamento_min: Number(walkSumMin.toFixed(1)),
          tempo_atendimento_min: serviceSumMin,
          distancia_total_m: distSumMeters,
          distancia_total_km: distDiaKm,
          retorno_ubs_m: retornoUbsM,
          retorno_ubs_min: retornoUbsMin,
          horario_saida_ubs: "08:00",
          horario_retorno_ubs: horarioRetornoUbs,
          total_familias: visitasDetalhadas.length,
          visitas: visitasDetalhadas,
        };
      });

      distanciaTotalSemanaKm += distanciaTotalAgenteKm;

      agentesResultado.push({
        id: bucket.agente.id,
        nome: bucket.agente.nome,
        matricula: bucket.agente.matricula,
        microarea: bucket.agente.microarea,
        microarea_code: bucket.agente.microarea_code,
        horas_dia: bucket.agente.horas_dia,
        dias_ativos: bucket.agente.dias_ativos,
        horas_semana: Number((bucket.agente.horas_dia * bucket.agente.dias_ativos.length).toFixed(1)),
        total_visitas: totalVisitasAgente,
        tempo_total_minutos: Number(tempoTotalAgenteMin.toFixed(1)),
        distancia_total_km: Number(distanciaTotalAgenteKm.toFixed(2)),
        rotas_por_dia: rotasPorDia,
      });
    });

    // Estatísticas de risco
    const riskTotals = { R0: 0, R1: 0, R2: 0, R3: 0 };
    const riskVisited = { R0: 0, R1: 0, R2: 0, R3: 0 };
    let prioritariasAgendadas = 0;

    familias.forEach((f) => {
      riskTotals[f.risk_class] = (riskTotals[f.risk_class] || 0) + 1;
      if (visitedIds.has(f.id)) {
        riskVisited[f.risk_class] = (riskVisited[f.risk_class] || 0) + 1;
        if (f.prioridade_maxima || f.risk_class === "R3") {
          prioritariasAgendadas++;
        }
      }
    });

    const today = new Date();
    const dayOfWeek = (today.getDay() + 6) % 7; // 0 = segunda
    const monday = new Date(today);
    monday.setDate(today.getDate() - dayOfWeek);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const execSeconds = Number(
      (((performance.now ? performance.now() : Date.now()) - t0) / 1000).toFixed(3)
    );

    const plano = {
      success: true,
      execution_seconds: execSeconds,
      ubs: clone(UBS_PARTENON),
      total_families: familias.length,
      total_visited: visitedIds.size,
      total_pending: pendingFamilies.length,
      pending_family_ids: pendingFamilies.map((f) => f.id),
      prioritarias_agendadas: prioritariasAgendadas,
      distancia_total_km: Number(distanciaTotalSemanaKm.toFixed(2)),
      risk_stats: {
        R1: {
          total: riskTotals.R1,
          visited: riskVisited.R1,
          pct: riskTotals.R1 ? Number(((riskVisited.R1 / riskTotals.R1) * 100).toFixed(1)) : 100,
        },
        R2: {
          total: riskTotals.R2,
          visited: riskVisited.R2,
          pct: riskTotals.R2 ? Number(((riskVisited.R2 / riskTotals.R2) * 100).toFixed(1)) : 100,
        },
        R3: {
          total: riskTotals.R3,
          visited: riskVisited.R3,
          pct: riskTotals.R3 ? Number(((riskVisited.R3 / riskTotals.R3) * 100).toFixed(1)) : 100,
        },
      },
      agents: agentesResultado,
      data_calculo: formatDateBR(today),
      periodo_semana: `${formatDateBR(monday)} a ${formatDateBR(sunday)}`,
    };

    session.plano = plano;
    saveSession(session);
    return plano;
  }

  // ---------------------------------------------------------------------------
  // API Pública de Manipulação de Dados da Sessão
  // ---------------------------------------------------------------------------
  function getFamilias() {
    return clone(loadSession().familias);
  }

  function getAgentes() {
    return clone(loadSession().agentes);
  }

  function getPlano(forcarRecalculo = false) {
    const session = loadSession();
    if (!session.plano || forcarRecalculo) {
      return calcularRotasSemana();
    }
    return clone(session.plano);
  }

  function adicionarFamilia(novaFam) {
    const session = loadSession();
    const maxId = session.familias.reduce((m, f) => Math.max(m, Number(f.id) || 0), 0);
    const id = maxId + 1;
    const conds = Array.isArray(novaFam.condicoes) && novaFam.condicoes.length > 0
      ? novaFam.condicoes.slice()
      : ["Acompanhamento de rotina (baixa urgência)"];
    const sentinelas = construirSentinelas(conds, novaFam.sentinelas);
    const score = calcularScore(sentinelas);
    const riskClass = classificarRisco(score);
    const maCode = normalizarMicroareaCode(novaFam.microarea);
    const hasCoords = Number.isFinite(Number(novaFam.lat)) && Number.isFinite(Number(novaFam.lon));
    const coords = hasCoords
      ? { lat: Number(novaFam.lat), lon: Number(novaFam.lon) }
      : gerarCoordenadaNaMicroarea(maCode, `${id}-${novaFam.nome}-${novaFam.endereco}`);

    const registro = {
      id,
      nome: String(novaFam.nome || `Família ${id}`).trim(),
      cns: String(novaFam.cns || `700.${String(id).padStart(4, "0")}.0000.0001`).trim(),
      endereco: String(novaFam.endereco || "Partenon, Porto Alegre").trim(),
      microarea: maCode,
      lat: coords.lat,
      lon: coords.lon,
      sentinelas,
      score,
      risk_class: riskClass,
      condicoes: conds,
      prioridade_maxima: Boolean(novaFam.prioridade_maxima),
      motivo: String(novaFam.motivo || "").trim(),
      last_visit_date: new Date().toISOString().split("T")[0],
      moradores: novaFam.moradores ? parseInt(novaFam.moradores, 10) : null,
      is_custom: true,
    };

    session.familias.unshift(registro);
    saveSession(session);
    return clone(registro);
  }

  function atualizarFamilia(id, patch) {
    const session = loadSession();
    const numId = Number(id);
    const idx = session.familias.findIndex((f) => Number(f.id) === numId);
    if (idx === -1) return null;

    const current = session.familias[idx];
    const updated = { ...current, ...patch };
    if (patch.microarea) {
      updated.microarea = normalizarMicroareaCode(patch.microarea);
    }
    if (patch.condicoes) {
      updated.sentinelas = construirSentinelas(patch.condicoes, null);
      updated.score = calcularScore(updated.sentinelas);
      updated.risk_class = classificarRisco(updated.score);
    }
    session.familias[idx] = updated;
    saveSession(session);
    return clone(updated);
  }

  function removerFamilia(id) {
    const session = loadSession();
    const numId = Number(id);
    session.familias = session.familias.filter((f) => Number(f.id) !== numId);
    saveSession(session);
    return session.familias.length;
  }

  function limparFamilias() {
    const session = loadSession();
    session.familias = [];
    session.fonte_dados = "Lista limpa pelo usuário na sessão";
    saveSession(session);
  }

  function restaurarFamiliasPadrao() {
    const session = loadSession();
    session.familias = buildDefaultFamilias();
    session.fonte_dados = "familias_partenon_microareas_1_8.csv (Lote Padrão)";
    saveSession(session);
    return clone(session.familias);
  }

  function importarCsvTexto(csvText, fileName) {
    const lines = String(csvText || "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .split("\n")
      .filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      throw new Error("O arquivo CSV não possui linhas de dados válidas.");
    }

    function parseCsvLine(line, sep) {
      const result = [];
      let cur = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === sep && !inQuotes) {
          result.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      result.push(cur.trim());
      return result;
    }

    const headerLine = lines[0];
    const sep = headerLine.includes(";") && !headerLine.includes(",") ? ";" : ",";
    const headers = parseCsvLine(headerLine, sep).map((h) => h.toLowerCase().trim());

    const novas = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i], sep);
      const row = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] !== undefined ? cols[idx] : "";
      });

      const id = parseInt(row.id, 10) || i;
      const ma = normalizarMicroareaCode(row.microarea || `MA-0${((id - 1) % 6) + 1}`);
      const sentinelas = {
        bedridden: row.bedridden === "1",
        physical_disability: row.physical_disability === "1",
        mental_disability: row.mental_disability === "1",
        poor_sanitation: row.poor_sanitation === "1",
        severe_malnutrition: row.severe_malnutrition === "1",
        drug_addiction: row.drug_addiction === "1",
        unemployment: row.unemployment === "1",
        illiteracy: row.illiteracy === "1",
        under_6_months: row.under_6_months === "1",
        over_70_years: row.over_70_years === "1",
        hypertension: row.hypertension === "1",
        diabetes: row.diabetes === "1",
        people_per_room_gt_1: row.people_per_room_gt_1 === "1",
        people_per_room_eq_1: row.people_per_room_eq_1 === "1",
      };

      let condicoes = extrairCondicoesDeSentinelas(sentinelas);
      if (row.condicoes && row.condicoes.trim()) {
        condicoes = row.condicoes.split(/[|;]/).map((s) => s.trim()).filter(Boolean);
      }

      const lat = parseFloat(row.lat);
      const lon = parseFloat(row.lon);
      const coords =
        Number.isFinite(lat) && Number.isFinite(lon)
          ? { lat, lon }
          : gerarCoordenadaNaMicroarea(ma, `${id}-${row.nome}-${row.endereco}`);

      const score = calcularScore(sentinelas);
      const riskClass = classificarRisco(score);

      novas.push({
        id,
        nome: row.nome || row.responsavel || `Família ${id}`,
        cns: row.cns || `705.${String(id).padStart(4, "0")}.0000.0001`,
        endereco: row.endereco || row.logradouro || "Território Partenon",
        microarea: ma,
        lat: coords.lat,
        lon: coords.lon,
        sentinelas,
        score,
        risk_class: riskClass,
        condicoes,
        prioridade_maxima: (row.manual_priority || "").toLowerCase() === "urgente",
        motivo: row.manual_reason || "",
        last_visit_date: row.last_visit_date || "2026-09-15",
        is_custom: true,
      });
    }

    const session = loadSession();
    session.familias = novas;
    session.fonte_dados = fileName || "CSV importado pelo usuário";
    saveSession(session);
    return clone(novas);
  }

  function exportarCsvFamilias() {
    const familias = getFamilias();
    const header = [
      "id",
      "nome",
      "cns",
      "endereco",
      "microarea",
      "lat",
      "lon",
      "bedridden",
      "physical_disability",
      "mental_disability",
      "poor_sanitation",
      "severe_malnutrition",
      "drug_addiction",
      "unemployment",
      "illiteracy",
      "under_6_months",
      "over_70_years",
      "hypertension",
      "diabetes",
      "people_per_room_gt_1",
      "people_per_room_eq_1",
      "last_visit_date",
      "manual_priority",
      "manual_reason",
    ];
    const esc = (val) => {
      const s = String(val ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = familias.map((f) => {
      const s = f.sentinelas || {};
      return [
        f.id,
        f.nome,
        f.cns,
        f.endereco,
        f.microarea,
        f.lat,
        f.lon,
        s.bedridden ? 1 : 0,
        s.physical_disability ? 1 : 0,
        s.mental_disability ? 1 : 0,
        s.poor_sanitation ? 1 : 0,
        s.severe_malnutrition ? 1 : 0,
        s.drug_addiction ? 1 : 0,
        s.unemployment ? 1 : 0,
        s.illiteracy ? 1 : 0,
        s.under_6_months ? 1 : 0,
        s.over_70_years ? 1 : 0,
        s.hypertension ? 1 : 0,
        s.diabetes ? 1 : 0,
        s.people_per_room_gt_1 ? 1 : 0,
        s.people_per_room_eq_1 ? 1 : 0,
        f.last_visit_date || "",
        f.prioridade_maxima ? "urgente" : "normal",
        f.motivo || "",
      ]
        .map(esc)
        .join(",");
    });
    return [header.join(","), ...rows].join("\n");
  }

  function atualizarAgente(agentId, patch) {
    const session = loadSession();
    const numId = Number(agentId);
    const idx = session.agentes.findIndex((a) => Number(a.id) === numId);
    if (idx === -1) return null;
    const updated = { ...session.agentes[idx], ...patch };
    if (patch.microarea_code || patch.microarea) {
      updated.microarea_code = normalizarMicroareaCode(patch.microarea_code || patch.microarea);
    }
    session.agentes[idx] = updated;
    saveSession(session);
    return clone(updated);
  }

  function getVisitasDia(agentId, dayNum) {
    const plano = getPlano();
    const session = loadSession();
    const agente = plano.agents.find((a) => Number(a.id) === Number(agentId)) || plano.agents[0];
    if (!agente) return { agente: null, diaInfo: null, visitas: [] };

    const diaInfo = agente.rotas_por_dia[String(dayNum)] || {
      dia_numero: Number(dayNum),
      dia_nome: DIAS_SEMANA_NOMES[dayNum] || `Dia ${dayNum}`,
      tempo_minutos: 0,
      distancia_total_km: 0,
      visitas: [],
    };

    const fechamentos = session.fechamentos || {};
    const visitas = (diaInfo.visitas || []).map((v, idx) => {
      const key = `${agente.id}_${dayNum}_${v.id}`;
      const saved = fechamentos[key];
      const condStr = Array.isArray(v.condicoes) ? v.condicoes.join(", ") : String(v.condicoes || "");
      const statusPrio =
        v.prioridade_maxima || v.risk_class === "R3" ? "Alta Urgência" : "Normal";
      return {
        parada: v.ordem || idx + 1,
        family_id: v.id,
        responsavel: v.nome,
        cns: v.cns,
        endereco: v.endereco,
        microarea: v.microarea,
        condicao_clinica: condStr || "Acompanhamento de rotina",
        status_prioridade: statusPrio,
        horario_chegada: v.horario_chegada,
        distancia_anterior_m: v.distancia_anterior_m,
        status: saved ? saved.status : "realizada",
        observacao: saved ? saved.observacao : "Visita domiciliar realizada com sucesso.",
      };
    });

    return { agente, diaInfo, visitas };
  }

  function salvarFechamentoDia(agentId, dayNum, atendimentos) {
    const session = loadSession();
    if (!session.fechamentos) session.fechamentos = {};
    (atendimentos || []).forEach((item) => {
      const key = `${agentId}_${dayNum}_${item.family_id}`;
      session.fechamentos[key] = {
        status: item.status || "realizada",
        observacao: item.observacao || "",
        updated_at: new Date().toISOString(),
      };
      if (item.status === "realizada") {
        const fam = session.familias.find((f) => Number(f.id) === Number(item.family_id));
        if (fam) fam.last_visit_date = new Date().toISOString().split("T")[0];
      }
    });
    saveSession(session);
  }

  // ---------------------------------------------------------------------------
  // Gerador de Mapa Cartográfico Vetorial SVG da Rota
  // ---------------------------------------------------------------------------
  function gerarMapaSvgRota(plano, options = {}) {
    const targetPlano = plano || getPlano();
    const agentFilter = options.agentId === undefined || options.agentId === null ? "all" : String(options.agentId);
    const dayFilter = options.day === undefined || options.day === null ? "all" : String(options.day);
    const microareaFilter = options.microareaFilter || "all";
    const width = options.width || 920;
    const height = options.height || 470;
    const padding = 52;
    const uid = "rf" + Math.floor(Math.random() * 1e6);

    const ubs = targetPlano.ubs || UBS_PARTENON;
    const agents = (targetPlano.agents || []).filter(
      (ag) => agentFilter === "all" || String(ag.id) === agentFilter
    );

    // Coleta segmentos de rota e pontos de parada visíveis
    const routeSegments = [];
    const pointsForBounds = [{ lat: ubs.lat, lon: ubs.lon }];

    agents.forEach((ag, agIdx) => {
      const diasKeys = Object.keys(ag.rotas_por_dia || {}).sort((a, b) => Number(a) - Number(b));
      diasKeys.forEach((dk) => {
        if (dayFilter !== "all" && String(dk) !== dayFilter) return;
        const dia = ag.rotas_por_dia[dk];
        let visitas = dia.visitas || [];
        if (microareaFilter !== "all") {
          const allowed = Array.isArray(microareaFilter) ? microareaFilter : [microareaFilter];
          visitas = visitas.filter((v) => allowed.includes(v.microarea));
        }
        if (visitas.length === 0) return;

        visitas.forEach((v) => pointsForBounds.push({ lat: v.lat, lon: v.lon }));
        const cor =
          agentFilter === "all" && dayFilter === "all"
            ? AGENTE_CORES[(ag.id - 1) % AGENTE_CORES.length]
            : DIA_CORES[Number(dk)] || AGENTE_CORES[agIdx % AGENTE_CORES.length];

        routeSegments.push({
          agentId: ag.id,
          agentName: ag.nome,
          diaNumero: Number(dk),
          diaNome: dia.dia_nome,
          cor,
          distanciaKm: dia.distancia_total_km,
          tempoMin: dia.tempo_minutos,
          visitas,
        });
      });
    });

    // Se nenhuma visita no filtro, adiciona pontos de contexto
    if (pointsForBounds.length <= 1) {
      Object.values(MICROAREA_CENTERS).forEach((c) => pointsForBounds.push(c));
    }

    const lats = pointsForBounds.map((p) => p.lat);
    const lons = pointsForBounds.map((p) => p.lon);
    let minLat = Math.min(...lats);
    let maxLat = Math.max(...lats);
    let minLon = Math.min(...lons);
    let maxLon = Math.max(...lons);
    const spanLat = Math.max(maxLat - minLat, 0.012);
    const spanLon = Math.max(maxLon - minLon, 0.014);
    minLat -= spanLat * 0.14;
    maxLat += spanLat * 0.14;
    minLon -= spanLon * 0.14;
    maxLon += spanLon * 0.14;

    function project(lat, lon) {
      const x = padding + ((lon - minLon) / (maxLon - minLon)) * (width - 2 * padding);
      const y = padding + ((maxLat - lat) / (maxLat - minLat)) * (height - 2 * padding);
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
    }

    // Escala métrica horizontal
    const metersSpan = haversineMeters({ lat: (minLat + maxLat) / 2, lon: minLon }, { lat: (minLat + maxLat) / 2, lon: maxLon });
    const metersPerPx = metersSpan / (width - 2 * padding);
    const scaleMeters = metersSpan > 2200 ? 500 : 250;
    const scalePx = Math.max(40, Math.min(180, Math.round(scaleMeters / Math.max(metersPerPx, 0.1))));

    // Definições de marcadores de seta por cor
    const usedColors = Array.from(new Set(routeSegments.map((s) => s.cor)));
    const markersSvg = usedColors
      .map((cor, idx) => {
        const safeId = `${uid}-arrow-${idx}`;
        return `<marker id="${safeId}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${cor}"/></marker>`;
      })
      .join("");
    const colorToMarkerId = {};
    usedColors.forEach((cor, idx) => {
      colorToMarkerId[cor] = `${uid}-arrow-${idx}`;
    });

    // Grade cartográfica e referência de microáreas
    const gridLines = [];
    for (let i = 1; i <= 5; i++) {
      const gx = padding + (i / 6) * (width - 2 * padding);
      const gy = padding + (i / 6) * (height - 2 * padding);
      gridLines.push(
        `<line x1="${gx.toFixed(1)}" y1="${padding}" x2="${gx.toFixed(1)}" y2="${height - padding}" stroke="#cbd5e1" stroke-width="0.7" stroke-dasharray="3,4"/>`,
        `<line x1="${padding}" y1="${gy.toFixed(1)}" x2="${width - padding}" y2="${gy.toFixed(1)}" stroke="#cbd5e1" stroke-width="0.7" stroke-dasharray="3,4"/>`
      );
    }

    // Eixos viários estilizados do Partenon (Bento Gonçalves & Aparício Borges)
    const bentoA = project(-30.0685, minLon + 0.001);
    const bentoB = project(-30.0652, maxLon - 0.001);
    const aparicioA = project(maxLat - 0.001, -51.1745);
    const aparicioB = project(minLat + 0.001, -51.1715);

    const maZonesSvg = Object.entries(MICROAREA_CENTERS)
      .map(([code, center]) => {
        const pt = project(center.lat, center.lon);
        if (pt.x < padding || pt.x > width - padding || pt.y < padding || pt.y > height - padding) {
          return "";
        }
        return `
          <g opacity="0.55">
            <circle cx="${pt.x}" cy="${pt.y}" r="36" fill="#dbeafe" stroke="#93c5fd" stroke-width="1" stroke-dasharray="4,3"/>
            <text x="${pt.x}" y="${pt.y - 24}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#1e3a8a" font-family="sans-serif">${code}</text>
          </g>
        `;
      })
      .join("");

    const ubsPt = project(ubs.lat, ubs.lon);

    // Desenho das rotas (linhas direcionais + retorno tracejado)
    const routesSvg = routeSegments
      .map((seg) => {
        const pts = seg.visitas.map((v) => project(v.lat, v.lon));
        const markerAttr = `marker-end="url(#${colorToMarkerId[seg.cor]})"`;
        const parts = [];

        // Trecho UBS -> primeira parada
        if (pts.length > 0) {
          parts.push(
            `<line x1="${ubsPt.x}" y1="${ubsPt.y}" x2="${pts[0].x}" y2="${pts[0].y}" stroke="${seg.cor}" stroke-width="2.6" stroke-opacity="0.88" ${markerAttr}><title>${escapeHtml(seg.agentName)} (${escapeHtml(seg.diaNome)}): UBS → Parada 1</title></line>`
          );
        }
        // Trechos entre paradas
        for (let i = 0; i < pts.length - 1; i++) {
          const vCurr = seg.visitas[i];
          const vNext = seg.visitas[i + 1];
          parts.push(
            `<line x1="${pts[i].x}" y1="${pts[i].y}" x2="${pts[i + 1].x}" y2="${pts[i + 1].y}" stroke="${seg.cor}" stroke-width="2.8" stroke-opacity="0.92" ${markerAttr}><title>${escapeHtml(seg.diaNome)}: ${i + 1} (${escapeHtml(vCurr.nome)}) → ${i + 2} (${escapeHtml(vNext.nome)})</title></line>`
          );
        }
        // Retorno à UBS (tracejado)
        if (pts.length > 0) {
          const last = pts[pts.length - 1];
          parts.push(
            `<line x1="${last.x}" y1="${last.y}" x2="${ubsPt.x}" y2="${ubsPt.y}" stroke="${seg.cor}" stroke-width="1.8" stroke-opacity="0.55" stroke-dasharray="5,4"><title>Retorno à UBS Partenon</title></line>`
          );
        }
        return parts.join("");
      })
      .join("");

    // Desenho dos pinos numerados das famílias
    const stopsSvg = routeSegments
      .map((seg) => {
        return seg.visitas
          .map((v, idx) => {
            const pt = project(v.lat, v.lon);
            const isUrgent = v.prioridade_maxima || v.risk_class === "R3";
            const badgeNum = agentFilter !== "all" && dayFilter === "all" ? `D${seg.diaNumero}.${idx + 1}` : `${idx + 1}`;
            const radius = badgeNum.length > 2 ? 12 : 10.5;
            const ring = isUrgent
              ? `<circle cx="${pt.x}" cy="${pt.y}" r="${radius + 3.5}" fill="none" stroke="#b91c1c" stroke-width="2.2"/>`
              : "";
            const shortName = String(v.nome || "").split(" ").slice(0, 2).join(" ");
            const showLabel = routeSegments.reduce((acc, s) => acc + s.visitas.length, 0) <= 26 || isUrgent;
            const labelSvg = showLabel
              ? `<text x="${pt.x + radius + 4}" y="${pt.y + 3}" font-size="9.5" font-weight="${isUrgent ? "700" : "600"}" fill="${isUrgent ? "#991b1b" : "#0f172a"}" stroke="#ffffff" stroke-width="3" paint-order="stroke" font-family="sans-serif">${escapeHtml(shortName)}</text>`
              : "";
            return `
              <g class="rf-map-stop" data-family-id="${v.id}" style="cursor:pointer;">
                ${ring}
                <circle cx="${pt.x}" cy="${pt.y}" r="${radius}" fill="${seg.cor}" stroke="#ffffff" stroke-width="2">
                  <title>#${idx + 1} ${escapeHtml(v.nome)} (${escapeHtml(v.endereco)}) • ${escapeHtml(seg.diaNome)} • ${escapeHtml(v.horario_chegada || "")}</title>
                </circle>
                <text x="${pt.x}" y="${pt.y + 3.5}" text-anchor="middle" font-size="${badgeNum.length > 2 ? "7.8" : "9.5"}" font-weight="700" fill="#ffffff" font-family="sans-serif">${badgeNum}</text>
                ${labelSvg}
              </g>
            `;
          })
          .join("");
      })
      .join("");

    // Marcador da sede UBS Partenon
    const ubsMarkerSvg = `
      <g>
        <rect x="${ubsPt.x - 14}" y="${ubsPt.y - 14}" width="28" height="28" rx="6" fill="#002776" stroke="#ffffff" stroke-width="2.5">
          <title>${escapeHtml(ubs.nome)} — Ponto de Partida e Chegada</title>
        </rect>
        <path d="M ${ubsPt.x - 6} ${ubsPt.y} H ${ubsPt.x + 6} M ${ubsPt.x} ${ubsPt.y - 6} V ${ubsPt.y + 6}" stroke="#93f99d" stroke-width="3.2" stroke-linecap="round"/>
        <text x="${ubsPt.x}" y="${ubsPt.y + 26}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#002776" stroke="#ffffff" stroke-width="3.5" paint-order="stroke" font-family="sans-serif">UBS PARTENON</text>
      </g>
    `;

    const emptyNotice =
      routeSegments.length === 0
        ? `<g><rect x="${width / 2 - 175}" y="${height / 2 - 26}" width="350" height="52" rx="8" fill="#ffffff" stroke="#cbd5e1"/><text x="${width / 2}" y="${height / 2 + 4}" text-anchor="middle" font-size="13" font-weight="700" fill="#475569" font-family="sans-serif">Nenhuma visita alocada para o filtro selecionado.</text></g>`
        : "";

    return `
      <svg viewBox="0 0 ${width} ${height}" width="100%" height="auto" role="img" aria-label="Mapa vetorial das rotas de visita domiciliar da UBS Partenon" style="display:block;background:#f8fafc;border-radius:8px;border:1px solid #cbd5e1;">
        <defs>
          ${markersSvg}
        </defs>
        <rect x="0" y="0" width="${width}" height="${height}" fill="#f8fafc"/>
        <rect x="${padding}" y="${padding}" width="${width - 2 * padding}" height="${height - 2 * padding}" fill="#ffffff" stroke="#e2e8f0" stroke-width="1"/>
        ${gridLines.join("")}
        ${maZonesSvg}
        <line x1="${bentoA.x}" y1="${bentoA.y}" x2="${bentoB.x}" y2="${bentoB.y}" stroke="#e2e8f0" stroke-width="6" stroke-linecap="round"/>
        <line x1="${aparicioA.x}" y1="${aparicioA.y}" x2="${aparicioB.x}" y2="${aparicioB.y}" stroke="#e2e8f0" stroke-width="5" stroke-linecap="round"/>
        <text x="${(bentoA.x + bentoB.x) / 2}" y="${(bentoA.y + bentoB.y) / 2 - 7}" text-anchor="middle" font-size="9" fill="#94a3b8" font-family="sans-serif">Av. Bento Gonçalves (Eixo Leste-Oeste)</text>
        ${routesSvg}
        ${stopsSvg}
        ${ubsMarkerSvg}
        ${emptyNotice}
        <!-- Cabeçalho Cartográfico Interno -->
        <g>
          <rect x="${padding + 8}" y="12" width="330" height="26" rx="5" fill="#eef2ff" stroke="#c7d2fe"/>
          <text x="${padding + 18}" y="29" font-size="11" font-weight="700" fill="#1e3a8a" font-family="sans-serif">Território UBS Partenon • Trajeto a pé (5 km/h)</text>
        </g>
        <!-- Rosa dos Ventos -->
        <g transform="translate(${width - 36}, 32)">
          <circle cx="0" cy="0" r="14" fill="#ffffff" stroke="#94a3b8" stroke-width="1"/>
          <polygon points="0,-10 3.5,2 0,0 -3.5,2" fill="#002776"/>
          <text x="0" y="10.5" text-anchor="middle" font-size="7.5" font-weight="700" fill="#475569" font-family="sans-serif">N</text>
        </g>
        <!-- Barra de Escala -->
        <g transform="translate(${padding + 10}, ${height - 26})">
          <rect x="0" y="-8" width="${scalePx + 58}" height="20" rx="4" fill="#ffffff" fill-opacity="0.9" stroke="#cbd5e1"/>
          <line x1="8" y1="3" x2="${8 + scalePx}" y2="3" stroke="#0f172a" stroke-width="2"/>
          <line x1="8" y1="-1" x2="8" y2="7" stroke="#0f172a" stroke-width="2"/>
          <line x1="${8 + scalePx}" y1="-1" x2="${8 + scalePx}" y2="7" stroke="#0f172a" stroke-width="2"/>
          <text x="${14 + scalePx}" y="6" font-size="9.5" font-weight="700" fill="#0f172a" font-family="sans-serif">${scaleMeters} m</text>
        </g>
        <!-- Legenda de Urgência -->
        <g transform="translate(${width - padding - 205}, ${height - 26})">
          <rect x="0" y="-8" width="205" height="20" rx="4" fill="#ffffff" fill-opacity="0.92" stroke="#cbd5e1"/>
          <circle cx="14" cy="2" r="5" fill="#dc2626" stroke="#b91c1c" stroke-width="2"/>
          <text x="24" y="5" font-size="9.5" font-weight="700" fill="#991b1b" font-family="sans-serif">Urgente / Risco R3</text>
          <line x1="125" y1="2" x2="147" y2="2" stroke="#64748b" stroke-width="1.8" stroke-dasharray="4,3"/>
          <text x="152" y="5" font-size="9" fill="#475569" font-family="sans-serif">Retorno</text>
        </g>
      </svg>
    `;
  }

  // ---------------------------------------------------------------------------
  // Geração de HTML Completo das Fichas + Mapa para Visualização, Impressão e Download
  // ---------------------------------------------------------------------------
  function buildVisualPrintHtml(plano, agentFilter, dayFilter) {
    const agents = (plano.agents || []).filter(
      (ag) => agentFilter === "all" || String(ag.id) === String(agentFilter)
    );

    if (agents.length === 0) {
      return `<div style="padding:32px;text-align:center;color:#475569;">Nenhum agente selecionado possui rotas geradas neste planejamento.</div>`;
    }

    return agents
      .map((ag, agIdx) => {
        const svgMapa = gerarMapaSvgRota(plano, {
          agentId: ag.id,
          day: dayFilter,
          width: 880,
          height: 390,
          modoImpressao: true,
        });

        const diasKeys = Object.keys(ag.rotas_por_dia || {})
          .sort((a, b) => Number(a) - Number(b))
          .filter((dk) => dayFilter === "all" || String(dk) === String(dayFilter));

        // Legenda dos dias presentes no mapa do agente
        const legendaDias = diasKeys
          .map((dk) => {
            const dInfo = ag.rotas_por_dia[dk];
            const cor = DIA_CORES[Number(dk)] || "#005bab";
            return `
              <span style="display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:6px;background:#f8fafc;border:1px solid #cbd5e1;font-size:11.5px;">
                <span style="width:12px;height:4px;background:${cor};display:inline-block;border-radius:2px;"></span>
                <strong>D${dk} (${escapeHtml(dInfo.dia_nome)}):</strong> ${dInfo.total_familias} vis. (${dInfo.distancia_total_km || 0} km)
              </span>
            `;
          })
          .join("");

        const blocosDias = diasKeys
          .map((dk) => {
            const dInfo = ag.rotas_por_dia[dk];
            const visitas = dInfo.visitas || [];
            const cor = DIA_CORES[Number(dk)] || "#005bab";

            if (visitas.length === 0) {
              return `
                <div style="margin-top:12px;padding:10px 14px;border-radius:8px;border:1px dashed #cbd5e1;background:#f8fafc;font-size:12px;color:#64748b;">
                  <strong>${escapeHtml(dInfo.dia_nome)}:</strong> Sem visitas domiciliares agendadas (horário reservado para reuniões de equipe, educação permanente ou digitação).
                </div>
              `;
            }

            // Fluxo visual passo a passo (UBS -> 1 -> 2 -> ... -> UBS)
            const fluxoNodes = [
              `<span style="display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:6px;background:#002776;color:#fff;font-size:11px;font-weight:700;">UBS 08:00</span>`,
              ...visitas.map((v, i) => {
                const isUrg = v.prioridade_maxima || v.risk_class === "R3";
                const bg = isUrg ? "#fef2f2" : "#eff6ff";
                const bd = isUrg ? "#dc2626" : cor;
                const tx = isUrg ? "#991b1b" : "#1e3a8a";
                return `
                  <span style="color:#64748b;font-size:11px;font-weight:600;">➔ ${v.distancia_anterior_m || 0}m (${v.tempo_deslocamento_min || 0}m) ➔</span>
                  <span style="display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:6px;background:${bg};border:1.5px solid ${bd};color:${tx};font-size:11px;font-weight:700;">
                    #${i + 1} ${escapeHtml(v.nome.split(" ").slice(0, 2).join(" "))} (${escapeHtml(v.horario_chegada || "")})
                  </span>
                `;
              }),
              `<span style="color:#64748b;font-size:11px;font-weight:600;">➔ ${dInfo.retorno_ubs_m || 0}m (${dInfo.retorno_ubs_min || 0}m) ➔</span>`,
              `<span style="display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:6px;background:#e2e8f0;color:#0f172a;font-size:11px;font-weight:700;">Retorno UBS ${escapeHtml(dInfo.horario_retorno_ubs || "")}</span>`,
            ].join("");

            const linhasTabela = visitas
              .map((v, idx) => {
                const isUrg = v.prioridade_maxima || v.risk_class === "R3";
                const conds = Array.isArray(v.condicoes) ? v.condicoes.join(", ") : String(v.condicoes || "");
                const badgePrio = v.prioridade_maxima
                  ? `<span style="display:inline-block;margin-top:2px;padding:1px 5px;border-radius:4px;background:#fee2e2;color:#991b1b;font-weight:700;font-size:10px;">PRIORIDADE MÁXIMA${v.motivo ? ": " + escapeHtml(v.motivo) : ""}</span>`
                  : v.risk_class === "R3"
                  ? `<span style="display:inline-block;margin-top:2px;padding:1px 5px;border-radius:4px;background:#fef3c7;color:#92400e;font-weight:700;font-size:10px;">RISCO R3</span>`
                  : "";
                return `
                  <tr style="border-bottom:1px solid #cbd5e1;${isUrg ? "background:#fffbfb;" : ""}">
                    <td style="padding:6px;text-align:center;font-weight:700;color:${cor};border-right:1px solid #e2e8f0;">${idx + 1}</td>
                    <td style="padding:6px;border-right:1px solid #e2e8f0;font-size:11px;white-space:nowrap;">
                      <strong>${escapeHtml(v.horario_chegada || "")}</strong><br>
                      <span style="color:#64748b;font-size:10px;">+${v.distancia_anterior_m || 0}m / ${v.duracao_visita_min || 15}m</span>
                    </td>
                    <td style="padding:6px;border-right:1px solid #e2e8f0;">
                      <strong style="font-size:12px;">${escapeHtml(v.nome)}</strong><br>
                      <span style="font-size:10.5px;color:#475569;">CNS: ${escapeHtml(v.cns || "-")} • Risco ${escapeHtml(v.risk_class)}</span>
                      ${badgePrio ? "<br>" + badgePrio : ""}
                    </td>
                    <td style="padding:6px;border-right:1px solid #e2e8f0;font-size:11.5px;">
                      ${escapeHtml(v.endereco)}<br>
                      <span style="font-size:10.5px;color:#64748b;">${escapeHtml(v.microarea)}</span>
                    </td>
                    <td style="padding:6px;border-right:1px solid #e2e8f0;font-size:11px;">${escapeHtml(conds)}</td>
                    <td style="padding:6px;border-right:1px solid #e2e8f0;font-size:10.5px;line-height:1.45;white-space:nowrap;">
                      [ &nbsp; ] Realizada<br>
                      [ &nbsp; ] Ausente<br>
                      [ &nbsp; ] Recusa
                    </td>
                    <td style="padding:6px;font-size:10.5px;color:#475569;white-space:nowrap;">
                      PA: ____/____<br>
                      Glic: ______<br>
                      Obs: ________
                    </td>
                  </tr>
                `;
              })
              .join("");

            return `
              <div style="margin-top:16px;page-break-inside:avoid;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;background:#ffffff;">
                <div style="background:#f1f5f9;padding:8px 12px;border-left:5px solid ${cor};display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                  <div style="font-weight:700;font-size:13.5px;color:#0f172a;">
                    Dia ${dk} • ${escapeHtml(dInfo.dia_nome)} (${visitas.length} domicílio${visitas.length === 1 ? "" : "s"})
                  </div>
                  <div style="font-size:11.5px;color:#334155;">
                    <strong>Distância:</strong> ${dInfo.distancia_total_km || 0} km • <strong>Tempo total:</strong> ${Math.round(dInfo.tempo_minutos || 0)} min (Caminhada: ${Math.round(dInfo.tempo_deslocamento_min || 0)} min • Visitas: ${dInfo.tempo_atendimento_min || 0} min)
                  </div>
                </div>
                <div style="padding:8px 12px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;flex-wrap:wrap;align-items:center;gap:4px;">
                  ${fluxoNodes}
                </div>
                <table style="width:100%;border-collapse:collapse;font-size:11.5px;text-align:left;">
                  <thead>
                    <tr style="background:#e2e8f0;color:#0f172a;">
                      <th style="padding:6px;text-align:center;width:28px;">Nº</th>
                      <th style="padding:6px;width:78px;">Horário</th>
                      <th style="padding:6px;">Família / Responsável / CNS</th>
                      <th style="padding:6px;">Endereço</th>
                      <th style="padding:6px;">Condição Clínica</th>
                      <th style="padding:6px;width:96px;">Status Campo</th>
                      <th style="padding:6px;width:98px;">Sinais / Obs</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${linhasTabela}
                  </tbody>
                </table>
              </div>
            `;
          })
          .join("");

        const pageBreakStyle = agIdx < agents.length - 1 ? "page-break-after:always;" : "";

        return `
          <section class="rf-folha-agente" style="${pageBreakStyle}background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;padding:18px;margin-bottom:20px;color:#0f172a;font-family:Arial,Helvetica,sans-serif;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;border-bottom:2px solid #005bab;padding-bottom:10px;margin-bottom:12px;">
              <div>
                <div style="font-size:11px;text-transform:uppercase;color:#475569;letter-spacing:0.5px;">Sistema Único de Saúde • SUS / SMS Porto Alegre</div>
                <h2 style="margin:2px 0;font-size:17px;color:#002776;">ROTEIRO VISUAL & FICHA DE CAMPO A4 • UBS PARTENON</h2>
                <div style="font-size:11.5px;color:#475569;">Semana Operacional: ${escapeHtml(plano.periodo_semana || "")} • Calculado em: ${escapeHtml(plano.data_calculo || "")}</div>
              </div>
              <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:8px 12px;text-align:right;">
                <div style="font-weight:700;font-size:14px;color:#002776;">${escapeHtml(ag.nome)}</div>
                <div style="font-size:11.5px;color:#334155;">Matrícula: ${escapeHtml(ag.matricula)} • ${escapeHtml(ag.microarea)}</div>
                <div style="font-size:11.5px;color:#006e29;font-weight:700;margin-top:2px;">
                  ${ag.total_visitas} visitas • ${ag.distancia_total_km || 0} km • ${(ag.tempo_total_minutos / 60).toFixed(1)}h estimadas
                </div>
              </div>
            </div>

            <div style="margin-bottom:12px;">
              <div style="font-weight:700;font-size:12.5px;color:#002776;margin-bottom:6px;">
                Demonstração Visual do Trajeto Calculado (${escapeHtml(ag.nome)})
              </div>
              ${svgMapa}
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
                ${legendaDias}
              </div>
            </div>

            ${blocosDias}

            <div style="margin-top:22px;padding-top:12px;border-top:1px dashed #94a3b8;display:flex;justify-content:space-between;gap:20px;font-size:11px;page-break-inside:avoid;">
              <div style="flex:1;text-align:center;">
                __________________________________________________<br>
                <strong>Assinatura do ACS (${escapeHtml(ag.nome)})</strong>
              </div>
              <div style="flex:1;text-align:center;">
                __________________________________________________<br>
                <strong>Visto do Enfermeiro / Coordenador ESF</strong>
              </div>
            </div>
          </section>
        `;
      })
      .join("");
  }

  function buildStandaloneHtmlDocument(plano, agentFilter, dayFilter) {
    const bodyContent = buildVisualPrintHtml(plano, agentFilter, dayFilter);
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>Roteiro Visual de Campo ACS - UBS Partenon</title>
  <style>
    @media print {
      body { background: #fff !important; padding: 0 !important; margin: 0 !important; }
      .no-print { display: none !important; }
      .rf-folha-agente { border: none !important; padding: 0 !important; margin: 0 !important; }
    }
    body { font-family: Arial, Helvetica, sans-serif; background: #f1f5f9; margin: 0; padding: 20px; color: #0f172a; }
    .wrap { max-width: 980px; margin: 0 auto; }
    .toolbar { background: #002776; color: #fff; padding: 14px 18px; border-radius: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; }
    .btn { background: #00a84f; color: #fff; border: none; padding: 10px 16px; border-radius: 6px; font-weight: bold; font-size: 14px; cursor: pointer; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="toolbar no-print">
      <div>
        <strong>RotaFácil ACS • UBS Partenon (Porto Alegre)</strong><br>
        <span style="font-size:12px;opacity:0.9;">Documento autônomo com visualização cartográfica da rota e fichas de campo A4.</span>
      </div>
      <button class="btn" onclick="window.print()">🖨️ Imprimir / Salvar como PDF</button>
    </div>
    ${bodyContent}
  </div>
</body>
</html>`;
  }

  // ---------------------------------------------------------------------------
  // Modal Nativo <dialog> de Visualização, Impressão e Download
  // ---------------------------------------------------------------------------
  function ensureModalInfra() {
    if (document.getElementById("rf-modal-rota")) return;

    const style = document.createElement("style");
    style.id = "rf-engine-styles";
    style.textContent = `
      dialog#rf-modal-rota {
        border: none;
        padding: 0;
        border-radius: 14px;
        width: min(96vw, 1100px);
        max-height: 92vh;
        background: #f8fafc;
        color: #0f172a;
        box-shadow: 0 24px 60px rgba(0, 21, 73, 0.35);
      }
      dialog#rf-modal-rota:modal {
        display: flex;
        flex-direction: column;
        overscroll-behavior: contain;
      }
      dialog#rf-modal-rota::backdrop {
        overflow: hidden;
        overscroll-behavior: contain;
        background: rgba(15, 23, 42, 0.65);
        backdrop-filter: blur(3px);
      }
      #rf-print-host {
        display: none;
      }
      @media print {
        body > *:not(#rf-print-host) {
          display: none !important;
        }
        #rf-print-host {
          display: block !important;
          width: 100%;
          background: #ffffff;
          margin: 0;
          padding: 0;
        }
        #rf-print-host .rf-folha-agente {
          border: none !important;
          padding: 0 !important;
          margin: 0 !important;
          border-radius: 0 !important;
        }
      }
    `;
    document.head.appendChild(style);

    const dialog = document.createElement("dialog");
    dialog.id = "rf-modal-rota";
    dialog.setAttribute("aria-labelledby", "rf-modal-titulo");
    dialog.setAttribute("closedby", "any");
    dialog.innerHTML = `
      <div class="rf-no-print" style="background:#002776;color:#fff;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;border-bottom:2px solid #001549;">
        <div>
          <h2 id="rf-modal-titulo" style="margin:0;font-size:18px;font-weight:700;">Visualização das Rotas Calculadas & Ficha A4</h2>
          <p id="rf-modal-subtitulo" style="margin:2px 0 0 0;font-size:12.5px;color:#dbeafe;">Mapa vetorial, sequência passo a passo e planilha de campo para prancheta.</p>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <button type="button" id="rf-btn-imprimir" style="min-height:40px;padding:0 14px;border-radius:8px;border:none;background:#00a84f;color:#fff;font-weight:700;font-size:13.5px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;">
            <span class="material-symbols-outlined" style="font-size:18px;">print</span>
            <span>Imprimir / Salvar PDF</span>
          </button>
          <button type="button" id="rf-btn-baixar-pdf" style="min-height:40px;padding:0 14px;border-radius:8px;border:none;background:#e65100;color:#fff;font-weight:700;font-size:13.5px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;">
            <span class="material-symbols-outlined" style="font-size:18px;">download</span>
            <span>Baixar Ficha (PDF / HTML)</span>
          </button>
          <button type="button" id="rf-btn-fechar" autofocus style="min-height:40px;padding:0 14px;border-radius:8px;border:1px solid rgba(255,255,255,0.4);background:rgba(255,255,255,0.12);color:#fff;font-weight:700;font-size:13.5px;cursor:pointer;">
            Fechar
          </button>
        </div>
      </div>

      <div class="rf-no-print" style="background:#e8eeff;padding:10px 18px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;border-bottom:1px solid #cbd5e1;">
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <label style="font-size:13px;font-weight:700;color:#001549;display:inline-flex;align-items:center;gap:6px;">
            Agente:
            <select id="rf-select-agente" style="min-height:36px;padding:4px 10px;border-radius:6px;border:1px solid #94a3b8;background:#fff;font-size:13px;color:#0f172a;"></select>
          </label>
          <label style="font-size:13px;font-weight:700;color:#001549;display:inline-flex;align-items:center;gap:6px;">
            Dia:
            <select id="rf-select-dia" style="min-height:36px;padding:4px 10px;border-radius:6px;border:1px solid #94a3b8;background:#fff;font-size:13px;color:#0f172a;">
              <option value="all">Semana Completa (Seg–Sex)</option>
              <option value="1">Dia 1 • Segunda-feira</option>
              <option value="2">Dia 2 • Terça-feira</option>
              <option value="3">Dia 3 • Quarta-feira</option>
              <option value="4">Dia 4 • Quinta-feira</option>
              <option value="5">Dia 5 • Sexta-feira</option>
            </select>
          </label>
        </div>
        <span id="rf-modal-status" role="status" aria-live="polite" style="font-size:12.5px;font-weight:700;color:#005bab;"></span>
      </div>

      <div id="rf-modal-body" style="padding:18px;overflow-y:auto;flex:1;"></div>
    `;

    document.body.appendChild(dialog);

    // Fallback de light-dismiss para navegadores sem suporte a closedby="any"
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      dialog.addEventListener("pointerdown", (e) => {
        pressedOutside = outside(e);
      });
      dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && outside(e)) dialog.close();
      });
    }

    const printHost = document.createElement("div");
    printHost.id = "rf-print-host";
    document.body.appendChild(printHost);

    document.getElementById("rf-btn-fechar").addEventListener("click", () => dialog.close());
    document.getElementById("rf-select-agente").addEventListener("change", renderModalBody);
    document.getElementById("rf-select-dia").addEventListener("change", renderModalBody);
    document.getElementById("rf-btn-imprimir").addEventListener("click", imprimirVisualizacaoAtual);
    document.getElementById("rf-btn-baixar-pdf").addEventListener("click", baixarVisualizacaoAtual);
  }

  function renderModalBody() {
    const plano = getPlano();
    const selAgente = document.getElementById("rf-select-agente");
    const selDia = document.getElementById("rf-select-dia");
    const body = document.getElementById("rf-modal-body");
    if (!selAgente || !selDia || !body) return;

    const agFilter = selAgente.value || "all";
    const dayFilter = selDia.value || "all";
    body.innerHTML = buildVisualPrintHtml(plano, agFilter, dayFilter);
  }

  function imprimirVisualizacaoAtual() {
    const plano = getPlano();
    const selAgente = document.getElementById("rf-select-agente");
    const selDia = document.getElementById("rf-select-dia");
    const status = document.getElementById("rf-modal-status");
    const printHost = document.getElementById("rf-print-host");
    const agFilter = selAgente ? selAgente.value : "all";
    const dayFilter = selDia ? selDia.value : "all";

    if (printHost) {
      printHost.innerHTML = buildVisualPrintHtml(plano, agFilter, dayFilter);
    }
    if (status) {
      status.textContent = "Preparando folha A4 com mapa da rota para impressão...";
    }
    setTimeout(() => {
      global.print();
      if (status) {
        status.textContent = "Visualização A4 pronta. Use 'Salvar como PDF' na janela de impressão se preferir.";
      }
    }, 150);
  }

  async function baixarVisualizacaoAtual() {
    const plano = getPlano();
    const selAgente = document.getElementById("rf-select-agente");
    const selDia = document.getElementById("rf-select-dia");
    const status = document.getElementById("rf-modal-status");
    const agFilter = selAgente ? selAgente.value : "all";
    const dayFilter = selDia ? selDia.value : "all";

    const nomeArquivoBase =
      agFilter === "all"
        ? "roteiro_visual_equipe_partenon"
        : `roteiro_visual_agente_${agFilter}`;

    // Tenta gerar PDF binário oficial no backend Python enviando o plano exato da sessão atual
    if (global.location.protocol !== "file:") {
      try {
        if (status) status.textContent = "Gerando PDF oficial com mapa da rota no servidor...";
        const resp = await fetch("/api/pdf/plano", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            plano,
            agent_id: agFilter === "all" ? null : parseInt(agFilter, 10),
            day: dayFilter === "all" ? null : parseInt(dayFilter, 10),
          }),
        });
        if (resp.ok) {
          const ct = resp.headers.get("Content-Type") || "";
          if (ct.includes("application/pdf")) {
            const blob = await resp.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `${nomeArquivoBase}.pdf`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1500);
            if (status) status.textContent = `Download do PDF (${nomeArquivoBase}.pdf) concluído!`;
            return;
          }
        }
      } catch (err) {
        console.warn("[RotaFácil] Backend PDF indisponível, exportando ficha visual autônoma:", err);
      }
    }

    // Fallback autônomo (funciona 100% offline / file://) — baixa arquivo HTML visual com mapa SVG e ficha A4
    const htmlDoc = buildStandaloneHtmlDocument(plano, agFilter, dayFilter);
    const blob = new Blob([htmlDoc], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${nomeArquivoBase}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);

    if (status) {
      status.textContent = `Ficha visual (${nomeArquivoBase}.html) baixada! Você também pode clicar em "Imprimir / Salvar PDF".`;
    }
  }

  function abrirVisualizacaoRotaModal(options = {}) {
    ensureModalInfra();
    const plano = getPlano();
    const dialog = document.getElementById("rf-modal-rota");
    const selAgente = document.getElementById("rf-select-agente");
    const selDia = document.getElementById("rf-select-dia");
    const status = document.getElementById("rf-modal-status");

    selAgente.innerHTML = `<option value="all">Todos os Agentes (${plano.agents.length} ACS)</option>`;
    plano.agents.forEach((ag) => {
      const opt = document.createElement("option");
      opt.value = String(ag.id);
      opt.textContent = `${ag.nome} (${ag.microarea_code || ag.microarea} • ${ag.total_visitas} vis.)`;
      selAgente.appendChild(opt);
    });

    selAgente.value =
      options.agentId === undefined || options.agentId === null
        ? "all"
        : String(options.agentId);
    selDia.value =
      options.day === undefined || options.day === null
        ? "all"
        : String(options.day);

    renderModalBody();

    if (!dialog.open) {
      dialog.showModal();
    }

    const modo = options.modo || "ver";
    if (status) {
      if (modo === "imprimir") {
        status.textContent = "Visualização da rota carregada. Abrindo diálogo de impressão A4...";
      } else if (modo === "baixar") {
        status.textContent = "Visualização da rota carregada. Iniciando download da ficha...";
      } else {
        status.textContent = `Exibindo rota calculada (${plano.total_visited} visitas • ${plano.distancia_total_km} km totais).`;
      }
    }

    if (modo === "imprimir") {
      setTimeout(() => imprimirVisualizacaoAtual(), 320);
    } else if (modo === "baixar") {
      setTimeout(() => baixarVisualizacaoAtual(), 250);
    }
  }

  // Exporta API global
  global.RotaFacilEngine = {
    UBS_PARTENON,
    DIAS_SEMANA_NOMES,
    DIA_CORES,
    AGENTE_CORES,
    MICROAREA_CENTERS,
    DEFAULT_AGENTES,
    loadSession,
    saveSession,
    resetSession,
    getFamilias,
    getAgentes,
    getPlano,
    adicionarFamilia,
    atualizarFamilia,
    removerFamilia,
    limparFamilias,
    restaurarFamiliasPadrao,
    importarCsvTexto,
    exportarCsvFamilias,
    atualizarAgente,
    getVisitasDia,
    salvarFechamentoDia,
    calcularRotasSemana,
    gerarMapaSvgRota,
    buildVisualPrintHtml,
    abrirVisualizacaoRotaModal,
    imprimirVisualizacaoAtual,
    baixarVisualizacaoAtual,
    normalizarMicroareaCode,
    escapeHtml,
  };
})(window);
