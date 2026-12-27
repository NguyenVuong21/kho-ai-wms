def test_upcoming_events():
    from datetime import date
    from main import upcoming_events
    names = [e["name"] for e in upcoming_events(date(2026, 12, 26))]
    assert names == [
        "Tết Dương lịch 2027",
        "Tết Nguyên đán 2027",
        "Giỗ Tổ Hùng Vương 2027",
        "Lễ 30/4 - 1/5 2027",
    ]