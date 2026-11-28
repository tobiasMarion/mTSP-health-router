"""Integration tests for the local 4-screen SUS prototype integrated with acs_routing.web."""

import importlib.util
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


@unittest.skipUnless(importlib.util.find_spec("flask"), "install the web extra")
class PrototypeApiTests(unittest.TestCase):
    def setUp(self):
        from acs_routing.web import create_app

        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.database = Path(self.directory.name) / "app.sqlite3"
        self.app = create_app(self.database)
        self.app.testing = True
        self.client = self.app.test_client()

    def test_root_redirects_to_local_frontend_and_all_screens_load(self):
        root_resp = self.client.get("/")
        self.assertEqual(root_resp.status_code, 302)
        self.assertEqual(root_resp.location, "/tela_inicial/code.html")

        self.assertEqual(self.client.get("/painel-legado").status_code, 200)

        for path in (
            "/tela_inicial/code.html",
            "/tela_forms/code.html",
            "/tela_agentes/code.html",
            "/tela_atualiza%C3%A7%C3%A3o/code.html",       # NFC
            "/tela_atualizac%CC%A7a%CC%83o/code.html",     # NFD
            "/assets/prototipo_engine.js",
            "/data/familias_partenon_microareas_1_8.csv",
        ):
            resp = self.client.get(path)
            try:
                self.assertEqual(resp.status_code, 200, f"Failed GET {path}")
            finally:
                resp.close()

    def test_status_familias_and_baseline_plan(self):
        status = self.client.get("/api/status")
        self.assertEqual(status.status_code, 200)
        status_data = status.get_json()
        self.assertEqual(status_data["status"], "online")
        self.assertEqual(status_data["backend"], "acs_routing.web")
        self.assertEqual(status_data["familias_carregadas"], 38)

        fams = self.client.get("/api/familias")
        self.assertEqual(fams.status_code, 200)
        self.assertEqual(fams.get_json()["total"], 38)

        plan_resp = self.client.get("/api/planejamento/atual")
        self.assertEqual(plan_resp.status_code, 200)
        plan = plan_resp.get_json()
        self.assertTrue(plan["success"])
        self.assertEqual(plan["solver"], "acs_routing-grasp")
        self.assertEqual(plan["total_families"], 38)
        self.assertEqual(len(plan["agents"]), 6)
        self.assertGreater(plan["distancia_total_km"], 0)

    def test_planejar_custom_session_does_not_mutate_baseline(self):
        custom_payload = {
            "agents_per_day": 2,
            "shift_minutes": 360,
            "prioridades": {"1": {"prioridade_maxima": True, "motivo": "Gestante & Acamado <Urgente>"}},
            "familias_completas": [
                {
                    "id": 1,
                    "nome": "Maria Teste <Urgente & R3>",
                    "endereco": "Rua Barão do Amazonas, 500",
                    "microarea": "MA-01",
                    "condicoes": ["Acamado", "Maior de 70 anos"],
                    "prioridade_maxima": True,
                },
                {
                    "id": 2,
                    "nome": "João Silva",
                    "endereco": "Av. Bento Gonçalves, 2100",
                    "microarea": "MA-02",
                    "condicoes": ["Hipertensão (HAS)"],
                    "prioridade_maxima": False,
                },
                {
                    "id": 3,
                    "nome": "Ana Costa",
                    "endereco": "Rua São Miguel, 120",
                    "microarea": "MA-03",
                    "condicoes": ["Diabetes (DM)"],
                    "prioridade_maxima": False,
                },
            ],
            "agentes_config": [
                {"id": 1, "nome": "Juliana", "microarea": "MA-01", "horas_dia": 6, "ativo": True},
                {"id": 2, "nome": "Carlos", "microarea": "MA-02", "horas_dia": 6, "ativo": True},
            ],
        }
        resp = self.client.post("/api/planejar", json=custom_payload)
        self.assertEqual(resp.status_code, 200)
        plan = resp.get_json()
        self.assertTrue(plan["success"])
        self.assertEqual(plan["total_families"], 3)
        self.assertEqual(plan["total_visited"], 3)
        self.assertGreater(plan["distancia_total_km"], 0)

        # Baseline must remain intact at 38 families for new tabs/sessions
        baseline = self.client.get("/api/planejamento/atual").get_json()
        self.assertEqual(baseline["total_families"], 38)

        # PDF generation works with XML special chars (< & >) in custom session plan
        if importlib.util.find_spec("reportlab"):
            pdf_resp = self.client.post("/api/pdf/plano", json={"plano": plan, "agent_id": 1})
            self.assertEqual(pdf_resp.status_code, 200)
            self.assertIn("application/pdf", pdf_resp.content_type)
            self.assertTrue(pdf_resp.data.startswith(b"%PDF-1."))

    def test_fechamento_and_print_pdf_exports(self):
        closure = self.client.post("/api/fechamento", json={
            "agent_id": 1,
            "day": 1,
            "data": "2026-11-28",
            "atendimentos": [
                {"family_id": 1, "status": "realizada", "observacao": "OK"},
                {"family_id": 2, "status": "ausente", "observacao": "Casa fechada"},
                {"family_id": 3, "status": "recusada", "observacao": "Recusa"},
            ],
        })
        self.assertEqual(closure.status_code, 200)
        data = closure.get_json()
        self.assertTrue(data["success"])
        self.assertEqual(data["realizadas"], 1)
        self.assertEqual(data["ausentes"], 1)
        self.assertEqual(data["recusadas"], 1)
        self.assertEqual(data["pendentes"], 2)

        bad_closure = self.client.post("/api/fechamento", json={"atendimentos": "invalid"})
        self.assertEqual(bad_closure.status_code, 400)

        sheet = self.client.get("/api/imprimir/ficha?agent_id=1")
        self.assertEqual(sheet.status_code, 200)
        self.assertIn(b"<svg", sheet.data)
        self.assertIn(b"UBS PARTENON", sheet.data)

        if importlib.util.find_spec("reportlab"):
            head_pdf = self.client.head("/api/exportar/pdf?agent_id=1")
            self.assertEqual(head_pdf.status_code, 200)
            self.assertIn("application/pdf", head_pdf.content_type)

            get_pdf = self.client.get("/api/exportar/pdf?agent_id=1")
            self.assertEqual(get_pdf.status_code, 200)
            self.assertTrue(get_pdf.data.startswith(b"%PDF-1."))

    def test_api_requires_auth_when_password_is_configured(self):
        from acs_routing.web import create_app

        with patch.dict(os.environ, {"ACS_WEB_PASSWORD": "secret", "ACS_WEB_SECRET_KEY": "key"}):
            protected = create_app(Path(self.directory.name) / "protected.sqlite3")
        protected.testing = True
        client = protected.test_client()
        resp = client.get("/api/status")
        self.assertEqual(resp.status_code, 401)
        self.assertFalse(resp.get_json()["success"])


if __name__ == "__main__":
    unittest.main()
