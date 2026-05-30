.PHONY: help install-dev lint lint-python typecheck-ui format build-ui build test clean dev examples

SDK      := packages/sdk
DASH     := packages/dashboard
EXAMPLES := examples

help:
	@echo "Targets:"
	@echo "  install-dev   Editable SDK install with dev extras"
	@echo "  lint          Python ruff + dashboard typecheck"
	@echo "  lint-python   Ruff check on SDK"
	@echo "  typecheck-ui  TypeScript check on dashboard"
	@echo "  format        Ruff format SDK"
	@echo "  build-ui      Build React dashboard into SDK static/"
	@echo "  build         build-ui + python wheel/sdist"
	@echo "  test          Run pytest (SDK)"
	@echo "  clean         Remove build artifacts"
	@echo "  dev           Run example dashboard (requires prior examples setup)"
	@echo "  examples      Install example Poetry deps"

install-dev:
	pip install -e "$(SDK)[dev]"

lint: lint-python typecheck-ui

lint-python:
	ruff check "$(SDK)/langgraph_replay"

typecheck-ui:
	cd "$(DASH)" && npm ci && npx tsc --noEmit

format:
	ruff format "$(SDK)/langgraph_replay"
	ruff check --fix "$(SDK)/langgraph_replay"

build-ui:
	cd "$(DASH)" && npm ci && npm run build

build: build-ui
	cd "$(SDK)" && python -m build

test:
	cd "$(SDK)" && pytest tests -q

clean:
	rm -rf "$(SDK)/dist" "$(SDK)/build" "$(SDK)"/*.egg-info
	find "$(SDK)" -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true

examples:
	cd "$(EXAMPLES)" && poetry install

dev:
	cd "$(EXAMPLES)" && poetry run langgraph-replay dev --db chat_replay.db --graph chat_agent:build_graph
