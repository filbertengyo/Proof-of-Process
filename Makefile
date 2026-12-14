#   make            lint + test + build everything
#   make lint       lint all components     (lint-oracle, lint-frontend, ...)
#   make test       test all components     (test-frontend, ...)
#   make build      build all components    (build-frontend, ...)
#   make fmt        auto-format all components
#   make up         start the stack: chain, then contracts, then the rest
#   make contracts  redeploy contracts to the running chain, then apply .env (no rebuild)
#   make restart    apply .env changes to the running stack, without rebuilding
#   make down       stop the stack
#   make chain      start only the dev chain
#   make account    create and fund a dev-chain key for the Canvas (ADDRESS=0x.. funds an existing one, ETH=10)
#   make docker     build Docker images via docker compose
#   make clean      remove build outputs

GO_COMPONENTS := oracle
COMPONENTS    := $(GO_COMPONENTS) frontend smart-contract
DIST          := dist

.DEFAULT_GOAL := all
.PHONY: all help lint test build fmt up contracts restart down chain account docker clean \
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

# ---- Go (oracles) -----------------------------------------------------------

$(addprefix lint-,$(GO_COMPONENTS)): lint-%:
	@unformatted="$$(cd $* && gofmt -l .)"; \
	if [ -n "$$unformatted" ]; then \
		echo "$*: these files need gofmt:"; echo "$$unformatted"; exit 1; \
	fi
	cd $* && go vet ./...

$(addprefix test-,$(GO_COMPONENTS)): test-%:
	cd $* && go test -race ./...

$(addprefix build-,$(GO_COMPONENTS)): build-%:
	cd $* && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o $(CURDIR)/$(DIST)/$* .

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

# ---- Stack ------------------------------------------------------------------
# Every service reads the root .env. The contract addresses in it come from the
# chain, so the chain starts first, the contracts are deployed and written to
# .env, and only then do the services that read them start.

COMPOSE := docker compose
# For the frontend dev container, which runs as the calling user.
export UID := $(shell id -u)
export GID := $(shell id -g)

.env:
	cp .env.example $@
	@echo "created .env from .env.example"

up: .env
	$(COMPOSE) up -d chain
	python3 scripts/apply_contract.py
	$(COMPOSE) up -d --build

contracts: .env
	python3 scripts/apply_contract.py
	$(COMPOSE) up -d

restart: .env
	$(COMPOSE) up -d

down:
	$(COMPOSE) down

chain: .env
	$(COMPOSE) up -d chain

# Funds a key from geth's unlocked --dev account; see scripts/dev_account.sh.
account:
	@ETH="$(ETH)" scripts/dev_account.sh $(ADDRESS)

# ---- Misc -------------------------------------------------------------------

docker: .env
	$(COMPOSE) build

clean:
	rm -rf $(DIST) frontend/dist
	cd smart-contract && forge clean
