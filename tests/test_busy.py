from fastapi.testclient import TestClient

from api import main

BODY = {"demand": {"type": "poisson", "mu": 8}, "cost": {"holding": 1, "shortage": 5}}


def test_turns_away_requests_when_the_queue_is_full():
    with TestClient(main.app) as client:
        main.app.state.pending = main.MAX_CONCURRENT_JOBS + main.MAX_WAITING_JOBS
        busy = client.post("/api/v1/optimize", json=BODY)
        assert busy.status_code == 429
        assert busy.headers["Retry-After"] == "30"

        main.app.state.pending = 0
        assert client.post("/api/v1/optimize", json=BODY).status_code == 200
        assert main.app.state.pending == 0
