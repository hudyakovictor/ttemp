import { Router } from 'express';
import { prisma } from '../index';

const router = Router();

// Get all favorites
router.get('/', async (req, res) => {
    try {
        const favorites = await prisma.favorite.findMany({
            include: {
                model: {
                    include: {
                        topModels: true,
                        recordingJobs: {
                            take: 1,
                            orderBy: { createdAt: 'desc' }
                        }
                    }
                },
            },
            orderBy: { createdAt: 'desc' }
        });
        
        // Apply same filters as models endpoint
        const blockedTags = [
            'ebony', 'black', 'african', 'afro', 'darkskin', 'brownskin', 'blackgirl', 'blackwoman',
            'latina', 'latin', 'hispanic', 'latino', 'mexican', 'colombian', 'brazilian', 'venezuelan',
            'asian', 'chinese', 'japanese', 'korean', 'thai', 'vietnamese', 'filipina', 'indian', 'pinay'
        ];
        
        const filtered = favorites.filter(f => {
            const model = f.model;
            // Check tags
            const modelTags = (model.tags || []).map(t => t.toLowerCase());
            if (modelTags.some(t => blockedTags.includes(t))) return false;
            // Check age
            if (model.age && model.age > 25) return false;
            // Check location for blocked regions
            const location = (model.location || '').toLowerCase();
            const blockedLocations = ['latin america', 'south america', 'latam', 'africa', 'nigeria', 'ghana', 'kenya', 'ethiopia'];
            if (blockedLocations.some(loc => location.includes(loc))) return false;
            return true;
        });
        
        // Map to add computed fields
        const mapped = filtered.map(f => ({
            ...f,
            model: {
                ...f.model,
                isFavorite: true,
                isTopModel: f.model.topModels.length > 0,
                autoRecord: f.autoRecord,
                lastRecordingStatus: f.model.recordingJobs[0]?.status || null,
            }
        }));
        
        res.json(mapped);
    } catch (error) {
        console.error('Favorites error:', error);
        res.status(500).json({ error: 'Failed to fetch favorites' });
    }
});

// Add a model to favorites
router.post('/', async (req, res) => {
    const { modelId, username, autoRecord } = req.body;
    let targetModelId = modelId;

    try {
        if (username && !targetModelId) {
            // FIXED: Check if model exists first
            let model = await prisma.model.findUnique({
                where: { username: String(username).trim().toLowerCase() }
            });
            if (!model) {
                // Create model if doesn't exist
                model = await prisma.model.create({
                    data: { 
                        username: String(username).trim().toLowerCase(),
                        gender: 'f' // Default gender
                    }
                });
            }
            targetModelId = model.id;
        }

        if (!targetModelId) return res.status(400).json({ error: 'modelId or username is required' });

        // FIXED: Verify model exists before adding to favorites
        const modelExists = await prisma.model.findUnique({
            where: { id: targetModelId }
        });
        if (!modelExists) {
            return res.status(404).json({ error: 'Model not found' });
        }

        const favorite = await prisma.favorite.upsert({
            where: { modelId: targetModelId },
            update: { autoRecord: autoRecord ?? false },
            create: {
                modelId: targetModelId,
                autoRecord: autoRecord ?? false
            }
        });
        res.json(favorite);
    } catch (error) {
        console.error('Add favorite error:', error);
        res.status(500).json({ error: 'Failed to add to favorites' });
    }
});

// Remove from favorites
router.delete('/:modelId', async (req, res) => {
    const { modelId } = req.params;
    try {
        await prisma.favorite.delete({
            where: { modelId }
        });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed to remove favorite' });
    }
});

export default router;
