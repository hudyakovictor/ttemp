#!/bin/bash
echo "=================================================="
echo "    CB Hunter Dashboard - Full System Launcher    "
echo "=================================================="

# Stop background processes on exit
trap "echo 'Stopping all services...'; kill 0" SIGINT SIGTERM EXIT

# 1. Start Docker (Database)
echo "→ Starting Database (PostgreSQL)..."
docker compose up -d

# 2. Start Backend Server
echo "→ Starting Backend Server..."
cd server
if [ ! -d "node_modules" ]; then
    npm install
fi
npx prisma generate
npx prisma db push
npm run dev &
SERVER_PID=$!
cd ..

# 3. Start Python Worker
echo "→ Starting Python Worker..."
cd worker
if [ ! -d "venv" ]; then
    python3 -m venv venv
    source venv/bin/activate
    pip install -r requirements.txt
else
    source venv/bin/activate
fi
python3 recorder.py &
WORKER_PID=$!
cd ..

# 4. Start Frontend Client Configuration
echo "→ Starting Frontend Server..."
cd client
if [ ! -d "node_modules" ]; then
    npm install
fi
npm install hls.js # Install HLS for live preview
npm run dev -- --host 0.0.0.0 --port 5173 &
CLIENT_PID=$!
cd ..

# Wait for frontend to be ready
echo "Waiting for frontend to initialize..."
sleep 5

# 5. Expose to internet using Localtunnel
echo "→ Exposing Dashboard to the internet..."
while true; do
  npx localtunnel --port 5173
  echo "Localtunnel disconnected. Restarting in 5 seconds..."
  sleep 5
done &

# Keep script running
wait
