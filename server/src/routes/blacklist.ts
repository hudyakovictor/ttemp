import { Router } from 'express';
import { prisma } from '../index';

const router = Router();

// Get all blacklisted models
router.get('/', async (req, res) => {
    try {
        const blacklist = await prisma.blacklist.findMany({
            include: {
                model: true,
            },
            orderBy: { createdAt: 'desc' }
        });
        res.json(blacklist);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch blacklist' });
    }
});

// Add a model to blacklist
router.post('/', async (req, res) => {
    const { modelId } = req.body;
    if (!modelId) return res.status(400).json({ error: 'modelId is required' });

    try {
        const blacklisted = await prisma.blacklist.upsert({
            where: { modelId: modelId },
            update: {},
            create: { modelId }
        });

        // Also remove from favorites if it's there
        await prisma.favorite.deleteMany({
            where: { modelId: modelId }
        });

        res.json(blacklisted);
    } catch (error) {
        res.status(500).json({ error: 'Failed to add to blacklist' });
    }
});

// Remove from blacklist
router.delete('/:modelId', async (req, res) => {
    const { modelId } = req.params;
    try {
        await prisma.blacklist.delete({
            where: { modelId }
        });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed to remove from blacklist' });
    }
});

export default router;
