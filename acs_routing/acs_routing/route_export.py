"""Visual route map and field-sheet exporters (SVG, printable A4 HTML, and PDF).

All functions in this module are pure presentation renderers decoupled from HTTP
and storage layers, operating directly on calculated route-plan dictionaries.
"""

from __future__ import annotations

import html
import io
import math
from datetime import date
from typing import Any
from xml.sax.saxutils import escape as xml_escape

from .route_planner_service import DAY_COLORS_HEX, UBS_PARTENON_COORDS

try:
    from reportlab.graphics.shapes import Circle, Drawing, Line, Polygon, Rect, String
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.platypus import KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    REPORTLAB_AVAILABLE = True
except ImportError:
    REPORTLAB_AVAILABLE = False


def _extract_map_segments(
    agent: dict[str, Any],
    ubs_coords: tuple[float, float],
    day_filter: int | None = None,
) -> tuple[list[tuple[int, dict[str, Any], list[dict[str, Any]]]], tuple[float, float, float, float]]:
    """Collect ordered route segments and padded geographic bounds for an agent."""
    rotas = agent.get("rotas_por_dia", {})
    segments: list[tuple[int, dict[str, Any], list[dict[str, Any]]]] = []
    points: list[tuple[float, float]] = [ubs_coords]

    for day_key in sorted(rotas.keys(), key=lambda x: int(x) if str(x).isdigit() else 99):
        if day_filter is not None and str(day_key) != str(day_filter):
            continue
        day_info = rotas[day_key]
        visitas = [
            v for v in day_info.get("visitas", [])
            if v.get("lat") is not None and v.get("lon") is not None
        ]
        if not visitas:
            continue
        for visit in visitas:
            points.append((float(visit["lat"]), float(visit["lon"])))
        day_num = int(day_key) if str(day_key).isdigit() else 1
        segments.append((day_num, day_info, visitas))

    lats = [p[0] for p in points]
    lons = [p[1] for p in points]
    min_lat, max_lat = min(lats), max(lats)
    min_lon, max_lon = min(lons), max(lons)
    span_lat = max(max_lat - min_lat, 0.012)
    span_lon = max(max_lon - min_lon, 0.014)
    min_lat -= span_lat * 0.15
    max_lat += span_lat * 0.15
    min_lon -= span_lon * 0.15
    max_lon += span_lon * 0.15
    return segments, (min_lat, max_lat, min_lon, max_lon)


def _select_agents(plan: dict[str, Any], agent_id: int | None) -> list[dict[str, Any]]:
    agents = list(plan.get("agents", []))
    if agent_id is not None:
        filtered = [a for a in agents if int(a.get("id", -1)) == int(agent_id)]
        return filtered if filtered else (agents[:1] if agents else [])
    return agents


def _ubs_coords_from_plan(plan: dict[str, Any]) -> tuple[float, float]:
    ubs_info = plan.get("ubs") or {}
    return (
        float(ubs_info.get("lat", UBS_PARTENON_COORDS[0])),
        float(ubs_info.get("lon", UBS_PARTENON_COORDS[1])),
    )


def render_agent_route_svg(
    agent: dict[str, Any],
    ubs_coords: tuple[float, float] = UBS_PARTENON_COORDS,
    day_filter: int | None = None,
) -> str:
    """Render an inline vector SVG route map with directional arrows and numbered stops."""
    width, height, pad = 880, 360, 44
    segments, (min_lat, max_lat, min_lon, max_lon) = _extract_map_segments(agent, ubs_coords, day_filter)

    def proj(lat: float, lon: float) -> tuple[float, float]:
        x = pad + (lon - min_lon) / (max_lon - min_lon) * (width - 2 * pad)
        y = pad + (max_lat - lat) / (max_lat - min_lat) * (height - 2 * pad)
        return round(x, 1), round(y, 1)

    grid: list[str] = []
    for i in range(1, 6):
        gx = pad + (i / 6.0) * (width - 2 * pad)
        gy = pad + (i / 6.0) * (height - 2 * pad)
        grid.append(
            f'<line x1="{gx:.1f}" y1="{pad}" x2="{gx:.1f}" y2="{height - pad}" '
            f'stroke="#cbd5e1" stroke-width="0.7" stroke-dasharray="3,4"/>'
        )
        grid.append(
            f'<line x1="{pad}" y1="{gy:.1f}" x2="{width - pad}" y2="{gy:.1f}" '
            f'stroke="#cbd5e1" stroke-width="0.7" stroke-dasharray="3,4"/>'
        )

    markers: list[str] = []
    lines: list[str] = []
    stops: list[str] = []
    ubs_x, ubs_y = proj(ubs_coords[0], ubs_coords[1])

    for day_num, _day_info, visitas in segments:
        color_hex = DAY_COLORS_HEX.get(day_num, "#005bab")
        marker_id = f"arrow-{agent.get('id', 1)}-{day_num}"
        markers.append(
            f'<marker id="{marker_id}" viewBox="0 0 10 10" refX="8" refY="5" '
            f'markerWidth="6" markerHeight="6" orient="auto-start-reverse">'
            f'<path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="{color_hex}"/></marker>'
        )
        pts = [proj(float(v["lat"]), float(v["lon"])) for v in visitas]
        if pts:
            lines.append(
                f'<line x1="{ubs_x}" y1="{ubs_y}" x2="{pts[0][0]}" y2="{pts[0][1]}" '
                f'stroke="{color_hex}" stroke-width="2.4" marker-end="url(#{marker_id})"/>'
            )
            for i in range(len(pts) - 1):
                lines.append(
                    f'<line x1="{pts[i][0]}" y1="{pts[i][1]}" x2="{pts[i + 1][0]}" y2="{pts[i + 1][1]}" '
                    f'stroke="{color_hex}" stroke-width="2.4" marker-end="url(#{marker_id})"/>'
                )
            lines.append(
                f'<line x1="{pts[-1][0]}" y1="{pts[-1][1]}" x2="{ubs_x}" y2="{ubs_y}" '
                f'stroke="{color_hex}" stroke-width="1.6" stroke-dasharray="5,4" stroke-opacity="0.6"/>'
            )

        for idx, visit in enumerate(visitas):
            px, py = pts[idx]
            is_urgent = bool(visit.get("prioridade_maxima") or visit.get("risk_class") == "R3")
            label_num = f"D{day_num}.{idx + 1}" if day_filter is None else str(idx + 1)
            radius = 11.5 if len(label_num) > 2 else 10
            if is_urgent:
                stops.append(
                    f'<circle cx="{px}" cy="{py}" r="{radius + 3.5}" '
                    f'fill="none" stroke="#b91c1c" stroke-width="2"/>'
                )
            short_name = html.escape(" ".join(str(visit.get("nome", "")).split()[:2]))
            stops.append(
                f'<circle cx="{px}" cy="{py}" r="{radius}" fill="{color_hex}" stroke="#ffffff" stroke-width="1.8"/>'
                f'<text x="{px}" y="{py + 3.2}" text-anchor="middle" font-size="8" font-weight="700" '
                f'fill="#ffffff" font-family="Arial,sans-serif">{label_num}</text>'
                f'<text x="{px + radius + 4}" y="{py + 3}" font-size="8.5" font-weight="600" fill="#0f172a" '
                f'stroke="#ffffff" stroke-width="2.5" paint-order="stroke" font-family="Arial,sans-serif">'
                f'{short_name}</text>'
            )

    ubs_svg = (
        f'<rect x="{ubs_x - 12}" y="{ubs_y - 12}" width="24" height="24" rx="5" '
        f'fill="#002776" stroke="#ffffff" stroke-width="2"/>'
        f'<line x1="{ubs_x - 5}" y1="{ubs_y}" x2="{ubs_x + 5}" y2="{ubs_y}" stroke="#93f99d" stroke-width="2.8"/>'
        f'<line x1="{ubs_x}" y1="{ubs_y - 5}" x2="{ubs_x}" y2="{ubs_y + 5}" stroke="#93f99d" stroke-width="2.8"/>'
        f'<text x="{ubs_x}" y="{ubs_y + 22}" text-anchor="middle" font-size="9.5" font-weight="700" '
        f'fill="#002776" stroke="#ffffff" stroke-width="3" paint-order="stroke" font-family="Arial,sans-serif">'
        f'UBS PARTENON</text>'
    )

    legend_items = "".join(
        f'<span style="display:inline-flex;align-items:center;gap:5px;padding:2px 8px;'
        f'border:1px solid #cbd5e1;border-radius:4px;font-size:11px;background:#f8fafc;">'
        f'<span style="width:10px;height:3px;background:{DAY_COLORS_HEX.get(dn, "#005bab")};display:inline-block;"></span>'
        f'<strong>D{dn} ({html.escape(str(di.get("dia_nome", "")))}):</strong> '
        f'{len(vs)} vis. ({di.get("distancia_total_km", 0)} km)</span>'
        for dn, di, vs in segments
    )

    agent_name = html.escape(str(agent.get("nome", "")))
    return (
        f'<div style="margin:10px 0 14px 0;">'
        f'<svg viewBox="0 0 {width} {height}" width="100%" height="auto" role="img" '
        f'aria-label="Mapa da rota do agente" '
        f'style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;display:block;">'
        f'<defs>{"".join(markers)}</defs>'
        f'<rect x="0" y="0" width="{width}" height="{height}" fill="#f8fafc"/>'
        f'<rect x="{pad}" y="{pad}" width="{width - 2 * pad}" height="{height - 2 * pad}" '
        f'fill="#ffffff" stroke="#e2e8f0"/>'
        f'{"".join(grid)}{"".join(lines)}{"".join(stops)}{ubs_svg}'
        f'<text x="{pad + 8}" y="24" font-size="11" font-weight="700" fill="#002776" '
        f'font-family="Arial,sans-serif">Mapa Vetorial da Rota • {agent_name}</text>'
        f'</svg>'
        f'<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">{legend_items}</div>'
        f'</div>'
    )


def render_printable_sheets_html(
    plan: dict[str, Any],
    agent_id: int | None = None,
    day_filter: int | None = None,
) -> str:
    """Render a standalone printable A4 HTML document with SVG route maps and field tables."""
    agents = _select_agents(plan, agent_id)
    ubs_coords = _ubs_coords_from_plan(plan)
    periodo = str(plan.get("periodo_semana", "Semana Operacional Vigente"))
    data_geracao = str(plan.get("data_calculo", date.today().strftime("%d/%m/%Y")))

    agent_blocks: list[str] = []
    for ag in agents:
        map_svg_html = render_agent_route_svg(ag, ubs_coords, day_filter=day_filter)
        days_html: list[str] = []
        rotas_dia_map = ag.get("rotas_por_dia", {})

        for day_key in sorted(rotas_dia_map.keys(), key=lambda x: int(x) if str(x).isdigit() else 99):
            if day_filter is not None and str(day_key) != str(day_filter):
                continue
            day_info = rotas_dia_map[day_key]
            visitas = day_info.get("visitas", [])
            if not visitas:
                continue

            color_hex = DAY_COLORS_HEX.get(int(day_key) if str(day_key).isdigit() else 1, "#005bab")
            flow_parts = ["UBS 08:00"]
            for idx_v, visit in enumerate(visitas, 1):
                short_name = " ".join(str(visit.get("nome", "")).split()[:2])
                dist_prev = visit.get("distancia_anterior_m", 0)
                flow_parts.append(f"➔ ({dist_prev}m) #{idx_v} {html.escape(short_name)}")
            flow_parts.append(
                f"➔ ({day_info.get('retorno_ubs_m', 0)}m) UBS "
                f"{html.escape(str(day_info.get('horario_retorno_ubs', '')))}"
            )
            flow_text = " ".join(flow_parts)

            rows_html: list[str] = []
            for idx, visit in enumerate(visitas, 1):
                conds = ", ".join(visit.get("condicoes", [])) if isinstance(visit.get("condicoes"), list) else str(visit.get("condicoes", ""))
                prio_tag = (
                    " [URGENTE]"
                    if visit.get("prioridade_maxima")
                    else (f" [{visit.get('risk_class')}]" if visit.get("risk_class") == "R3" else "")
                )
                rows_html.append(f"""
                <tr>
                  <td style="text-align: center; font-weight: bold; width: 35px;">{idx}</td>
                  <td style="width: 75px; font-size: 11px;">
                    <strong>{html.escape(str(visit.get('horario_chegada', '-')))}</strong><br>
                    <span style="color:#666;">+{visit.get('distancia_anterior_m', 0)}m</span>
                  </td>
                  <td>
                    <strong>{html.escape(str(visit.get('nome', '')))}</strong>{html.escape(prio_tag)}<br>
                    <span style="font-size: 11px; color: #555;">CNS: {html.escape(str(visit.get('cns', '-')))}</span>
                  </td>
                  <td>
                    {html.escape(str(visit.get('endereco', '')))}<br>
                    <span style="font-size: 11px; color: #666;">{html.escape(str(visit.get('microarea', '')))}</span>
                  </td>
                  <td style="font-size: 11px;">{html.escape(conds)}</td>
                  <td style="width: 130px; font-size: 11px; line-height: 1.4;">
                    [ &nbsp; ] Realizada<br>
                    [ &nbsp; ] Ausente<br>
                    [ &nbsp; ] Recusa
                  </td>
                  <td style="width: 140px; font-size: 11px; color: #666;">
                    PA: ____ / ____<br>
                    Glicemia: ______<br>
                    Obs: ___________
                  </td>
                </tr>
                """)

            days_html.append(f"""
            <div style="margin-top: 14px; page-break-inside: avoid;">
              <div style="background: #eef2f6; padding: 6px 10px; font-weight: bold; border-left: 4px solid {color_hex}; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px;">
                <span>{html.escape(str(day_info.get('dia_nome', f'Dia {day_key}')))} ({len(visitas)} domicílios previstos)</span>
                <span style="font-size: 12px; font-weight: normal;">Distância: {day_info.get('distancia_total_km', 0)} km • Tempo est.: {round(day_info.get('tempo_minutos', 0))} min</span>
              </div>
              <div style="background: #f8fafc; padding: 5px 10px; font-size: 11px; border: 1px solid #e2e8f0; border-top: none; color: #1e293b;">
                <strong>Percurso:</strong> {flow_text}
              </div>
              <table style="width: 100%; border-collapse: collapse; margin-top: 4px; font-size: 12px;">
                <thead>
                  <tr style="background: #f8f9fa; border-bottom: 2px solid #ccc; text-align: left;">
                    <th style="padding: 6px; text-align: center;">Nº</th>
                    <th style="padding: 6px;">Horário</th>
                    <th style="padding: 6px;">Família / Responsável</th>
                    <th style="padding: 6px;">Endereço</th>
                    <th style="padding: 6px;">Condição Clínica</th>
                    <th style="padding: 6px;">Status Campo</th>
                    <th style="padding: 6px;">Anotações / Sinais</th>
                  </tr>
                </thead>
                <tbody>
                  {''.join(rows_html)}
                </tbody>
              </table>
            </div>
            """)

        ag_name = html.escape(str(ag.get("nome", "")))
        agent_blocks.append(f"""
        <div class="folha-agente" style="page-break-after: always; padding: 15px; max-width: 960px; margin: 0 auto; font-family: Arial, sans-serif; color: #222;">
          <div style="border-bottom: 2px solid #005bab; padding-bottom: 8px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center;">
            <div>
              <div style="font-size: 12px; text-transform: uppercase; color: #555; letter-spacing: 0.5px;">Sistema Único de Saúde • SUS / SMS Porto Alegre</div>
              <h1 style="font-size: 18px; margin: 2px 0; color: #002776;">FOLHA DE CAMPO & MAPA DA ROTA • UBS PARTENON</h1>
              <div style="font-size: 12px; color: #444;">Período Operacional: {html.escape(periodo)} • Data de Emissão: {html.escape(data_geracao)}</div>
            </div>
            <div style="text-align: right; border-left: 2px solid #eee; padding-left: 12px;">
              <div style="font-weight: bold; font-size: 14px; color: #005bab;">{ag_name}</div>
              <div style="font-size: 12px; color: #666;">Matrícula: {html.escape(str(ag.get('matricula', '-')))} • {html.escape(str(ag.get('microarea', '-')))}</div>
              <div style="font-size: 11px; background: #e8f4fc; padding: 2px 6px; border-radius: 3px; display: inline-block; margin-top: 3px;">
                Total: {ag.get('total_visitas', 0)} visitas • {ag.get('distancia_total_km', 0)} km
              </div>
            </div>
          </div>

          {map_svg_html}

          <div style="background: #fff8e1; border: 1px solid #ffe082; padding: 8px 12px; font-size: 11px; color: #6d4c41; border-radius: 4px; margin-bottom: 10px;">
            <strong>Orientações de Campo:</strong> Preencha os campos com caneta esferográfica durante as visitas domiciliares.
            Ao término do turno, retorne à UBS Partenon e realize o lançamento no sistema de fechamento do dia.
          </div>

          {''.join(days_html) if days_html else '<p style="padding: 20px; font-style: italic;">Nenhuma visita domiciliar agendada para este agente nesta escala.</p>'}

          <div style="margin-top: 30px; padding-top: 15px; border-top: 1px dashed #999; display: flex; justify-content: space-between; font-size: 12px; page-break-inside: avoid;">
            <div style="text-align: center; width: 45%;">
              ______________________________________________________<br>
              <strong>Assinatura do ACS ({ag_name})</strong><br>
              <span style="font-size: 10px; color: #666;">Declaro que as informações acima refletem as visitas executadas em campo.</span>
            </div>
            <div style="text-align: center; width: 45%;">
              ______________________________________________________<br>
              <strong>Visto do Enfermeiro / Coordenador da ESF</strong><br>
              <span style="font-size: 10px; color: #666;">Conferido e autorizado para digitação e fechamento no e-SUS APS.</span>
            </div>
          </div>
        </div>
        """)

    pdf_query = f"?agent_id={int(agent_id)}" if agent_id is not None else ""
    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>Ficha de Campo ACS - UBS Partenon - Impressão Oficial</title>
  <style>
    @media print {{
      body {{ margin: 0; padding: 0; background: #fff; }}
      .no-print {{ display: none !important; }}
      .folha-agente {{ page-break-after: always; padding: 0 !important; }}
      table {{ border-collapse: collapse !important; }}
      th, td {{ border: 1px solid #bbb !important; padding: 4px 6px !important; }}
    }}
    body {{ background: #f0f2f5; margin: 0; padding: 20px 0; font-family: Arial, sans-serif; }}
    table th, table td {{ border: 1px solid #ddd; padding: 6px; vertical-align: top; }}
    .no-print {{
      max-width: 960px;
      margin: 0 auto 15px auto;
      background: #002776;
      color: white;
      padding: 12px 20px;
      border-radius: 8px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      box-shadow: 0 2px 8px rgba(0,0,0,0.15);
    }}
    .btn-print {{
      background: #00a84f;
      color: white;
      border: none;
      padding: 10px 18px;
      border-radius: 6px;
      font-weight: bold;
      font-size: 14px;
      cursor: pointer;
    }}
    .btn-print:hover {{ background: #00873f; }}
  </style>
</head>
<body>
  <div class="no-print">
    <div>
      <h2 style="margin: 0; font-size: 16px;">Pronto para Impressão • Folha de Campo A4 com Mapa da Rota</h2>
      <p style="margin: 3px 0 0 0; font-size: 12px; opacity: 0.85;">Imprima em folha A4 comum ou baixe o arquivo PDF para uso dos ACS na prancheta.</p>
    </div>
    <div style="display: flex; gap: 10px; align-items: center;">
      <a href="/api/exportar/pdf{pdf_query}" download="roteiro_campo_acs_partenon.pdf" style="background: #e65100; color: white; padding: 10px 18px; border-radius: 6px; font-weight: bold; font-size: 14px; text-decoration: none;">Baixar PDF (.pdf)</a>
      <button class="btn-print" onclick="window.print()">Imprimir / Salvar PDF</button>
      <button onclick="window.close()" style="background: rgba(255,255,255,0.2); color: white; border: 1px solid rgba(255,255,255,0.4); padding: 10px 14px; border-radius: 6px; cursor: pointer;">Fechar</button>
    </div>
  </div>
  {''.join(agent_blocks)}
</body>
</html>"""


def _build_pdf_route_drawing(
    agent: dict[str, Any],
    ubs_coords: tuple[float, float],
    day_filter: int | None = None,
    width: float = 555,
    height: float = 205,
) -> Any:
    """Create a ReportLab vector Drawing depicting an agent's walking routes."""
    drawing = Drawing(width, height)
    pad = 26.0
    drawing.add(
        Rect(0, 0, width, height, fillColor=colors.HexColor("#f8fafc"), strokeColor=colors.HexColor("#cbd5e1"), strokeWidth=0.8)
    )
    drawing.add(
        Rect(pad, pad, width - 2 * pad, height - 2 * pad, fillColor=colors.white, strokeColor=colors.HexColor("#e2e8f0"), strokeWidth=0.6)
    )

    segments, (min_lat, max_lat, min_lon, max_lon) = _extract_map_segments(agent, ubs_coords, day_filter)

    def proj(lat: float, lon: float) -> tuple[float, float]:
        x = pad + (lon - min_lon) / (max_lon - min_lon) * (width - 2 * pad)
        y = pad + (lat - min_lat) / (max_lat - min_lat) * (height - 2 * pad)
        return float(x), float(y)

    for i in range(1, 5):
        gx = pad + (i / 5.0) * (width - 2 * pad)
        gy = pad + (i / 5.0) * (height - 2 * pad)
        drawing.add(Line(gx, pad, gx, height - pad, strokeColor=colors.HexColor("#e2e8f0"), strokeWidth=0.5, strokeDashArray=[2, 3]))
        drawing.add(Line(pad, gy, width - pad, gy, strokeColor=colors.HexColor("#e2e8f0"), strokeWidth=0.5, strokeDashArray=[2, 3]))

    ubs_x, ubs_y = proj(ubs_coords[0], ubs_coords[1])

    def add_arrow_segment(x1: float, y1: float, x2: float, y2: float, color_obj: Any) -> None:
        drawing.add(Line(x1, y1, x2, y2, strokeColor=color_obj, strokeWidth=1.8))
        dx, dy = x2 - x1, y2 - y1
        dist = math.hypot(dx, dy)
        if dist > 16:
            ux, uy = dx / dist, dy / dist
            mx, my = x1 + dx * 0.62, y1 + dy * 0.62
            px, py = -uy, ux
            tip = (mx + ux * 4.5, my + uy * 4.5)
            left = (mx - ux * 3.0 + px * 2.8, my - uy * 3.0 + py * 2.8)
            right = (mx - ux * 3.0 - px * 2.8, my - uy * 3.0 - py * 2.8)
            drawing.add(
                Polygon([tip[0], tip[1], left[0], left[1], right[0], right[1]], fillColor=color_obj, strokeColor=color_obj, strokeWidth=0)
            )

    for day_num, _day_info, visitas in segments:
        color_obj = colors.HexColor(DAY_COLORS_HEX.get(day_num, "#005bab"))
        pts = [proj(float(v["lat"]), float(v["lon"])) for v in visitas]
        if pts:
            add_arrow_segment(ubs_x, ubs_y, pts[0][0], pts[0][1], color_obj)
            for i in range(len(pts) - 1):
                add_arrow_segment(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], color_obj)
            drawing.add(
                Line(pts[-1][0], pts[-1][1], ubs_x, ubs_y, strokeColor=color_obj, strokeWidth=1.1, strokeDashArray=[3, 3])
            )

        for idx, visit in enumerate(visitas):
            px, py = pts[idx]
            is_urgent = bool(visit.get("prioridade_maxima") or visit.get("risk_class") == "R3")
            label_num = f"D{day_num}.{idx + 1}" if day_filter is None else str(idx + 1)
            radius = 8.0 if len(label_num) > 2 else 7.0
            if is_urgent:
                drawing.add(Circle(px, py, radius + 2.5, fillColor=None, strokeColor=colors.HexColor("#b91c1c"), strokeWidth=1.5))
            drawing.add(Circle(px, py, radius, fillColor=color_obj, strokeColor=colors.white, strokeWidth=1.2))
            drawing.add(
                String(px, py - 2.3, label_num, fontName="Helvetica-Bold", fontSize=5.8, fillColor=colors.white, textAnchor="middle")
            )
            short_name = " ".join(str(visit.get("nome", "")).split()[:2])
            drawing.add(
                String(px + radius + 2.5, py - 2.0, short_name, fontName="Helvetica", fontSize=6.2, fillColor=colors.HexColor("#0f172a"))
            )

    drawing.add(Rect(ubs_x - 8, ubs_y - 8, 16, 16, fillColor=colors.HexColor("#002776"), strokeColor=colors.white, strokeWidth=1.5))
    drawing.add(Line(ubs_x - 4, ubs_y, ubs_x + 4, ubs_y, strokeColor=colors.HexColor("#93f99d"), strokeWidth=2.0))
    drawing.add(Line(ubs_x, ubs_y - 4, ubs_x, ubs_y + 4, strokeColor=colors.HexColor("#93f99d"), strokeWidth=2.0))
    drawing.add(
        String(ubs_x, ubs_y - 16, "UBS PARTENON", fontName="Helvetica-Bold", fontSize=6.8, fillColor=colors.HexColor("#002776"), textAnchor="middle")
    )

    drawing.add(
        String(
            pad,
            height - 16,
            f"Mapa Vetorial da Rota • {agent.get('nome', '')} (Trajeto a pé 5 km/h)",
            fontName="Helvetica-Bold",
            fontSize=8,
            fillColor=colors.HexColor("#002776"),
        )
    )
    lx = pad
    for day_num, _day_info, visitas in segments:
        color_obj = colors.HexColor(DAY_COLORS_HEX.get(day_num, "#005bab"))
        drawing.add(Rect(lx, 8, 8, 5, fillColor=color_obj, strokeWidth=0))
        drawing.add(
            String(lx + 11, 8, f"D{day_num}: {len(visitas)}vis", fontName="Helvetica-Bold", fontSize=6.5, fillColor=colors.HexColor("#334155"))
        )
        lx += 75
    return drawing


def render_routes_pdf(
    plan: dict[str, Any],
    agent_id: int | None = None,
    day_filter: int | None = None,
) -> bytes:
    """Render an A4 PDF document with vector route maps and ACS clipboard tables."""
    if not REPORTLAB_AVAILABLE:
        raise RuntimeError(
            "Biblioteca ReportLab não está instalada. Instale com `pip install -e '.[web]'`."
        )

    agents = _select_agents(plan, agent_id)
    ubs_coords = _ubs_coords_from_plan(plan)

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, leftMargin=20, rightMargin=20, topMargin=20, bottomMargin=20)
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        "SUSHeaderTitle", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=11, leading=13,
        textColor=colors.HexColor("#002776"), alignment=1,
    )
    subtitle_style = ParagraphStyle(
        "SUSHeaderSub", parent=styles["Normal"], fontName="Helvetica", fontSize=8.5, leading=10,
        textColor=colors.HexColor("#333333"), alignment=1,
    )
    agent_info_style = ParagraphStyle(
        "AgentInfo", parent=styles["Normal"], fontName="Helvetica", fontSize=8.5, leading=10.5,
        textColor=colors.HexColor("#111111"),
    )
    cell_style = ParagraphStyle(
        "CellNormal", parent=styles["Normal"], fontName="Helvetica", fontSize=7.5, leading=9.5,
        textColor=colors.HexColor("#222222"),
    )
    cell_bold = ParagraphStyle(
        "CellBold", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=7.5, leading=9.5,
        textColor=colors.HexColor("#002776"),
    )
    flow_style = ParagraphStyle(
        "FlowLine", parent=styles["Normal"], fontName="Helvetica", fontSize=7.2, leading=9.2,
        textColor=colors.HexColor("#1e293b"),
    )
    notice_style = ParagraphStyle(
        "Aviso", parent=styles["Normal"], fontSize=7.2, leading=8.8, textColor=colors.HexColor("#856404"),
    )
    day_header_style = ParagraphStyle(
        "DiaHeader", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8, leading=10,
        textColor=colors.HexColor("#002776"),
    )
    sig_style = ParagraphStyle(
        "Signature", parent=styles["Normal"], fontSize=7, leading=8.5, alignment=1,
    )

    story: list[Any] = []
    for ag_idx, ag in enumerate(agents):
        ag_nome = xml_escape(str(ag.get("nome", "")))
        ag_mat = xml_escape(str(ag.get("matricula", "-")))
        ag_ma = xml_escape(str(ag.get("microarea", "-")))

        story.append(Paragraph("SISTEMA ÚNICO DE SAÚDE — SUS • PREFEITURA MUNICIPAL DE PORTO ALEGRE", title_style))
        story.append(Paragraph("SECRETARIA MUNICIPAL DE SAÚDE • UBS PARTENON", subtitle_style))
        story.append(Paragraph("<b>FICHA OFICIAL DE ROTEIRIZAÇÃO, MAPA DA ROTA E CAMPO DO ACS (mTSP / GRASP)</b>", subtitle_style))
        story.append(Spacer(1, 5))

        info_data = [
            [
                Paragraph(f"<b>Agente Comunitário:</b> {ag_nome}", agent_info_style),
                Paragraph(f"<b>Matrícula:</b> {ag_mat}", agent_info_style),
                Paragraph(f"<b>Microárea:</b> {ag_ma}", agent_info_style),
            ],
            [
                Paragraph(f"<b>Semana:</b> {xml_escape(str(plan.get('periodo_semana', 'Vigente')))}", agent_info_style),
                Paragraph(f"<b>Visitas / Distância:</b> {ag.get('total_visitas', 0)} fam. • {ag.get('distancia_total_km', 0)} km", agent_info_style),
                Paragraph(f"<b>Carga Semanal:</b> {ag.get('horas_semana', 30.0)}h", agent_info_style),
            ],
        ]
        info_table = Table(info_data, colWidths=[200, 165, 190])
        info_table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f0f4f8")),
            ("BOX", (0, 0), (-1, -1), 1, colors.HexColor("#005bab")),
            ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ("LEFTPADDING", (0, 0), (-1, -1), 5),
            ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(info_table)
        story.append(Spacer(1, 5))

        story.append(_build_pdf_route_drawing(ag, ubs_coords, day_filter=day_filter, width=555, height=205))
        story.append(Spacer(1, 5))
        story.append(Paragraph(
            "<font color='#856404'><b>Orientações de Campo:</b> Anote presenças, ausências e parâmetros com caneta durante o percurso territorial. Ao final do turno, transcreva os dados no sistema desktop da UBS para fechamento.</font>",
            notice_style,
        ))
        story.append(Spacer(1, 5))

        rotas_por_dia = ag.get("rotas_por_dia", {})
        has_any = False

        for day_key in sorted(rotas_por_dia.keys(), key=lambda x: int(x) if str(x).isdigit() else 99):
            if day_filter is not None and str(day_key) != str(day_filter):
                continue
            day_info = rotas_por_dia[day_key]
            visitas = day_info.get("visitas", [])
            if not visitas:
                continue
            has_any = True

            story.append(Paragraph(
                f"<b>{xml_escape(str(day_info.get('dia_nome', f'Dia {day_key}')))}</b> — {len(visitas)} domicílios • {day_info.get('distancia_total_km', 0)} km (Tempo est.: {round(day_info.get('tempo_minutos', 0))} min)",
                day_header_style,
            ))

            steps = ["<b>UBS (08:00)</b>"]
            for idx_p, visit in enumerate(visitas, 1):
                short_name = xml_escape(" ".join(str(visit.get("nome", "")).split()[:2]))
                steps.append(
                    f"-&gt; {visit.get('distancia_anterior_m', 0)}m -&gt; <b>#{idx_p} {short_name}</b> "
                    f"({xml_escape(str(visit.get('horario_chegada', '')))})"
                )
            steps.append(
                f"-&gt; {day_info.get('retorno_ubs_m', 0)}m -&gt; <b>UBS "
                f"({xml_escape(str(day_info.get('horario_retorno_ubs', '')))})</b>"
            )
            story.append(Paragraph(" ".join(steps), flow_style))
            story.append(Spacer(1, 2))

            table_data = [[
                Paragraph("<b>Nº</b>", cell_bold),
                Paragraph("<b>Família / Responsável / CNS</b>", cell_bold),
                Paragraph("<b>Endereço / Microárea</b>", cell_bold),
                Paragraph("<b>Condição Clínica</b>", cell_bold),
                Paragraph("<b>Status Campo</b>", cell_bold),
                Paragraph("<b>Sinais / Anotações</b>", cell_bold),
            ]]

            for idx, visit in enumerate(visitas, 1):
                prio_txt = (
                    "<br/><font color='#b71c1c'><b>[ALTA URGÊNCIA]</b></font>"
                    if visit.get("prioridade_maxima") or visit.get("risk_class") == "R3"
                    else ""
                )
                conds = (
                    ", ".join(visit.get("condicoes", []))
                    if isinstance(visit.get("condicoes"), list)
                    else str(visit.get("condicoes", ""))
                )
                table_data.append([
                    Paragraph(f"<b>{idx:02d}</b><br/><font color='#555' size='6.5'>{xml_escape(str(visit.get('horario_chegada', '')))}</font>", cell_style),
                    Paragraph(f"<b>{xml_escape(str(visit.get('nome', '')))}</b>{prio_txt}<br/><font color='#666'>CNS: {xml_escape(str(visit.get('cns', '-')))}</font>", cell_style),
                    Paragraph(f"{xml_escape(str(visit.get('endereco', '')))}<br/><font color='#666'>{xml_escape(str(visit.get('microarea', '')))}</font>", cell_style),
                    Paragraph(xml_escape(conds or "Rotina"), cell_style),
                    Paragraph("[ ] Realizada<br/>[ ] Ausente<br/>[ ] Recusa", cell_style),
                    Paragraph("PA: ___/___<br/>Glic: _____<br/>Obs: ______", cell_style),
                ])

            table = Table(table_data, colWidths=[28, 134, 142, 100, 75, 76])
            table.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e2e8f0")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 2.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
                ("LEFTPADDING", (0, 0), (-1, -1), 3.5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 3.5),
            ]))
            story.append(table)
            story.append(Spacer(1, 5))

        if not has_any:
            story.append(Paragraph("<i>Nenhuma visita domiciliar programada para este agente nesta escala.</i>", cell_style))
            story.append(Spacer(1, 8))

        story.append(Spacer(1, 8))
        sig_table = Table(
            [[
                Paragraph(
                    f"___________________________________________________<br/><b>Assinatura do ACS ({ag_nome})</b><br/>"
                    "<font color='#666'>Declaro que as informações acima foram executadas em campo.</font>",
                    sig_style,
                ),
                Paragraph(
                    "___________________________________________________<br/><b>Visto do Enfermeiro Supervisor</b><br/>"
                    "<font color='#666'>Conferido e autorizado para fechamento no sistema desktop.</font>",
                    sig_style,
                ),
            ]],
            colWidths=[275, 280],
        )
        sig_table.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 2),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ]))
        story.append(KeepTogether([sig_table]))

        if ag_idx < len(agents) - 1:
            story.append(PageBreak())

    doc.build(story)
    return buffer.getvalue()
