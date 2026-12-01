FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN useradd --create-home --uid 1000 appuser

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ backend/
COPY start.sh .

ARG GIT_SHA
ENV GIT_SHA=$GIT_SHA

USER appuser

EXPOSE 8000

CMD ["sh", "start.sh"]
