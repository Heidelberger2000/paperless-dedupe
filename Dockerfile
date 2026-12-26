FROM node:24-alpine
LABEL org.opencontainers.image.title="Paperless Dedupe" \
      org.opencontainers.image.description="Duplikate in Paperless-ngx per Prüfsumme und OCR-Text prüfen und löschen." \
      org.opencontainers.image.source="https://github.com/Heidelberger2000/paperless-dedupe"
WORKDIR /app
COPY --chown=node:node package.json server.js paperless.js matching.js demo.js LICENSE-* ./
COPY --chown=node:node public ./public
ENV NODE_ENV=production BIND=0.0.0.0 PORT=8787
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:8787/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server.js"]
