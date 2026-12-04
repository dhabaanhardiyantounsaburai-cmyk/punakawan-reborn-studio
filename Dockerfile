FROM node:22-slim

# Install FFmpeg for 9:16 MP4 (H.264/AAC) conversion
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

COPY . .

RUN mkdir -p public/uploads public/renders

ENV PORT=3456
EXPOSE 3456

CMD ["npm", "start"]
