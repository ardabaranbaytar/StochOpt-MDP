import numpy as np
from fastapi.testclient import TestClient

from api.main import app
from core.portfolio import Costs, Rule, plan_product

COSTS = Costs(order=100, holding=0.5, shortage=10, lead_time=2)


def sales(mean=8, days=120, seed=1):
    return np.random.default_rng(seed).poisson(mean, days).tolist()


def test_rule_orders_up_to_S_only_at_or_below_s():
    rule = Rule("r", 10, 50)
    assert rule.order_quantity(10) == 40
    assert rule.order_quantity(11) == 0


def test_plan_gives_a_rule_and_beats_the_rule_of_thumb_on_steady_sales():
    p = plan_product("su", sales(), COSTS)
    assert p.error is None
    assert 0 < p.s < p.S
    assert p.test_days == 36
    assert p.cost < p.simple_cost


def test_problems_are_reported_per_product():
    assert plan_product("a", sales(days=10), COSTS).error == "short"
    assert plan_product("b", [0] * 60, COSTS).error == "no_sales"
    # huge order cost on a slow seller: packs would not help, so it is still refused
    assert plan_product("c", sales(mean=3), Costs(10**6, 0.01, 10)).error == "too_large"


def test_large_sellers_are_planned_in_packs():
    small = plan_product("su", sales(), COSTS)
    bread = plan_product("ekmek", sales(mean=400), COSTS)
    assert small.pack == 1
    assert bread.error is None and bread.pack == 10
    assert bread.s % 10 == 0 and bread.S % 10 == 0
    # three days of delivery cover: the reorder point is around 1200 loaves
    assert 1200 < bread.s < bread.S < 2000
    assert bread.daily_mean > 390


def test_tempo_change_is_flagged():
    assert plan_product("d", sales(5, 84) + sales(15, 36), COSTS).tempo_changed


def test_endpoint_and_limits():
    body = {
        "products": [{"name": "su", "sales": sales()}],
        "order_cost": 100,
        "holding": 0.5,
        "shortage": 10,
        "lead_time": 2,
    }
    with TestClient(app) as client:
        ok = client.post("/api/v1/portfolio", json=body)
        assert ok.status_code == 200
        assert ok.json()["products"][0]["name"] == "su"
        too_many = dict(body, products=body["products"] * 21)
        assert client.post("/api/v1/portfolio", json=too_many).status_code == 422
        negative = dict(body, products=[{"name": "x", "sales": [-1, 2]}])
        assert client.post("/api/v1/portfolio", json=negative).status_code == 422
