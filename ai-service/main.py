import math
from datetime import date, timedelta
from typing import Literal

import numpy as np
import pandas as pd
from fastapi import FastAPI, Query
from pydantic import BaseModel, Field, field_validator

from models import MIN_DAYS, MODELS, TET

app = FastAPI(title="AI Service")

GIO_TO = {
    2026: date(2026, 4, 26),
    2027: date(2027, 4, 16),
    2028: date(2028, 4, 4),
    2029: date(2029, 4, 23),
    2030: date(2030, 4, 12),
}


class Req(BaseModel):
    history: list[float] = Field(min_length=7)
    days: int = Field(ge=1, le=180)
    end_date: date | None = None
    model: Literal["moving_average", "prophet", "xgboost"] = "moving_average"

    @field_validator("history")
    @classmethod
    def check_history(cls, vals: list[float]) -> list[float]:
        for v in vals:
            if not math.isfinite(v) or v < 0:
                raise ValueError("Dữ liệu lịch sử phải là số hữu hạn và >= 0")
        return vals


def upcoming_events(today: date, within: int = 150) -> list[dict]:
    """window = số ngày mua sắm trước dịp (giả định nghiệp vụ)."""
    events = [("Tết Nguyên đán", d.astype(date), 14) for d in TET]
    for year in (today.year, today.year + 1):
        events += [
            ("Tết Dương lịch", date(year, 1, 1), 7),
            ("Lễ 30/4 - 1/5", date(year, 4, 30), 7),
            ("Quốc khánh 2/9", date(year, 9, 2), 7),
        ]
        if year in GIO_TO:
            events.append(("Giỗ Tổ Hùng Vương", GIO_TO[year], 7))
    return [
        {"name": f"{n} {d.year}", "date": d.isoformat(), "window": w}
        for n, d, w in sorted(events, key=lambda e: e[1])
        if 0 < (d - today).days <= within
    ]


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/events")
def events(today: date | None = None, within: int = Query(150, ge=1, le=365)):
    return upcoming_events(today or date.today(), within=within)


@app.post("/forecast")
def forecast(r: Req):
    end = r.end_date or date.today() - timedelta(days=1)
    y = pd.Series(r.history, index=pd.date_range(end=end, periods=len(r.history)), dtype=float)
    future = pd.date_range(end + timedelta(days=1), periods=r.days)
    requested = r.model
    name = requested
    holdout = min(28, len(y) // 4)
    fallback_reason = None
    if len(y) - holdout < MIN_DAYS[name]:
        name = "moving_average"
        fallback_reason = (
            f"Cần ít nhất {MIN_DAYS[requested]} ngày huấn luyện cho {requested} "
            f"(sau khi tách {holdout} ngày kiểm chứng chỉ còn {len(y) - holdout} ngày); "
            "đã tự động chuyển sang Trung bình trượt."
        )
    fn = MODELS[name]
    if len(y) - holdout >= 7 and holdout >= 2:
        errors = y.values[-holdout:] - fn(y[:-holdout], y.index[-holdout:])
        sigma = float(np.std(errors, ddof=1))
        sigma_method = "backtest"
    else:
        sigma = float(y.tail(28).std())
        sigma_method = "fallback_std"
    if not np.isfinite(sigma):
        sigma = 0.0
    preds = [max(0.0, round(float(v), 2)) for v in fn(y, future)]
    return {
        "model": name,
        "requested_model": requested,
        "fallback_reason": fallback_reason,
        "sigma_method": sigma_method,
        "holdout_days": holdout if sigma_method == "backtest" else 0,
        "forecast": preds,
        "sigma": max(0.0, round(sigma, 4)),
    }