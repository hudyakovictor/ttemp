import { Router } from 'express';
import { prisma } from '../index';

const router = Router();

const DEFAULT_SETTINGS: Record<string, string> = {
    directory: '/Users/victorkhudyakov/cbdashboard/recordings',
    quality: 'best',
    checkIntervalSeconds: '30',
    segment_time: '300',
    maxParallelJobs: '10',
    postprocess: 'ffmpeg -i {input} -c:v libx264 -crf 23 {output}',
    ignored_tags: 'bbw, curvy, pawg, chubby, thick, bigass, bigboobs, bigtits, busty, milf, mature',
};

// Get settings
router.get('/', async (req, res) => {
    try {
        const settings = await prisma.appSetting.findMany();
        const settingsMap = settings.reduce((acc, s) => {
            acc[s.key] = s.value;
            return acc;
        }, {} as Record<string, string>);

        // Merge with defaults
        const result = { ...DEFAULT_SETTINGS, ...settingsMap };
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch settings' });
    }
});

// Update settings
router.put('/', async (req, res) => {
    const updates: Record<string, string> = req.body;

    try {
        for (const [key, value] of Object.entries(updates)) {
            await prisma.appSetting.upsert({
                where: { key },
                update: { value: String(value) },
                create: { key, value: String(value) }
            });
        }
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Failed to update settings' });
    }
});

export default router;
