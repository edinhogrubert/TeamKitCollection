"""Testes unitários de contrato da paginação e validação de GET /v1/camisas (RF-14)."""
from datetime import datetime, timezone
from fastapi.testclient import TestClient

from src.backend.camisas import CamisaItem, CamisaListResponse
import src.backend.main as main_module

client = TestClient(main_module.app)


def test_get_camisas_paginacao_defaults_e_parametros(monkeypatch) -> None:
    captured: dict = {}

    def fake_listar(**kwargs):
        captured.update(kwargs)
        return CamisaListResponse(
            items=[
                CamisaItem(
                    id=1,
                    equipe="Clube Teste",
                    temporada="2026",
                    modelo="Titular",
                    conservacao="nova",
                    created_at=datetime(2026, 1, 1, tzinfo=timezone.utc),
                    tem_foto=False,
                )
            ],
            total=25,
            limit=kwargs["limit"],
            offset=kwargs["offset"],
        )

    monkeypatch.setattr(main_module, "listar_camisas", fake_listar)

    resp_default = client.get("/v1/camisas")
    assert resp_default.status_code == 200
    assert captured["limit"] == 100
    assert captured["offset"] == 0
    assert resp_default.json()["total"] == 25
    assert resp_default.json()["limit"] == 100
    assert resp_default.json()["offset"] == 0

    resp_page = client.get("/v1/camisas?limit=20&offset=40&ordem=equipe_az")
    assert resp_page.status_code == 200
    assert captured["limit"] == 20
    assert captured["offset"] == 40
    assert captured["ordem"] == "equipe_az"


def test_get_camisas_paginacao_rejeita_limites_invalidos() -> None:
    for query in (
        "limit=0",
        "limit=-1",
        "limit=101",
        "limit=abc",
        "offset=-1",
        "offset=xyz",
    ):
        resp = client.get(f"/v1/camisas?{query}")
        assert resp.status_code == 422
        assert "detail" in resp.json()


def test_get_camisas_paginacao_503_sem_vazar_segredo(monkeypatch) -> None:
    secret = "segredo-interno-paginacao-nunca-expor"

    def fail_listar(**_kwargs):
        raise RuntimeError(f"postgresql://app:{secret}@postgres:5432/tkc")

    monkeypatch.setattr(main_module, "listar_camisas", fail_listar)

    resp = client.get("/v1/camisas?limit=20&offset=0")
    assert resp.status_code == 503
    assert resp.json() == {
        "error": "DB_UNAVAILABLE",
        "message": "Banco de dados indisponível",
    }
    assert secret not in resp.text
