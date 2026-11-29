"""Especificação OpenAPI de /health: sem rede, sem banco e sem chamar rota real."""
from src.backend.main import app


def test_health_openapi_documents_200_and_503_contract():
    schema = app.openapi()
    paths = schema.get("paths", {})
    assert "/health" in paths

    health_get = paths["/health"].get("get")
    assert health_get is not None

    responses = health_get.get("responses", {})
    assert "200" in responses
    assert "503" in responses

    response_503 = responses["503"]
    json_content = response_503.get("content", {}).get("application/json")
    assert json_content is not None

    expected_example = {
        "status": "unhealthy",
        "database": "down",
        "error": "DB_UNAVAILABLE",
    }
    assert json_content.get("example") == expected_example

    body_schema = json_content.get("schema", {})
    assert body_schema.get("type") == "object"
    assert set(body_schema.get("required", [])) == {"status", "database", "error"}
    assert body_schema.get("additionalProperties") is False

    properties = body_schema.get("properties", {})
    assert properties["status"] == {"type": "string", "enum": ["unhealthy"]}
    assert properties["database"] == {"type": "string", "enum": ["down"]}
    assert properties["error"] == {"type": "string", "enum": ["DB_UNAVAILABLE"]}
