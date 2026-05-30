# Publishing to PyPI

PyPI renders **`packages/sdk/README.md`** (set via `readme = "README.md"` in `pyproject.toml`).  
GitHub renders the root **`README.md`**.

## Trusted publishing (recommended)

1. Create project `langgraph-replay` on https://pypi.org
2. **Publishing → Add pending publisher**
   - Owner: `devendra116`
   - Repository: `agent-replay-engine`
   - Workflow: `release.yml`
   - Environment: `pypi`
3. GitHub → **Settings → Environments** → create `pypi`

## Release

Push a **semver tag** with a `v` prefix. Only tags like `v0.1.0`, `v1.2.3`, or `v0.1.0-rc1` trigger PyPI publish.

```bash
make lint && make test && make build
git tag v0.1.0
git push origin v0.1.0
```

CI strips the `v` (`v0.1.0` → `0.1.0`), runs tests, builds the dashboard into the wheel, and publishes via OIDC.

## Local build

```bash
make build
ls packages/sdk/dist/
```

## Update doc URLs

If the GitHub repo URL changes, update links in:

- `packages/sdk/README.md`
- `packages/sdk/pyproject.toml` → `[project.urls]`
