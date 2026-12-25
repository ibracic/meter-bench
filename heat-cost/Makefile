DC = docker compose
EXEC = $(DC) exec -T app

.PHONY: up down setup test check fresh shell

up: ## Build, install, migrate, seed and start the app on http://localhost:8000
	env UID=$$(id -u) GID=$$(id -g) $(DC) up -d --build
	$(EXEC) composer install --no-interaction
	$(EXEC) npm ci
	$(EXEC) npm run build
	$(EXEC) sh -c '[ -f .env ] || cp .env.example .env'
	$(EXEC) php artisan key:generate --force
	$(EXEC) php artisan migrate:fresh --seed --force
	@echo "App running on http://localhost:$${APP_PORT:-8000}"

down:
	$(DC) down -v

fresh: ## Reset database with seed data
	$(EXEC) php artisan migrate:fresh --seed --force

test: ## Run the PHP test suite
	$(EXEC) php artisan test

check: ## Lint, type-check, build and test
	$(EXEC) vendor/bin/pint --test
	$(EXEC) npm run typecheck
	$(EXEC) npm run build
	$(EXEC) php artisan test

shell:
	$(DC) exec app bash
