import { Router } from 'express';
import { prisma } from '../index';

const router = Router();

// Get recent recording jobs
router.get('/', async (req, res) => {
    try {
        const jobs = await prisma.recordingJob.findMany({
            include: {
                model: true,
                segments: {
                    orderBy: { createdAt: 'desc' },
                    take: 1
                }
            },
            orderBy: { createdAt: 'desc' },
            take: 100
        });
        res.json(jobs);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch recording jobs' });
    }
});

// Trigger a manual recording job for a model
router.post('/', async (req, res) => {
    const { modelId } = req.body;
    if (!modelId) return res.status(400).json({ error: 'modelId is required' });

    try {
        // Check if there's already a waiting or recording job for this model
        const existingJob = await prisma.recordingJob.findFirst({
            where: {
                modelId,
                status: { in: ['waiting', 'recording'] }
            }
        });
        
        if (existingJob) {
            return res.status(409).json({ 
                error: 'Recording already exists for this model', 
                existingJob 
            });
        }

        const job = await prisma.recordingJob.create({
            data: {
                modelId,
                status: 'waiting',
                autoRestart: true
            }
        });
        res.json(job);
    } catch (error) {
        res.status(500).json({ error: 'Failed to create recording job' });
    }
});

// Stop a recording job
router.post('/:id/stop', async (req, res) => {
    try {
        const job = await prisma.recordingJob.update({
            where: { id: req.params.id },
            data: { status: 'stopped' }
        });
        res.json(job);
    } catch (error) {
        res.status(500).json({ error: 'Failed to stop job' });
    }
});

// Delete a recording job entry
router.delete('/:id', async (req, res) => {
    try {
        await prisma.recordingJob.delete({
            where: { id: req.params.id }
        });
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed to delete job' });
    }
});

export default router;
