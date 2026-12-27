import numpy as np


def scores(actual, pred) -> dict:
    a, p = np.asarray(actual, float), np.asarray(pred, float)
    err = np.abs(a - p)
    den = np.abs(a) + np.abs(p)
    return {
        "MAE": float(err.mean()),
        "RMSE": float(np.sqrt(((a - p) ** 2).mean())),
        "WMAPE": float(err.sum() / a.sum() * 100) if a.sum() else float("nan"),
        "sMAPE": float(np.mean(np.divide(2 * err, den, out=np.zeros_like(err), where=den != 0)) * 100),
    }
