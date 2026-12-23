FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY publico ./publico
ENV NODE_ENV=production DADOS=/dados PORT=3500
RUN mkdir /dados && chown node:node /dados
USER node
VOLUME /dados
EXPOSE 3500
HEALTHCHECK --interval=30s --timeout=5s CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/saude').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "src/servidor.ts"]
