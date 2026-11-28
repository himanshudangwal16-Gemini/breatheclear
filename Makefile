.PHONY: dev test lint build smoke

dev:
	uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

test:
	pytest --cov=app --cov-report=term-missing -v
	npm test

lint:
	ruff check app tests scripts
	npm run lint

build:
	npm run build
	docker build -t breatheclear:local .

smoke:
	python3 scripts/smoke_test.py --url $${DEPLOY_URL:-http://127.0.0.1:8000}
