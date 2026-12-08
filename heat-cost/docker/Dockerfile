FROM php:8.4-cli-bookworm

RUN apt-get update \
 && apt-get install -y --no-install-recommends git unzip libpq-dev libzip-dev curl ca-certificates \
 && docker-php-ext-install pdo_pgsql bcmath zip \
 && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
 && apt-get install -y --no-install-recommends nodejs \
 && rm -rf /var/lib/apt/lists/*

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

ARG UID=1000
ARG GID=1000
# -o: macOS users have GID 20 (staff), which already exists in the base image.
RUN groupadd -o -g ${GID} app && useradd -o -m -u ${UID} -g ${GID} app
USER app
WORKDIR /app
