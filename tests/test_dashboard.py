from api.schemas import SimulateRequest
from dashboard.compute import run_analysis

REQ = SimulateRequest.model_validate(
    {
        "demand": {"type": "poisson", "mu": 8},
        "cost": {"holding": 1, "shortage": 5, "unit_order": 1, "setup": 30},
        "bounds": {"max_backlog": 40, "capacity": 80},
        "T": 365,
        "replications": 30,
        "seed": 5,
    }
)


def test_analysis_compares_three_policies():
    analysis = run_analysis(REQ)
    assert analysis.solution.is_s_S_optimal
    assert list(analysis.reports) == ["MDP", "BaseStock", "StaticEOQ"]
