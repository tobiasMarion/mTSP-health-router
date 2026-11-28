"""Domain service bridging the SUS prototype screens with the core ACS routing solver.

This module encapsulates territory metadata (UBS Partenon, Porto Alegre),
Coelho-Savassi sentinel mapping, geographic walking metrics, and weekly GRASP
orchestration without coupling to HTTP transport or presentation formatting.
"""

from __future__ import annotations

import csv
import math
import os
import time
import unicodedata
from dataclasses import replace
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from .config import DEFAULT_CONFIG
from .models import Family, build_family_index
from .risk import classify, compute_score, service_time
from .travel_matrix import TravelMatrix
from .weekly_planner import plan_week

UBS_PARTENON_COORDS: tuple[float, float] = (-30.0612, -51.1808)
WALKING_SPEED_KMH: float = 5.0
WALKING_METERS_PER_MIN: float = (WALKING_SPEED_KMH * 1000.0) / 60.0

WEEKDAY_NAMES: dict[int, str] = {
    1: "Segunda-feira",
    2: "Terça-feira",
    3: "Quarta-feira",
    4: "Quinta-feira",
    5: "Sexta-feira",
}

DAY_COLORS_HEX: dict[int, str] = {
    1: "#2563eb",
    2: "#16a34a",
    3: "#9333ea",
    4: "#ea580c",
    5: "#dc2626",
    6: "#0d9488",
}

MICROAREA_CENTERS: dict[str, tuple[float, float]] = {
    "MA-01": (-30.0562, -51.1765),
    "MA-02": (-30.0604, -51.1748),
    "MA-03": (-30.0668, -51.1858),
    "MA-04": (-30.0642, -51.1732),
    "MA-05": (-30.0628, -51.1835),
    "MA-06": (-30.0585, -51.1882),
    "MA-07": (-30.0548, -51.1820),
    "MA-08": (-30.0685, -51.1785),
}

DEFAULT_AGENTS: list[dict[str, Any]] = [
    {
        "id": 1,
        "nome": "Juliana Ribeiro Ferreira",
        "matricula": "4821-UBS",
        "microarea": "MA-03 - Vila João Pessoa",
        "microarea_code": "MA-03",
        "horas_dia": 6.0,
        "dias_ativos": [1, 2, 3, 4, 5],
        "dias_label": "Segunda a Sexta (5 dias)",
        "ativo": True,
    },
    {
        "id": 2,
        "nome": "Carlos Eduardo Santos",
        "matricula": "4809-UBS",
        "microarea": "MA-01 - Morro da Cruz Encosta",
        "microarea_code": "MA-01",
        "horas_dia": 6.0,
        "dias_ativos": [1, 2, 3, 4, 5],
        "dias_label": "Segunda a Sexta (5 dias)",
        "ativo": True,
    },
    {
        "id": 3,
        "nome": "Maria Conceição Silva",
        "matricula": "4792-UBS",
        "microarea": "MA-02 - Partenon Central",
        "microarea_code": "MA-02",
        "horas_dia": 6.0,
        "dias_ativos": [1, 2, 3, 4, 5],
        "dias_label": "Segunda a Sexta (5 dias)",
        "ativo": True,
    },
    {
        "id": 4,
        "nome": "Roberto Albuquerque Lima",
        "matricula": "4833-UBS",
        "microarea": "MA-04 - Campo da Tuca",
        "microarea_code": "MA-04",
        "horas_dia": 6.0,
        "dias_ativos": [1, 2, 3, 4, 5],
        "dias_label": "Segunda a Sexta (5 dias)",
        "ativo": True,
    },
    {
        "id": 5,
        "nome": "Patrícia Soares Mendes",
        "matricula": "4850-UBS",
        "microarea": "MA-05 - Av. Bento Gonçalves",
        "microarea_code": "MA-05",
        "horas_dia": 6.0,
        "dias_ativos": [1, 2, 3, 4, 5],
        "dias_label": "Segunda a Sexta (5 dias)",
        "ativo": True,
    },
    {
        "id": 6,
        "nome": "Marcos Vinícius Rocha",
        "matricula": "4867-UBS",
        "microarea": "MA-06 - Santo Antônio / Caladão",
        "microarea_code": "MA-06",
        "horas_dia": 6.0,
        "dias_ativos": [1, 2, 3, 4, 5],
        "dias_label": "Segunda a Sexta (5 dias)",
        "ativo": True,
    },
]

SENTINEL_KEYS: tuple[str, ...] = (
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
)


def resolve_prototipo_dir() -> Path:
    """Locate the local ``prototipo/`` directory containing the 4 SUS screens."""
    env_override = os.environ.get("ACS_PROTOTIPO_DIR")
    if env_override:
        return Path(env_override).resolve()
    # Package lives at <repo>/acs_routing/acs_routing/route_planner_service.py
    repo_root = Path(__file__).resolve().parents[2]
    return repo_root / "prototipo"


def default_partenon_csv() -> Path:
    """Return the path to the Partenon prototype dataset CSV."""
    return resolve_prototipo_dir() / "data" / "familias_partenon_microareas_1_8.csv"


def normalize_microarea_code(raw_microarea: Any) -> str:
    """Normalize microarea labels (e.g., ``1``, ``MA-01 - Morro``) into ``MA-01``."""
    text = str(raw_microarea or "MA-01").strip().upper()
    if text.isdigit():
        return f"MA-{int(text):02d}"
    prefix = text.split(" - ")[0].strip()
    if prefix.startswith("MA-"):
        suffix = prefix[3:]
        if suffix.isdigit():
            return f"MA-{int(suffix):02d}"
        return prefix
    digits = "".join(ch for ch in prefix if ch.isdigit())
    if digits:
        return f"MA-{int(digits):02d}"
    return "MA-01"


def _strip_accents_lower(text: str) -> str:
    normalized = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in normalized if not unicodedata.combining(ch)).lower().strip()


def conditions_from_sentinels(sentinels: dict[str, Any]) -> list[str]:
    """Translate Coelho-Savassi sentinel flags into human-readable clinical tags."""
    conditions: list[str] = []
    if sentinels.get("bedridden"):
        conditions.append("Acamado")
    if sentinels.get("physical_disability"):
        conditions.append("Deficiência física")
    if sentinels.get("mental_disability"):
        conditions.append("Deficiência mental")
    if sentinels.get("poor_sanitation"):
        conditions.append("Saneamento precário")
    if sentinels.get("severe_malnutrition"):
        conditions.append("Desnutrição grave")
    if sentinels.get("drug_addiction"):
        conditions.append("Drogadição")
    if sentinels.get("unemployment"):
        conditions.append("Desemprego")
    if sentinels.get("illiteracy"):
        conditions.append("Analfabetismo")
    if sentinels.get("under_6_months"):
        conditions.append("Menor de 6 meses")
    if sentinels.get("over_70_years"):
        conditions.append("Maior de 70 anos")
    if sentinels.get("hypertension"):
        conditions.append("Hipertensão Arterial Sistêmica")
    if sentinels.get("diabetes"):
        conditions.append("Diabetes Mellitus")
    if not conditions:
        conditions.append("Acompanhamento de rotina (baixa urgência)")
    return conditions


def sentinels_from_conditions(conditions: list[str] | None) -> dict[str, bool]:
    """Map clinical condition labels from the UI to Coelho-Savassi sentinel flags."""
    sentinels = {key: False for key in SENTINEL_KEYS}
    if not conditions:
        return sentinels

    normalized_items = [_strip_accents_lower(str(item)) for item in conditions]
    joined = " | ".join(normalized_items)

    sentinels["bedridden"] = "acamad" in joined
    sentinels["physical_disability"] = "deficiencia fisica" in joined
    sentinels["mental_disability"] = "deficiencia mental" in joined
    sentinels["poor_sanitation"] = "saneamento" in joined
    sentinels["severe_malnutrition"] = "desnutricao" in joined
    sentinels["drug_addiction"] = "drogadicao" in joined or "dependencia" in joined
    sentinels["unemployment"] = "desemprego" in joined
    sentinels["illiteracy"] = "analfabetismo" in joined
    sentinels["under_6_months"] = "menor de 6 meses" in joined or "recem-nascido" in joined
    sentinels["over_70_years"] = "70 anos" in joined or "idoso" in joined
    sentinels["hypertension"] = "hipertens" in joined or "has" in normalized_items
    sentinels["diabetes"] = "diabet" in joined or "dm" in normalized_items
    return sentinels


def _fallback_coords_for_family(family_id: int, microarea: Any) -> tuple[float, float]:
    """Generate deterministic coordinates inside the family's microarea."""
    code = normalize_microarea_code(microarea)
    center_lat, center_lon = MICROAREA_CENTERS.get(code, UBS_PARTENON_COORDS)
    angle = (family_id * 137.508) * (math.pi / 180.0)
    radius = 0.0018 + ((family_id % 5) * 0.00055)
    return (
        round(center_lat + math.sin(angle) * radius, 6),
        round(center_lon + math.cos(angle) * radius * 1.15, 6),
    )


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute geodesic distance in meters between two WGS84 coordinates."""
    earth_radius_m = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * earth_radius_m * math.asin(min(1.0, math.sqrt(a)))


def format_hhmm(minutes_from_midnight: float) -> str:
    """Format minutes since midnight as ``HH:MM``."""
    total = int(round(minutes_from_midnight))
    hours = (total // 60) % 24
    minutes = total % 60
    return f"{hours:02d}:{minutes:02d}"


def load_default_families(csv_path: Path | None = None) -> list[dict[str, Any]]:
    """Load the Partenon prototype dataset into normalized family dictionaries."""
    target = csv_path or default_partenon_csv()
    if not target.exists():
        return []

    families: list[dict[str, Any]] = []
    with target.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            fid = int(row["id"])
            lat = float(row["lat"])
            lon = float(row["lon"])
            microarea = normalize_microarea_code(row.get("microarea") or f"MA-0{(fid % 6) + 1}")
            manual_priority = (row.get("manual_priority") or "normal").strip().lower()
            sentinels = {key: row.get(key) == "1" for key in SENTINEL_KEYS}
            score = compute_score(sentinels)
            risk_class = classify(score)

            families.append({
                "id": fid,
                "nome": row.get("nome") or row.get("name") or f"Família {fid}",
                "cns": row.get("cns") or f"705.{fid * 100:04d}.0000.0001",
                "endereco": row.get("endereco") or row.get("address") or f"Rua do Partenon, {fid * 20}",
                "microarea": microarea,
                "lat": lat,
                "lon": lon,
                "score": score,
                "risk_class": risk_class,
                "condicoes": conditions_from_sentinels(sentinels),
                "prioridade_maxima": manual_priority == "urgente",
                "motivo": row.get("manual_reason") or "",
                "last_visit_date": row.get("last_visit_date") or "2026-09-01",
                "sentinelas": sentinels,
            })
    return families


def _normalize_input_family(raw: dict[str, Any], fallback_id: int) -> dict[str, Any]:
    """Normalize an incoming JSON family payload from the prototype UI."""
    raw_id = raw.get("id", fallback_id)
    try:
        fid = int(raw_id)
    except (TypeError, ValueError):
        fid = fallback_id

    microarea = normalize_microarea_code(raw.get("microarea", "MA-01"))
    raw_conds = raw.get("condicoes")
    conds = list(raw_conds) if isinstance(raw_conds, list) and raw_conds else ["Acompanhamento de rotina (baixa urgência)"]

    raw_sentinels = raw.get("sentinelas")
    if isinstance(raw_sentinels, dict):
        sentinels = {key: bool(raw_sentinels.get(key, False)) for key in SENTINEL_KEYS}
    else:
        sentinels = sentinels_from_conditions(conds)

    score = compute_score(sentinels)
    risk_class = classify(score)

    raw_lat = raw.get("lat")
    raw_lon = raw.get("lon")
    if raw_lat is not None and raw_lon is not None:
        try:
            lat, lon = float(raw_lat), float(raw_lon)
        except (TypeError, ValueError):
            lat, lon = _fallback_coords_for_family(fid, microarea)
    else:
        lat, lon = _fallback_coords_for_family(fid, microarea)

    return {
        "id": fid,
        "nome": str(raw.get("nome") or raw.get("name") or f"Família {fid}"),
        "cns": str(raw.get("cns") or "700.0000.0000.0000"),
        "endereco": str(raw.get("endereco") or raw.get("address") or "Partenon, Porto Alegre"),
        "microarea": microarea,
        "lat": lat,
        "lon": lon,
        "score": score,
        "risk_class": risk_class,
        "condicoes": conds if raw_conds else conditions_from_sentinels(sentinels),
        "prioridade_maxima": bool(raw.get("prioridade_maxima", False)),
        "motivo": str(raw.get("motivo") or ""),
        "last_visit_date": str(raw.get("last_visit_date") or date.today().isoformat()),
        "sentinelas": sentinels,
    }


def plan_weekly_routes(
    default_families: list[dict[str, Any]],
    *,
    agents_per_day: int = 6,
    shift_minutes: int = 360,
    overrides_prioridades: dict[str, Any] | None = None,
    familias_novas: list[dict[str, Any]] | None = None,
    familias_completas: list[dict[str, Any]] | None = None,
    agentes_config: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Run the core GRASP + mTSP weekly planner and format output for the 4 SUS screens."""
    t0 = time.perf_counter()
    overrides = overrides_prioridades or {}

    if isinstance(familias_completas, list) and len(familias_completas) > 0:
        dados_familias = [
            _normalize_input_family(item, idx)
            for idx, item in enumerate(familias_completas, 1)
        ]
    else:
        dados_familias = [dict(item) for item in default_families]
        for extra in familias_novas or []:
            dados_familias.append(_normalize_input_family(extra, len(dados_familias) + 1))

    # Ensure unique integer IDs and apply priority overrides
    seen_ids: set[int] = set()
    next_id = max((f["id"] for f in dados_familias), default=0) + 1
    for item in dados_familias:
        if item["id"] in seen_ids:
            item["id"] = next_id
            next_id += 1
        seen_ids.add(item["id"])

        override = overrides.get(str(item["id"]))
        if isinstance(override, dict):
            item["prioridade_maxima"] = bool(override.get("prioridade_maxima", item["prioridade_maxima"]))
            item["motivo"] = str(override.get("motivo", item.get("motivo", "")))

    # Build core Family objects
    families_objects: list[Family] = []
    fam_map: dict[int, dict[str, Any]] = {}
    for item in dados_familias:
        manual_priority = "urgente" if item["prioridade_maxima"] else "normal"
        try:
            last_visit = date.fromisoformat(item["last_visit_date"])
        except (TypeError, ValueError):
            last_visit = date.today() - timedelta(days=40)

        fam = Family(
            id=item["id"],
            lat=item["lat"],
            lon=item["lon"],
            sentinels=item["sentinelas"],
            risk_class=item["risk_class"],
            fixed_day=None,
            last_visit_date=last_visit,
            manual_priority=manual_priority,
        )
        families_objects.append(fam)
        fam_map[item["id"]] = item

    active_agents_cfg = [
        a for a in (agentes_config or DEFAULT_AGENTS)
        if a.get("ativo", True) is not False
    ]
    if not active_agents_cfg:
        active_agents_cfg = [DEFAULT_AGENTS[0]]

    n_agents = max(1, min(12, int(agents_per_day or len(active_agents_cfg))))
    clamped_shift = max(60, min(720, int(shift_minutes or 360)))

    ubs = UBS_PARTENON_COORDS
    coords = [ubs] + [(f.lat, f.lon) for f in families_objects]
    matrix = TravelMatrix.from_coordinates(coords, speed_kmh=WALKING_SPEED_KMH)
    monday_date = date.today() - timedelta(days=date.today().weekday())

    config = replace(
        DEFAULT_CONFIG,
        agents_per_day=n_agents,
        shift_minutes=clamped_shift,
        n_iter=18,
        initial_date=monday_date,
    )

    if families_objects:
        family_index = build_family_index(families_objects)
        state = plan_week(families_objects, matrix, monday_date, config, family_index)
    else:
        state = None
    exec_seconds = time.perf_counter() - t0

    visited_ids: set[int] = set()
    agents_output: list[dict[str, Any]] = []
    total_week_distance_km = 0.0

    for agent_num in range(1, config.agents_per_day + 1):
        if agent_num - 1 < len(active_agents_cfg):
            agent_ref = active_agents_cfg[agent_num - 1]
        else:
            agent_ref = DEFAULT_AGENTS[(agent_num - 1) % len(DEFAULT_AGENTS)]

        routes_agent = [r for r in (state.routes if state else []) if r.agent == agent_num]
        rotas_por_dia: dict[str, dict[str, Any]] = {}
        agent_visits_total = 0
        agent_time_total = 0.0
        agent_dist_total_km = 0.0

        for day_num in range(1, 6):
            route_day = next((r for r in routes_agent if r.day == day_num), None)
            day_visits: list[dict[str, Any]] = []
            dist_sum_m = 0.0
            walk_sum_min = 0.0
            service_sum_min = 0
            clock_min = 8 * 60.0
            prev_lat, prev_lon = ubs

            if route_day:
                order = 0
                for fid in route_day.sequence:
                    if fid == 0 or fid not in fam_map:
                        continue
                    order += 1
                    f_info = fam_map[fid]
                    visited_ids.add(fid)
                    agent_visits_total += 1

                    dist_m = round(haversine_meters(prev_lat, prev_lon, f_info["lat"], f_info["lon"]))
                    walk_min = round(dist_m / WALKING_METERS_PER_MIN, 1)
                    dur_min = service_time(f_info["risk_class"], config)
                    if f_info["prioridade_maxima"]:
                        dur_min = max(30, dur_min)

                    clock_min += walk_min
                    arrival = format_hhmm(clock_min)
                    clock_min += dur_min
                    departure = format_hhmm(clock_min)

                    dist_sum_m += dist_m
                    walk_sum_min += walk_min
                    service_sum_min += dur_min
                    prev_lat, prev_lon = f_info["lat"], f_info["lon"]

                    day_visits.append({
                        "ordem": order,
                        "id": fid,
                        "nome": f_info["nome"],
                        "cns": f_info["cns"],
                        "endereco": f_info["endereco"],
                        "microarea": f_info["microarea"],
                        "lat": f_info["lat"],
                        "lon": f_info["lon"],
                        "score": f_info["score"],
                        "risk_class": f_info["risk_class"],
                        "condicoes": f_info["condicoes"],
                        "prioridade_maxima": f_info["prioridade_maxima"],
                        "motivo": f_info["motivo"],
                        "duracao_visita_min": dur_min,
                        "distancia_anterior_m": dist_m,
                        "tempo_deslocamento_min": walk_min,
                        "horario_chegada": arrival,
                        "horario_saida": departure,
                    })

            return_ubs_m = 0
            return_ubs_min = 0.0
            return_time_str = "08:00"
            if day_visits:
                return_ubs_m = round(haversine_meters(prev_lat, prev_lon, ubs[0], ubs[1]))
                return_ubs_min = round(return_ubs_m / WALKING_METERS_PER_MIN, 1)
                dist_sum_m += return_ubs_m
                walk_sum_min += return_ubs_min
                clock_min += return_ubs_min
                return_time_str = format_hhmm(clock_min)

            day_total_min = round(walk_sum_min + service_sum_min, 1)
            day_dist_km = round(dist_sum_m / 1000.0, 2)
            agent_time_total += day_total_min
            agent_dist_total_km += day_dist_km

            rotas_por_dia[str(day_num)] = {
                "dia_numero": day_num,
                "dia_nome": WEEKDAY_NAMES[day_num],
                "tempo_minutos": day_total_min,
                "tempo_deslocamento_min": round(walk_sum_min, 1),
                "tempo_atendimento_min": service_sum_min,
                "distancia_total_m": int(dist_sum_m),
                "distancia_total_km": day_dist_km,
                "retorno_ubs_m": return_ubs_m,
                "retorno_ubs_min": return_ubs_min,
                "horario_saida_ubs": "08:00",
                "horario_retorno_ubs": return_time_str,
                "total_familias": len(day_visits),
                "visitas": day_visits,
            }

        total_week_distance_km += agent_dist_total_km
        ma_label = str(agent_ref.get("microarea", f"MA-0{agent_num}"))
        ma_code = normalize_microarea_code(agent_ref.get("microarea_code") or ma_label)
        horas_dia = float(agent_ref.get("horas_dia", round(clamped_shift / 60.0, 1)))
        dias_ativos = agent_ref.get("dias_ativos") or [1, 2, 3, 4, 5]

        agents_output.append({
            "id": int(agent_ref.get("id", agent_num)),
            "nome": str(agent_ref.get("nome", f"Agente {agent_num}")),
            "matricula": str(agent_ref.get("matricula", f"ACS-{agent_num}")),
            "microarea": ma_label,
            "microarea_code": ma_code,
            "horas_dia": horas_dia,
            "dias_ativos": dias_ativos,
            "dias_label": str(agent_ref.get("dias_label", f"{len(dias_ativos)} dias/semana")),
            "total_visitas": agent_visits_total,
            "tempo_total_minutos": round(agent_time_total, 1),
            "distancia_total_km": round(agent_dist_total_km, 2),
            "horas_semana": round(horas_dia * len(dias_ativos), 1),
            "rotas_por_dia": rotas_por_dia,
        })

    pending_ids = [f.id for f in families_objects if f.id not in visited_ids]
    priorities_scheduled = sum(
        1
        for fid in visited_ids
        if fam_map[fid]["prioridade_maxima"] or fam_map[fid]["risk_class"] in ("R2", "R3")
    )

    risk_stats: dict[str, dict[str, Any]] = {}
    for risk_level in ("R1", "R2", "R3"):
        total_r = sum(1 for f in families_objects if f.risk_class == risk_level)
        visited_r = sum(1 for f in families_objects if f.risk_class == risk_level and f.id in visited_ids)
        risk_stats[risk_level] = {
            "total": total_r,
            "visited": visited_r,
            "pct": round((visited_r / total_r) * 100.0, 1) if total_r else 100.0,
        }

    monday = state.monday_date if state else date.today() - timedelta(days=date.today().weekday())
    sunday = monday + timedelta(days=6)

    return {
        "success": True,
        "solver": "acs_routing-grasp",
        "execution_seconds": round(exec_seconds, 3),
        "ubs": {"nome": "UBS Partenon (Sede)", "lat": ubs[0], "lon": ubs[1]},
        "total_families": len(families_objects),
        "total_visited": len(visited_ids),
        "total_pending": len(pending_ids),
        "pending_family_ids": pending_ids,
        "prioritarias_agendadas": priorities_scheduled,
        "distancia_total_km": round(total_week_distance_km, 2),
        "risk_stats": risk_stats,
        "agents": agents_output,
        "data_calculo": date.today().strftime("%d/%m/%Y"),
        "periodo_semana": f"{monday.strftime('%d/%m/%Y')} a {sunday.strftime('%d/%m/%Y')}",
    }


def summarize_daily_closure(payload: dict[str, Any]) -> dict[str, Any]:
    """Validate and summarize a daily ACS field check-in payload."""
    atendimentos = payload.get("atendimentos")
    if not isinstance(atendimentos, list):
        raise ValueError("O campo 'atendimentos' deve ser uma lista.")

    realizadas = 0
    ausentes = 0
    recusadas = 0
    pendentes = 0
    for item in atendimentos:
        status = str(item.get("status", "realizada")).strip().lower()
        if status == "realizada":
            realizadas += 1
        elif status == "ausente":
            ausentes += 1
        elif status == "recusada":
            recusadas += 1
        else:
            pendentes += 1

    return {
        "success": True,
        "agent_id": payload.get("agent_id"),
        "day": payload.get("day"),
        "data": payload.get("data") or date.today().isoformat(),
        "total_registrados": len(atendimentos),
        "realizadas": realizadas,
        "ausentes": ausentes,
        "recusadas": recusadas,
        "pendentes": pendentes + ausentes + recusadas,
    }
