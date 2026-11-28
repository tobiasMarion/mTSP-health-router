"""Flask Blueprint integrating the 4-screen SUS prototype frontend with acs_routing.

Serves static prototype screens (handling macOS/Linux Unicode NFC/NFD directory
names transparently) and exposes JSON/HTML/PDF API endpoints backed by the core
GRASP + mTSP weekly planner.
"""

from __future__ import annotations

import unicodedata
from pathlib import Path
from typing import Any

from flask import Blueprint, Flask, Response, abort, current_app, jsonify, request, send_from_directory

from .route_export import render_printable_sheets_html, render_routes_pdf
from .route_planner_service import (
    load_default_families,
    plan_weekly_routes,
    resolve_prototipo_dir,
    summarize_daily_closure,
)

prototype_bp = Blueprint("prototype", __name__)

_NFC_ATUALIZACAO = unicodedata.normalize("NFC", "tela_atualização")
_NFD_ATUALIZACAO = unicodedata.normalize("NFD", "tela_atualização")


def _state() -> dict[str, Any]:
    return current_app.extensions["prototype_state"]


def _prototipo_dir() -> Path:
    return Path(_state()["prototipo_dir"])


def _resolve_subdir(base_dir: Path, folder_name: str) -> Path | None:
    """Resolve a subdirectory inside ``prototipo/`` regardless of NFC/NFD normalization."""
    direct = base_dir / folder_name
    if direct.is_dir():
        return direct
    target_nfc = unicodedata.normalize("NFC", folder_name)
    if not base_dir.is_dir():
        return None
    for child in base_dir.iterdir():
        if child.is_dir() and unicodedata.normalize("NFC", child.name) == target_nfc:
            return child
    return None


def _get_default_families() -> list[dict[str, Any]]:
    state = _state()
    if state["default_families"] is None:
        csv_path = _prototipo_dir() / "data" / "familias_partenon_microareas_1_8.csv"
        state["default_families"] = load_default_families(csv_path)
    return state["default_families"]


def _get_baseline_plan() -> dict[str, Any]:
    state = _state()
    if state["baseline_plan"] is None:
        families = _get_default_families()
        state["baseline_plan"] = plan_weekly_routes(
            families,
            agents_per_day=6,
            shift_minutes=360,
        )
    return state["baseline_plan"]


def _parse_optional_int(raw: Any) -> int | None:
    if raw is None or raw == "" or str(raw).lower() == "all":
        return None
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None


def _serve_prototipo_subdir(subdir_name: str, filename: str) -> Response:
    folder = _resolve_subdir(_prototipo_dir(), subdir_name)
    if folder is None:
        abort(404)
    return send_from_directory(folder, filename)


# ---------------------------------------------------------------------------
# Static frontend routes (local 4-screen SUS prototype)
# ---------------------------------------------------------------------------

@prototype_bp.get("/tela_inicial/<path:filename>")
def serve_tela_inicial(filename: str) -> Response:
    return _serve_prototipo_subdir("tela_inicial", filename)


@prototype_bp.get("/tela_forms/<path:filename>")
def serve_tela_forms(filename: str) -> Response:
    return _serve_prototipo_subdir("tela_forms", filename)


@prototype_bp.get("/tela_agentes/<path:filename>")
def serve_tela_agentes(filename: str) -> Response:
    return _serve_prototipo_subdir("tela_agentes", filename)


@prototype_bp.get(f"/{_NFC_ATUALIZACAO}/<path:filename>")
@prototype_bp.get(f"/{_NFD_ATUALIZACAO}/<path:filename>")
def serve_tela_atualizacao(filename: str) -> Response:
    return _serve_prototipo_subdir("tela_atualização", filename)


@prototype_bp.get("/assets/<path:filename>")
def serve_assets(filename: str) -> Response:
    return _serve_prototipo_subdir("assets", filename)


@prototype_bp.get("/data/<path:filename>")
def serve_data(filename: str) -> Response:
    return _serve_prototipo_subdir("data", filename)


# ---------------------------------------------------------------------------
# Prototype REST / PDF / Print API
# ---------------------------------------------------------------------------

@prototype_bp.get("/api/status")
def api_status() -> Response:
    families = _get_default_families()
    state = _state()
    return jsonify({
        "status": "online",
        "versao": "0.1.0-flask",
        "backend": "acs_routing.web",
        "ubs": "UBS Partenon - Porto Alegre / RS",
        "familias_carregadas": len(families),
        "tem_plano_calculado": state["baseline_plan"] is not None,
    })


@prototype_bp.get("/api/familias")
def api_familias() -> Response:
    families = _get_default_families()
    return jsonify({"success": True, "total": len(families), "familias": families})


@prototype_bp.get("/api/planejamento/atual")
def api_planejamento_atual() -> Response:
    return jsonify(_get_baseline_plan())


@prototype_bp.post("/api/planejar")
def api_planejar() -> tuple[Response, int] | Response:
    payload = request.get_json(silent=True)
    if payload is None:
        return jsonify({"success": False, "error": "Payload JSON inválido ou ausente."}), 400

    try:
        agents_per_day = int(payload.get("agents_per_day", 6))
        shift_minutes = int(payload.get("shift_minutes", 360))
    except (TypeError, ValueError):
        return jsonify({"success": False, "error": "Parâmetros numéricos inválidos."}), 400

    overrides = payload.get("prioridades") or {}
    familias_novas = payload.get("familias_adicionais") or []
    familias_completas = payload.get("familias_completas")
    agentes_config = payload.get("agentes_config")

    try:
        resultado = plan_weekly_routes(
            _get_default_families(),
            agents_per_day=agents_per_day,
            shift_minutes=shift_minutes,
            overrides_prioridades=overrides,
            familias_novas=familias_novas,
            familias_completas=familias_completas,
            agentes_config=agentes_config,
        )
    except (ValueError, KeyError) as error:
        return jsonify({"success": False, "error": str(error)}), 400

    # Keep the default baseline untouched when receiving session-scoped families
    if not familias_completas:
        _state()["baseline_plan"] = resultado
    return jsonify(resultado)


@prototype_bp.post("/api/fechamento")
def api_fechamento() -> tuple[Response, int] | Response:
    payload = request.get_json(silent=True)
    if payload is None:
        return jsonify({"success": False, "error": "Payload JSON inválido ou ausente."}), 400

    try:
        summary = summarize_daily_closure(payload)
    except ValueError as error:
        return jsonify({"success": False, "error": str(error)}), 400

    return jsonify(summary)


@prototype_bp.post("/api/pdf/plano")
def api_pdf_plano() -> tuple[Response, int] | Response:
    payload = request.get_json(silent=True)
    if payload is None:
        return jsonify({"success": False, "error": "Payload JSON inválido ou ausente."}), 400

    plan = payload.get("plano")
    if not isinstance(plan, dict) or not plan.get("agents"):
        plan = _get_baseline_plan()

    agent_id = _parse_optional_int(payload.get("agent_id"))
    day_filter = _parse_optional_int(payload.get("day"))

    try:
        pdf_bytes = render_routes_pdf(plan, agent_id=agent_id, day_filter=day_filter)
    except RuntimeError as error:
        return jsonify({"success": False, "error": str(error)}), 503

    filename = f"roteiro_visual_agente_{agent_id}.pdf" if agent_id else "roteiro_visual_equipe_partenon.pdf"
    return Response(
        pdf_bytes,
        mimetype="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@prototype_bp.get("/api/exportar/pdf")
def api_exportar_pdf() -> tuple[Response, int] | Response:
    agent_id = _parse_optional_int(request.args.get("agent_id"))
    day_filter = _parse_optional_int(request.args.get("day"))

    try:
        pdf_bytes = render_routes_pdf(_get_baseline_plan(), agent_id=agent_id, day_filter=day_filter)
    except RuntimeError as error:
        return jsonify({"success": False, "error": str(error)}), 503

    filename = f"roteiro_campo_agente_{agent_id}.pdf" if agent_id else "roteiro_campo_todos_agentes_partenon.pdf"
    return Response(
        pdf_bytes,
        mimetype="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@prototype_bp.get("/api/imprimir/ficha")
def api_imprimir_ficha() -> Response:
    agent_id = _parse_optional_int(request.args.get("agent_id"))
    day_filter = _parse_optional_int(request.args.get("day"))
    html_content = render_printable_sheets_html(
        _get_baseline_plan(),
        agent_id=agent_id,
        day_filter=day_filter,
    )
    return Response(html_content, mimetype="text/html")


def has_local_prototype_ui(app: Flask) -> bool:
    """Return True when the local 4-screen SUS prototype entrypoint is present."""
    base = Path(app.extensions["prototype_state"]["prototipo_dir"])
    return (base / "tela_inicial" / "code.html").is_file()


def register_prototype_routes(app: Flask, prototipo_dir: Path | None = None) -> None:
    """Attach isolated prototype state and register the Blueprint on ``app``."""
    resolved = (prototipo_dir or resolve_prototipo_dir()).resolve()
    app.extensions["prototype_state"] = {
        "prototipo_dir": resolved,
        "default_families": None,
        "baseline_plan": None,
    }
    app.register_blueprint(prototype_bp)
