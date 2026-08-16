# Sin dependencias: no hay npm install que hacer.
FROM node:22-alpine

WORKDIR /app
COPY package.json ./
COPY src ./src

# El modo local escribe casos.json aquí; en modo Supabase la carpeta queda vacía.
RUN mkdir -p /app/data && chown -R node:node /app
USER node

ENV NODE_ENV=production
EXPOSE 3050
CMD ["node", "src/servidor.js"]
