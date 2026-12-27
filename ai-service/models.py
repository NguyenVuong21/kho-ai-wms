"""Ba mô hình dự báo nhu cầu theo ngày: Moving Average (baseline), Meta Prophet, XGBoost."""
import logging

import holidays
import numpy as np
import pandas as pd

logging.getLogger("cmdstanpy").setLevel(logging.ERROR)
logging.getLogger("prophet").setLevel(logging.ERROR)
_HOLIDAYS = holidays.country_holidays("VN", years=range(2012, 2032))
_HOLIDAY_DAYS = np.array(sorted(_HOLIDAYS.keys()), dtype="datetime64[D]")

# Mùng 1 Tết Nguyên đán (dương lịch, giờ Việt Nam UTC+7)
TET = np.array([
    "2022-02-01", "2023-01-22", "2024-02-10", "2025-01-29",
    "2026-02-17", "2027-02-06", "2028-01-26", "2029-02-13",
    "2030-02-02", "2031-01-23",
], dtype="datetime64[D]")

LAGS = (1, 7, 14, 28)
PROPHET_CAL_COLS = ("is_holiday", "days_to_holiday", "tet_season")


def _norm_index(index) -> pd.DatetimeIndex:
    """Chuẩn hóa về DatetimeIndex theo ngày (00:00, bỏ timezone)."""
    s_dt = pd.Series(pd.to_datetime(index))
    if isinstance(s_dt.dtype, pd.DatetimeTZDtype):
        s_dt = s_dt.dt.tz_localize(None)
    day_arr = s_dt.to_numpy(dtype="datetime64[D]").astype("datetime64[ns]")
    return pd.DatetimeIndex(day_arr)


def _prep_series(y: pd.Series) -> pd.Series:
    """Chuẩn hóa index, sắp xếp tăng dần, gộp trùng ngày và xử lý giá trị lỗi."""
    s = pd.Series(np.asarray(y.values, dtype=float), index=_norm_index(y.index))
    s = s.loc[s.index.notna()].sort_index()
    if len(s) == 0:
        return s
    s = s.replace([np.inf, -np.inf], np.nan).fillna(0.0)
    return s.groupby(level=0).sum()


def _prep_extra(extra: pd.DataFrame | None) -> pd.DataFrame | None:
    """Chuẩn hóa index, ép kiểu số và gộp trùng ngày cho biến ngoại sinh."""
    if extra is None:
        return None
    ex = extra.copy()
    ex.index = _norm_index(ex.index)
    ex = ex.loc[ex.index.notna()].sort_index()
    ex = ex.apply(pd.to_numeric, errors="coerce").replace([np.inf, -np.inf], np.nan).fillna(0.0)
    if len(ex) == 0:
        return ex
    return ex.groupby(level=0).last()


def _days_until(days: np.ndarray, targets: np.ndarray, fallback: int = 999) -> np.ndarray:
    """Tính số ngày tới mốc kế tiếp trong mảng targets đã sắp xếp."""
    idx = np.searchsorted(targets, days)
    safe = np.minimum(idx, len(targets) - 1)
    return np.where(idx < len(targets), (targets[safe] - days).astype(int), fallback)


def calendar_features(dates: pd.DatetimeIndex) -> pd.DataFrame:
    """Chỉ suy ra từ trục thời gian, độc lập với doanh số."""
    norm = _norm_index(dates)
    d = norm.to_numpy(dtype="datetime64[D]")
    to_holiday = _days_until(d, _HOLIDAY_DAYS)
    to_tet = _days_until(d, TET)

    # 1970-01-01 là thứ Năm (dow = 3, quy ước thứ Hai = 0)
    dow = (d.astype(np.int64) + 3) % 7
    years_start = d.astype("datetime64[Y]").astype("datetime64[D]")
    months_start = d.astype("datetime64[M]").astype("datetime64[D]")

    return pd.DataFrame({
        "days_to_tet": np.clip(to_tet, 0, 60),
        "tet_season": ((to_tet >= 0) & (to_tet <= 14)).astype(int),
        "dow": dow,
        "is_weekend": (dow >= 5).astype(int),
        "day": (d - months_start).astype(int) + 1,
        "month": (d.astype("datetime64[M]").astype(np.int64) % 12) + 1,
        "doy": (d - years_start).astype(int) + 1,
        "is_holiday": np.isin(d, _HOLIDAY_DAYS).astype(int),
        "days_to_holiday": np.clip(to_holiday, 0, 30),
    }, index=norm)


def moving_average(
    y: pd.Series,
    future: pd.DatetimeIndex,
    extra: pd.DataFrame | None = None,
) -> np.ndarray:
    """Dự báo baseline bằng trung bình trượt 7 ngày đệ quy."""
    del extra
    if len(future) == 0:
        return np.array([], dtype=float)
    s = _prep_series(y)
    if len(s) == 0:
        return np.zeros(len(future), dtype=float)
    window = list(s.values[-7:])
    out = []
    for _ in future:
        val = max(0.0, float(np.mean(window)))
        out.append(val)
        window = window[1:] + [val]
    return np.array(out, dtype=float)


def _build_prophet_frames(
    s: pd.Series,
    f_idx: pd.DatetimeIndex,
    extra: pd.DataFrame | None,
) -> tuple[pd.DataFrame, pd.DataFrame, list[str]]:
    """Tạo DataFrame train/test và danh sách regressor khác hằng số cho Prophet."""
    train = pd.DataFrame({"ds": s.index, "y": s.values})
    test = pd.DataFrame({"ds": f_idx})
    ex = _prep_extra(extra)
    ex_cols = list(ex.columns) if ex is not None else []
    for df, idx in ((train, s.index), (test, f_idx)):
        feats = calendar_features(idx)
        for col in PROPHET_CAL_COLS:
            df[col] = feats[col].values
        if ex is not None:
            aligned = ex.reindex(idx).fillna(0.0)
            for col in ex_cols:
                df[col] = aligned[col].to_numpy(dtype=float)
    all_cols = list(dict.fromkeys((*PROPHET_CAL_COLS, *ex_cols)))
    active_cols = [c for c in all_cols if train[c].nunique() > 1]
    return train, test, active_cols


def prophet(
    y: pd.Series,
    future: pd.DatetimeIndex,
    extra: pd.DataFrame | None = None,
) -> np.ndarray:
    """Dự báo bằng Meta Prophet kèm đặc trưng lịch Việt Nam và biến ngoại sinh."""
    if len(future) == 0:
        return np.array([], dtype=float)
    s = _prep_series(y)
    if len(s) == 0:
        return np.zeros(len(future), dtype=float)
    if np.allclose(s.values, s.values[0]):
        return np.full(len(future), max(0.0, float(s.values[0])), dtype=float)
    from prophet import Prophet  # pylint: disable=import-outside-toplevel

    f_idx = _norm_index(future)
    train, test, active_cols = _build_prophet_frames(s, f_idx, extra)
    model = Prophet(
        weekly_seasonality=True,
        yearly_seasonality=len(s) >= 365,
        daily_seasonality=False,
    )
    for col in active_cols:
        model.add_regressor(col)
    model.fit(train, seed=42)
    return np.clip(model.predict(test)["yhat"].values, 0, None)


def _lag_features(values: list[float]) -> dict[str, float]:
    """Tính đặc trưng độ trễ (lag) và trung bình trượt từ lịch sử giá trị."""
    row = {f"lag{k}": values[-k] for k in LAGS}
    row["mean7"] = float(np.mean(values[-7:]))
    row["mean28"] = float(np.mean(values[-28:]))
    return row


def _xgb_train_matrix(
    s: pd.Series,
    f_idx: pd.DatetimeIndex,
    extra: pd.DataFrame | None,
) -> tuple[pd.DataFrame, pd.DataFrame, np.ndarray]:
    """Tạo ma trận đặc trưng lịch + lag/rolling cho XGBoost."""
    all_idx = s.index.append(f_idx)
    cal = calendar_features(all_idx)
    ex = _prep_extra(extra)
    if ex is not None:
        ex_aligned = ex.reindex(all_idx).fillna(0.0)
        for col in ex_aligned.columns:
            cal[col] = ex_aligned[col].to_numpy(dtype=float)

    train_df = cal.iloc[:len(s)].copy()
    for k in LAGS:
        train_df[f"lag{k}"] = s.shift(k)
    train_df["mean7"] = s.shift(1).rolling(7).mean()
    train_df["mean28"] = s.shift(1).rolling(28).mean()
    return cal, train_df.iloc[28:], s.iloc[28:].values


def _xgb_rollout(
    model,
    cal_future: pd.DataFrame,
    history: list[float],
    cols: list[str],
) -> np.ndarray:
    """Dự báo đệ quy từng ngày tương lai bằng XGBoost."""
    values = list(history)
    out = []
    for cal_row in cal_future.to_dict(orient="records"):
        row = {**cal_row, **_lag_features(values)}
        val = max(0.0, float(model.predict(pd.DataFrame([row])[cols])[0]))
        out.append(val)
        values.append(val)
    return np.array(out, dtype=float)


def xgboost(
    y: pd.Series,
    future: pd.DatetimeIndex,
    extra: pd.DataFrame | None = None,
) -> np.ndarray:
    """Dự báo đệ quy theo ngày bằng XGBoost với đặc trưng lịch và lag."""
    if len(future) == 0:
        return np.array([], dtype=float)
    s = _prep_series(y)
    if len(s) <= 28:
        raise ValueError("XGBoost cần nhiều hơn 28 ngày dữ liệu")
    if np.allclose(s.values, s.values[0]):
        return np.full(len(future), max(0.0, float(s.values[0])), dtype=float)
    from xgboost import XGBRegressor  # pylint: disable=import-outside-toplevel

    f_idx = _norm_index(future)
    cal, features, target = _xgb_train_matrix(s, f_idx, extra)
    model = XGBRegressor(
        n_estimators=300, max_depth=4, learning_rate=0.03,
        subsample=0.9, random_state=42, n_jobs=2,
    )
    model.fit(features, target)
    return _xgb_rollout(model, cal.iloc[len(s):], list(s.values), list(features.columns))


MODELS = {"moving_average": moving_average, "prophet": prophet, "xgboost": xgboost}
MIN_DAYS = {"moving_average": 7, "prophet": 60, "xgboost": 90}