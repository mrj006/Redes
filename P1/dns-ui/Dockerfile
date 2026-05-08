# Build 
FROM node:20-alpine AS builder

WORKDIR /app
COPY package.json ./
RUN npm install

COPY . .

ARG VITE_API_URL=http://dns-api:8080
ENV VITE_API_URL=$VITE_API_URL

RUN npm test
RUN npm run build


FROM nginx:1.27-alpine

COPY --from=builder /app/dist /usr/share/nginx/html


RUN printf 'server {\n\
    listen 3000;\n\
    root /usr/share/nginx/html;\n\
    index index.html;\n\
    location / {\n\
        try_files $uri $uri/ /index.html;\n\
    }\n\
    # Proxy /api y /health al dns-api en runtime\n\
    location /api/ {\n\
        proxy_pass http://dns-api:8080/api/;\n\
        proxy_set_header Host $host;\n\
    }\n\
    location /health {\n\
        proxy_pass http://dns-api:8080/health;\n\
    }\n\
}\n' > /etc/nginx/conf.d/default.conf

EXPOSE 3000

CMD ["nginx", "-g", "daemon off;"]