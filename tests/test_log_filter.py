import json
import logging
import logging.config

from backend.log_filter import DropQueryString

ACCESS_FORMAT = '%s - "%s %s HTTP/%s" %d'


def make_access_record(path):
    # The same fields, in the same order, as uvicorn 0.54.0's h11_impl.py
    return logging.LogRecord(
        name="uvicorn.access",
        level=logging.INFO,
        pathname="",
        lineno=0,
        msg=ACCESS_FORMAT,
        args=("1.2.3.4:5000", "GET", path, "1.1", 302),
        exc_info=None,
    )


def test_callback_line_loses_code_and_state():
    record = make_access_record("/auth/google/callback?code=x&state=y")

    kept = DropQueryString().filter(record)
    message = record.getMessage()

    assert kept is True
    assert "/auth/google/callback" in message
    assert "?" not in message
    assert "code=" not in message
    assert "state=" not in message


def test_line_without_query_is_unchanged():
    record = make_access_record("/health")
    before = record.getMessage()

    DropQueryString().filter(record)

    assert record.getMessage() == before


def test_log_config_attaches_the_filter():
    with open("backend/log_config.json", encoding="utf-8") as f:
        config = json.load(f)
    logging.config.dictConfig(config)

    filters = logging.getLogger("uvicorn.access").filters
    assert any(isinstance(f, DropQueryString) for f in filters)
