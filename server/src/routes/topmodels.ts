import { Router } from 'express';
import { prisma } from '../index';

const router = Router();

// Get all top models
router.get('/', async (req, res) => {
    try {
        const topModels = await prisma.topModel.findMany({
            include: {
                model: true,
            },
            orderBy: { createdAt: 'desc' }
        });
        
        // Apply same filters as models endpoint
        const blockedTags = [
            'ebony', 'black', 'african', 'afro', 'darkskin', 'brownskin', 'blackgirl', 'blackwoman',
            'latina', 'latin', 'hispanic', 'latino', 'mexican', 'colombian', 'brazilian', 'venezuelan',
            'asian', 'chinese', 'japanese', 'korean', 'thai', 'vietnamese', 'filipina', 'indian', 'pinay'
        ];
        
        const filtered = topModels.filter(f => {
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
        
        res.json(filtered);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch top models' });
    }
});

// Add a model to top list
router.post('/', async (req, res) => {
    const { modelId, username } = req.body;
    let targetModelId = modelId;

    try {
        if (username && !targetModelId) {
            // Check if model exists first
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

        // Verify model exists before adding to top list
        const modelExists = await prisma.model.findUnique({
            where: { id: targetModelId }
        });
        if (!modelExists) {
            return res.status(404).json({ error: 'Model not found' });
        }

        const topModel = await prisma.topModel.upsert({
            where: { modelId: targetModelId },
            update: {},
            create: {
                modelId: targetModelId
            }
        });
        res.json(topModel);
    } catch (error) {
        console.error('Add top model error:', error);
        res.status(500).json({ error: 'Failed to add to top list' });
    }
});

// Remove from top list
router.delete('/:modelId', async (req, res) => {
    const { modelId } = req.params;
    try {
        await prisma.topModel.delete({
            where: { modelId }
        });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed to remove from top list' });
    }
});

export default router;
