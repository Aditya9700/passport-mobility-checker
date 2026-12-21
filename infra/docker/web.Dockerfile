FROM node:22-alpine AS site
WORKDIR /site
COPY apps/web/index.html apps/web/style.css apps/web/app.js apps/web/policy-client.js apps/web/visa-rules.js ./
COPY apps/web/assets/*.json apps/web/assets/*.js ./assets/
COPY apps/web/assets/passports ./assets/passports
COPY apps/web/assets/flags ./assets/flags
RUN sed -i 's/<html lang="en">/<html lang="en" data-api>/' index.html && grep -q data-api index.html

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY infra/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=site /site/ /usr/share/nginx/html/
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --retries=3 \
  CMD wget -q -O - http://127.0.0.1:8080/healthz || exit 1
