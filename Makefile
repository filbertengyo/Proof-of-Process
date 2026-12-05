#   make            lint + test + build everything
#   make lint       lint all components     (lint-backend, lint-oracle, ...)
#   make test       test all components     (test-backend, ...)
#   make build      build all components    (build-backend, ...)
#   make fmt        auto-format all components
#   make docker     build Docker images via docker compose
#   make clean      remove build outputs

GO_COMPONENTS := backend oracle
COMPONENTS    := $(GO_COMPONENTS) frontend smart-contract
DIST          := dist

.DEFAULT_GOAL := all
.PHONY: all help lint test build fmt docker clean \
	$(addprefix lint-,$(COMPONENTS)) \
	$(addprefix test-,$(COMPONENTS)) \
	$(addprefix build-,$(COMPONENTS)) \
	$(addprefix fmt-,$(COMPONENTS))

all: lint test build

help:
	@sed -n 's/^#   //p' $(MAKEFILE_LIST)
	@echo
	@echo "Per-component targets: {lint,test,build,fmt}-{$(shell echo $(COMPONENTS) | tr ' ' ',')}"

lint:  $(addprefix lint-,$(COMPONENTS))
test:  $(addprefix test-,$(COMPONENTS))
build: $(addprefix build-,$(COMPONENTS))
fmt:   $(addprefix fmt-,$(COMPONENTS))

# ---- Go (backend, oracle) ---------------------------------------------------

$(addprefix lint-,$(GO_COMPONENTS)): lint-%:
	@unformatted="$$(cd $* && gofmt -l .)"; \
	if [ -n "$$unformatted" ]; then \
		echo "$*: these files need gofmt:"; echo "$$unformatted"; exit 1; \
	fi
	cd $* && go vet ./...

$(addprefix test-,$(GO_COMPONENTS)): test-%:
	cd $* && go test -race ./...

$(addprefix build-,$(GO_COMPONENTS)): build-%:
	cd $* && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o ../$(DIST)/$* .

$(addprefix fmt-,$(GO_COMPONENTS)): fmt-%:
	cd $* && gofmt -w .

# ---- Frontend ---------------------------------------------------------------

frontend/node_modules: frontend/package-lock.json
	cd frontend && npm ci
	@touch $@

lint-frontend: frontend/node_modules
	cd frontend && npx biome ci .
	cd frontend && npx tsc --noEmit

test-frontend: frontend/node_modules
	cd frontend && npm test

build-frontend: frontend/node_modules
	cd frontend && npm run build

fmt-frontend: frontend/node_modules
	cd frontend && npx biome check --write .

# ---- Smart contracts --------------------------------------------------------

lint-smart-contract:
	cd smart-contract && forge fmt --check

test-smart-contract:
	cd smart-contract && forge test -vvv

build-smart-contract:
	cd smart-contract && forge build --sizes

fmt-smart-contract:
	cd smart-contract && forge fmt

# ---- Misc -------------------------------------------------------------------

docker:
	docker compose build

clean:
	rm -rf $(DIST) frontend/dist
	cd smart-contract && forge clean
