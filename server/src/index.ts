import express from 'express';
import cors from 'cors';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import modelsRouter from './routes/models';
import favoritesRouter from './routes/favorites';
import blacklistRouter from './routes/blacklist';
import recordingsRouter from './routes/recordings';
import settingsRouter from './routes/settings';
import topModelsRouter from './routes/topmodels';

export const prisma = new PrismaClient();
const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Serve static recordings
const recordingsPath = '/Users/victorkhudyakov/cbdashboard/recordings';
app.use('/recordings', express.static(recordingsPath));

// Routes
app.get('/', (req, res) => {
    res.send('Model Hub Backend API is running. Main UI is at http://localhost:5173');
});

// Proxy for LIVE HLS with validation and error handling
app.get('/api/proxy/hls/:username', async (req, res) => {
    try {
        const username = req.params.username;
        
        // FIXED: Validate username to prevent injection
        if (!username || !/^[a-zA-Z0-9_-]+$/.test(username)) {
            res.status(400).json({ error: 'Invalid username format' });
            return;
        }
        
        const url = 'https://chaturbate.com/get_edge_hls_url_ajax/';
        
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        
        const resp = await fetch(url, {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/x-www-form-urlencoded', 
                'X-Requested-With': 'XMLHttpRequest' 
            },
            body: `room_slug=${encodeURIComponent(username)}&bandwidth=high`,
            signal: controller.signal
        });
        
        clearTimeout(timeout);
        
        if (!resp.ok) {
            res.status(502).json({ error: 'Upstream service error' });
            return;
        }
        
        const data = await resp.json();
        
        if (data && data.url && typeof data.url === 'string') {
            res.json({ url: data.url });
        } else {
            res.status(404).json({ error: 'Stream not found or offline' });
        }
    } catch (e: any) {
        if (e.name === 'AbortError') {
            res.status(504).json({ error: 'Request timeout' });
        } else {
            console.error('HLS proxy error:', e);
            res.status(500).json({ error: 'Internal server error' });
        }
    }
});

app.use('/api/models', modelsRouter);
app.use('/api/favorites', favoritesRouter);
app.use('/api/blacklist', blacklistRouter);
app.use('/api/recordings', recordingsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/topmodels', topModelsRouter);

app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', time: new Date() });
});

app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
