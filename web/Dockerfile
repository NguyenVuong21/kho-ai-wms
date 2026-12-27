FROM node:22-slim
WORKDIR /app
COPY . .
ARG API_URL=http://backend:5000
ENV API_URL=$API_URL
RUN npm install && npm run build
CMD ["npm","start"]
