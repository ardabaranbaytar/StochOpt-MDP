"""Order rules for several products from their daily sales histories.

For each product the demand is fitted and the (s, S) rule solved on the whole history. To show
what the rule would have saved, it is learned again on the first 70% of the days only and replayed
on the remaining 30% next to a plain rule of thumb.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass, replace

import numpy as np

from simulation.environment import InventoryEnvironment, SimulationResult

from .demand import DemandDistribution, NegativeBinomial, Poisson
from .forecasting import fit_demand_distribution
from .mdp_solver import solve_mdp

MIN_DAYS = 30
TRAIN_SHARE = 0.7
MAX_LEVEL = 600  # cap on B and C, keeps one product to a few seconds on a small server
GAMMA = 0.98
EPS = 1e-3
PACK_SIZES = (1, 10, 100, 1000)  # large sellers are planned in packs of this many units
MIN_PACKS_PER_DAY = 2  # below this, rounding to packs would distort the sales too much
SIMPLE_SAFETY_DAYS = 3
SIMPLE_ORDER_DAYS = 14
TEMPO_CHANGE = 0.25


@dataclass(frozen=True)
class Costs:
    order: float  # fixed cost per order
    holding: float  # per unit per day
    shortage: float  # per unit short per day
    lead_time: int = 0


@dataclass(frozen=True)
class Rule:
    name: str
    s: int
    S: int

    def order_quantity(self, position: int) -> int:
        return self.S - position if position <= self.s else 0


@dataclass(frozen=True)
class ProductPlan:
    name: str
    error: str | None = None  # "short" | "no_sales" | "too_large"
    s: int | None = None
    S: int | None = None
    daily_mean: float = 0.0
    cost: float = 0.0  # replayed on the held-out days
    simple_cost: float = 0.0
    stockout_days: int = 0
    simple_stockout_days: int = 0
    test_days: int = 0
    tempo_changed: bool = False
    pack: int = 1  # s and S are multiples of this many units


class _TooLarge(Exception):
    pass


def _demand(sales: Sequence[int]) -> DemandDistribution:
    fit = fit_demand_distribution(sales)
    if fit.distribution_type == "poisson":
        return Poisson(fit.mu)
    return NegativeBinomial(fit.mu, fit.parameters["r"])


def _solve(demand: DemandDistribution, costs: Costs) -> Rule:
    periods = costs.lead_time + 1
    cover = demand.mean * periods + 5 * math.sqrt(demand.var * periods)
    batch = math.sqrt(2 * costs.order * demand.mean / costs.holding)
    low = math.ceil(cover) + 10
    high = math.ceil(cover + 2 * batch) + 10
    if max(low, high) > MAX_LEVEL:
        raise _TooLarge
    sol = solve_mdp(
        demand,
        holding=costs.holding,
        shortage=costs.shortage,
        order_cost=0.0,
        fixed_cost=costs.order,
        gamma=GAMMA,
        B=low,
        C=high,
        eps=EPS,
        max_iter=2_000,
        lead_time=costs.lead_time,
    )
    if sol.s is None or sol.S is None:
        # ordering never pays off with these costs
        return Rule("never", -(10**9), 0)
    return Rule("optimal", sol.s, sol.S)


def _replay(
    rule: Rule, demand: DemandDistribution, costs: Costs, days: np.ndarray, start: int
) -> SimulationResult:
    env = InventoryEnvironment(
        demand,
        costs.holding,
        costs.shortage,
        fixed_cost=costs.order,
        lead_time=costs.lead_time,
        initial_inventory=start,
    )
    return env.run(rule, len(days), demands=days)


def plan_product(name: str, sales: Sequence[int], costs: Costs) -> ProductPlan:
    """Plan in single units; if the levels do not fit, plan again in larger packs."""
    units = np.asarray(sales, dtype=np.int64)
    for pack in PACK_SIZES:
        if pack > 1 and units.mean() / pack < MIN_PACKS_PER_DAY:
            break
        per_pack = replace(costs, holding=costs.holding * pack, shortage=costs.shortage * pack)
        plan = _plan_packs(name, np.rint(units / pack).astype(np.int64), per_pack)
        if plan.error == "too_large":
            continue
        if plan.error:
            return plan
        return replace(
            plan,
            s=None if plan.s is None else plan.s * pack,
            S=None if plan.S is None else plan.S * pack,
            daily_mean=float(units.mean()),
            pack=pack,
        )
    return ProductPlan(name, error="too_large")


def _plan_packs(name: str, x: np.ndarray, costs: Costs) -> ProductPlan:
    if x.size < MIN_DAYS:
        return ProductPlan(name, error="short")
    cut = int(x.size * TRAIN_SHARE)
    train, test = x[:cut], x[cut:]
    if train.sum() == 0:
        return ProductPlan(name, error="no_sales")

    try:
        train_demand = _demand(train.tolist())
        learned = _solve(train_demand, costs)
        final = _solve(_demand(x.tolist()), costs)
    except _TooLarge:
        return ProductPlan(name, error="too_large")

    mean = float(train.mean())
    point = math.ceil(mean * (costs.lead_time + SIMPLE_SAFETY_DAYS))
    simple = Rule("simple", point, point + max(1, round(mean * SIMPLE_ORDER_DAYS)))
    start = round(mean * SIMPLE_ORDER_DAYS)  # the same opening stock for both rules
    ours = _replay(learned, train_demand, costs, test, start)
    theirs = _replay(simple, train_demand, costs, test, start)

    return ProductPlan(
        name=name,
        s=None if final.name == "never" else final.s,
        S=None if final.name == "never" else final.S,
        daily_mean=float(x.mean()),
        cost=ours.total_cost,
        simple_cost=theirs.total_cost,
        stockout_days=int((ours.unmet > 0).sum()),
        simple_stockout_days=int((theirs.unmet > 0).sum()),
        test_days=int(test.size),
        tempo_changed=bool(abs(test.mean() - mean) > TEMPO_CHANGE * mean),
    )
