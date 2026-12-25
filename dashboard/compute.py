"""Solve and benchmark one request, for the report exports."""

from __future__ import annotations

from dataclasses import dataclass

from api.schemas import SimulateRequest
from core import NegativeBinomial, Poisson
from core.demand import DemandDistribution
from core.mdp_solver import MDPSolution, solve_mdp
from simulation import (
    BaseStockPolicy,
    BenchmarkEngine,
    MDPPolicy,
    PolicyReport,
    StaticEOQPolicy,
)

SOLVER_EPS = 1e-6
POLICY_LABELS = {"MDP": "MDP (s, S)", "BaseStock": "Base-Stock", "StaticEOQ": "Static EOQ"}


@dataclass(frozen=True)
class Analysis:
    request: SimulateRequest
    demand: DemandDistribution
    solution: MDPSolution
    engine: BenchmarkEngine
    reports: dict[str, PolicyReport]
    comparison: dict[str, float]


def build_demand(req: SimulateRequest) -> DemandDistribution:
    if req.demand.type == "poisson":
        return Poisson(req.demand.mu)
    return NegativeBinomial.from_mean_var(req.demand.mu, req.demand.var)


def run_analysis(req: SimulateRequest) -> Analysis:
    """Solve the MDP and benchmark it against the heuristics (x0 = 0)."""
    demand = build_demand(req)
    h, p, c, K = req.cost.holding, req.cost.shortage, req.cost.unit_order, req.cost.setup
    b = req.bounds
    sol = solve_mdp(
        demand,
        h,
        p,
        c,
        K,
        b.gamma,
        b.max_backlog,
        b.capacity,
        eps=SOLVER_EPS,
        lead_time=b.lead_time,
    )
    engine = BenchmarkEngine(
        demand,
        h,
        p,
        c,
        K,
        gamma=b.gamma,
        horizon=req.T,
        n_reps=req.replications,
        seed=req.seed,
        lead_time=b.lead_time,
    )
    reports = engine.run(
        [
            MDPPolicy(sol),
            BaseStockPolicy.from_newsvendor(demand, h, p),
            StaticEOQPolicy.from_eoq(demand, h, K, lead_time=b.lead_time),
        ]
    )
    return Analysis(req, demand, sol, engine, reports, engine.compare_with_mdp(sol, reports["MDP"]))
