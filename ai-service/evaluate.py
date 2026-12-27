"""So sánh mô hình theo Time-based Split.
    python evaluate.py train.csv --store 1 --items 1 2 3 4 5
train.csv có cột date,store,item,sales. 90 ngày cuối là tập kiểm thử, gồm 3 cửa sổ x 30 ngày.
Chạy trên dữ liệu gốc và dữ liệu có khuyến mãi mô phỏng (tham số chỉ ước lượng trên Train).
"""
import argparse

import numpy as np
import pandas as pd

from metrics import scores
from models import MODELS

TEST_DAYS, WINDOW = 90, 30


def promo_calendar(idx: pd.DatetimeIndex) -> pd.DataFrame:
    flag = (idx.month.isin([3, 6, 9, 12]) & (idx.day <= 7)).astype(int)  # chu kỳ chiến dịch định sẵn
    return pd.DataFrame({"is_promo": flag, "discount": flag * 0.2}, index=idx)


def evaluate(y: pd.Series, extra):
    preds = {name: [] for name in MODELS}
    start = len(y) - TEST_DAYS
    for s in range(start, len(y), WINDOW):
        for name, fn in MODELS.items():
            preds[name].extend(fn(y[:s], y.index[s:s + WINDOW], extra))
    return {name: scores(y[start:], p) for name, p in preds.items()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("csv")
    ap.add_argument("--store", type=int, default=1)
    ap.add_argument("--items", type=int, nargs="+", default=[1, 2, 3, 4, 5])
    ap.add_argument("--out", default="ket_qua.csv")
    args = ap.parse_args()
    data = pd.read_csv(args.csv, parse_dates=["date"])
    rows = []
    for item in args.items:
        d = data[(data.store == args.store) & (data["item"] == item)].set_index("date").sales
        if d.empty:
            raise SystemExit(f"Không có dữ liệu store={args.store} item={item}")
        y = d.asfreq("D", fill_value=0).astype(float)
        promo = promo_calendar(y.index)
        uplift = 0.5 * y[:-TEST_DAYS].std()  # chỉ dùng Train
        for label, series, extra in (("goc", y, None), ("co_khuyen_mai", y + uplift * promo.is_promo, promo)):
            for model, m in evaluate(series, extra).items():
                rows.append({"du_lieu": label, "item": item, "mo_hinh": model, **m})
        print(f"xong item {item}")
    res = pd.DataFrame(rows)
    res.to_csv(args.out, index=False)
    print(res.groupby(["du_lieu", "mo_hinh"])[["MAE", "RMSE", "WMAPE", "sMAPE"]].mean().round(2))


if __name__ == "__main__":
    main()
