FROM node:20-slim
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY api-server.js notify.js ./
EXPOSE 3001
CMD ["node", "api-server.js"]
