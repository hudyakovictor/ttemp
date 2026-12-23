import { Router } from 'express';
import { prisma } from '../index';

const router = Router();

// Регионы в стиле Chaturbate: маппинг ключевых слов стран на регион
const REGION_KEYWORDS: Record<string, string[]> = {
    'north-america': ['united states', 'usa', 'canada', 'mexico', 'california', 'florida', 'texas', 'new york', 'nevada', 'georgia', 'illinois', 'ohio', 'pennsylvania', 'arizona', 'colorado', 'washington', 'oregon', 'michigan', 'alabama', 'tennessee', 'north carolina', 'south carolina', 'virginia', 'massachusetts', 'minnesota', 'wisconsin', 'missouri', 'louisiana', 'kentucky', 'indiana', 'iowa', 'kansas', 'oklahoma', 'arkansas', 'mississippi', 'utah', 'idaho', 'montana', 'wyoming', 'new mexico', 'alaska', 'hawaii', 'ontario', 'quebec', 'british columbia', 'alberta', 'manitoba', 'saskatchewan'],
    'south-america': ['colombia', 'brazil', 'argentina', 'peru', 'venezuela', 'chile', 'ecuador', 'bolivia', 'paraguay', 'uruguay', 'guyana', 'suriname', 'antioquia', 'bogota', 'medellin', 'cali', 'valle del cauca', 'lima', 'buenos aires', 'sao paulo', 'rio de janeiro', 'latin america', 'south america', 'latam'],
    'asia': ['asia', 'japan', 'china', 'korea', 'thailand', 'vietnam', 'philippines', 'indonesia', 'malaysia', 'india', 'taiwan', 'hong kong', 'singapore', 'pakistan', 'bangladesh', 'sri lanka', 'nepal', 'cambodia', 'laos', 'myanmar', 'mongolia', 'kazakhstan', 'uzbekistan', 'tokyo', 'seoul', 'bangkok', 'manila', 'jakarta', 'mumbai', 'delhi'],
    'europe-russia': ['europe', 'russia', 'россия', 'ukraine', 'украина', 'poland', 'germany', 'france', 'italy', 'spain', 'united kingdom', 'uk', 'england', 'scotland', 'ireland', 'netherlands', 'belgium', 'switzerland', 'austria', 'sweden', 'norway', 'denmark', 'finland', 'portugal', 'greece', 'czech', 'hungary', 'romania', 'bulgaria', 'serbia', 'croatia', 'slovenia', 'slovakia', 'lithuania', 'latvia', 'estonia', 'belarus', 'moldova', 'albania', 'macedonia', 'bosnia', 'montenegro', 'georgia country', 'armenia', 'azerbaijan', 'europa', 'euro', 'berlin', 'paris', 'london', 'madrid', 'rome', 'moscow', 'москва', 'kiev', 'kyiv', 'warsaw', 'prague', 'budapest', 'amsterdam', 'brussels', 'vienna', 'stockholm', 'oslo', 'helsinki', 'copenhagen', 'dublin', 'lisbon', 'athens', 'sofia', 'belgrade', 'zagreb', 'riga', 'vilnius', 'tallinn'],
};

// Размер комнаты в стиле Chaturbate (по количеству зрителей)
const ROOM_SIZE_RANGES: Record<string, { min: number; max?: number }> = {
    'intimate': { min: 0, max: 99 },
    'mid-sized': { min: 100, max: 999 },
    'high-traffic': { min: 1000 },
};

// Регионы, которые всегда исключаются из каталога (Asia, Latina/South America, North America)
const BLOCKED_REGIONS = ['north-america', 'south-america', 'asia'];

// Stats
router.get('/stats', async (req, res) => {
    try {
        const [total, online, recording, newModels, favorites, blacklisted] = await Promise.all([
            prisma.model.count(),
            prisma.model.count({ where: { isOnline: true } }),
            prisma.recordingJob.count({ where: { status: 'recording' } }),
            prisma.model.count({ where: { OR: [{ isNew: true }, { followers: { lte: 2000 } }] } }),
            prisma.favorite.count(),
            prisma.blacklist.count(),
        ]);
        res.json({ total, online, recording, newModels, favorites, blacklisted });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch stats' });
    }
});

// Get models with filtering
router.get('/', async (req, res) => {
    const {
        search,
        excludeHidden,
        onlineOnly,
        gender,
        minAge,
        maxAge,
        location,
        region,
        roomSize,
        tags,
        isNew,
        minFollowers,
        maxFollowers,
        sortBy = 'viewers',
        sortOrder = 'desc',
        page = '1',
        limit = '20'
    } = req.query;

    const pageNum = Math.max(1, parseInt(String(page)) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(String(limit)) || 20));
    const skip = (pageNum - 1) * limitNum;

    try {
        const isPrioritySort = String(sortBy) === 'priority';
        
        const orderBy: any[] = [{ isOnline: 'desc' }];
        if (['viewers', 'followers', 'createdAt', 'age'].includes(String(sortBy))) {
            const order = String(sortOrder);
            if (String(sortBy) === 'followers') {
                orderBy.push({ [String(sortBy)]: 'asc' });
            } else if (String(sortBy) === 'age') {
                orderBy.push({ [String(sortBy)]: 'asc' });
            } else {
                orderBy.push({ [String(sortBy)]: order });
            }
        } else if (!isPrioritySort) {
            orderBy.push({ age: 'asc' });
            orderBy.push({ followers: 'asc' });
        }

        // Build the AND conditions array
        const andConditions: any[] = [];

        // Gender filter - only if explicitly specified
        if (gender && String(gender) !== '') {
            andConditions.push({ gender: String(gender) });
        }

        // Always exclude male models (guys never appear)
        andConditions.push({ gender: { not: 'm' } });

        // Always exclude models with ignored tags (from settings, e.g. bbw, curvy, milf)
        try {
            const ignoredSetting = await prisma.appSetting.findUnique({ where: { key: 'ignored_tags' } });
            const ignoredTags = (ignoredSetting?.value || 'bbw, curvy, pawg, chubby, thick, bigass, bigboobs, bigtits, busty, milf, mature')
                .split(',')
                .map(t => t.trim().toLowerCase())
                .filter(t => t.length > 0);
            if (ignoredTags.length > 0) {
                andConditions.push({ NOT: { tags: { hasSome: ignoredTags } } });
            }
        } catch (e) {
            // Если настройка не читается — не блокируем запрос
        }

        // Always exclude unwanted tags: Black/ebony, Latina, Asian
        const blockedTags = [
            'ebony', 'black', 'african', 'afro', 'darkskin', 'brownskin', 'blackgirl', 'blackwoman',
            'latina', 'latin', 'hispanic', 'latino', 'mexican', 'colombian', 'brazilian', 'venezuelan',
            'asian', 'chinese', 'japanese', 'korean', 'thai', 'vietnamese', 'filipina', 'indian', 'pinay'
        ];
        andConditions.push({ NOT: { tags: { hasSome: blockedTags } } });

        // Default: exclude models older than 25 (unless explicitly overridden by minAge/maxAge params)
        if (!maxAge) {
            andConditions.push({ age: { lte: 25 } });
        }

        // Always exclude blocked regions (Asia, Latina/South America, North America)
        const blockedKeywords: string[] = [];
        for (const reg of BLOCKED_REGIONS) {
            const kws = REGION_KEYWORDS[reg];
            if (kws && kws.length > 0) blockedKeywords.push(...kws);
        }
        if (blockedKeywords.length > 0) {
            andConditions.push({
                NOT: {
                    OR: blockedKeywords.map(kw => ({ location: { contains: kw, mode: 'insensitive' } }))
                }
            });
        }

        // Exclude blacklisted by default
        if (excludeHidden !== 'false') {
            andConditions.push({ blacklist: { none: {} } });
        }

        // Online only
        if (onlineOnly === 'true') {
            andConditions.push({ isOnline: true });
        }

        // Search
        if (search && String(search).length > 0) {
            andConditions.push({
                OR: [
                    { username: { contains: String(search), mode: 'insensitive' } },
                    { roomTitle: { contains: String(search), mode: 'insensitive' } },
                ]
            });
        }

        // Location filter - only if explicitly specified
        if (location && String(location).trim().length > 0) {
            const cleanLocation = String(location).trim().substring(0, 100); // Limit length
            andConditions.push({ location: { contains: cleanLocation, mode: 'insensitive' } });
        }

        // Region filter (Chaturbate-style) - match by country keywords
        if (region && String(region).trim().length > 0) {
            const cleanRegion = String(region).trim();
            const keywords = REGION_KEYWORDS[cleanRegion];
            if (keywords && keywords.length > 0) {
                andConditions.push({
                    OR: keywords.map(kw => ({ location: { contains: kw, mode: 'insensitive' } }))
                });
            }
        }

        // Room size filter (Chaturbate-style) - by viewer count
        if (roomSize && String(roomSize).trim().length > 0) {
            const range = ROOM_SIZE_RANGES[String(roomSize).trim()];
            if (range) {
                const viewersCond: Record<string, number> = { gte: range.min };
                if (range.max !== undefined) viewersCond.lte = range.max;
                andConditions.push({ viewers: viewersCond });
            }
        }

        // Age range - only if explicitly specified
        if (minAge) {
            andConditions.push({ age: { gte: parseInt(String(minAge)) } });
        }
        if (maxAge) {
            andConditions.push({ age: { lte: parseInt(String(maxAge)) } });
        }

        // Followers range
        if (minFollowers && parseInt(String(minFollowers)) >= 0) {
            andConditions.push({ followers: { gte: parseInt(String(minFollowers)) } });
        }
        if (maxFollowers && parseInt(String(maxFollowers)) > 0) {
            andConditions.push({ followers: { lte: parseInt(String(maxFollowers)) } });
        }

        // isNew - using OR (CB isNew flag OR low followers)
        if (isNew === 'true') {
            const maxFol = maxFollowers ? parseInt(String(maxFollowers)) : 2000;
            andConditions.push({
                OR: [
                    { isNew: true },
                    { followers: { lte: maxFol } }
                ]
            });
        }

        // Tags
        if (tags && String(tags).length > 0) {
            andConditions.push({ tags: { hasSome: String(tags).split(',') } });
        }

        const where = { AND: andConditions };

        // Get total count for pagination (without priority boost)
        const totalCount = await prisma.model.count({ where });

        // Priority scoring function
        const calculatePriorityScore = (model: any): number => {
            let score = 0;
            
            // 1. Russian location - highest base bonus
            const location = (model.location || '').toLowerCase();
            const isRussian = location.includes('russia') || location.includes('россия') || location.includes('russian');
            if (isRussian) score += 1000;
            
            // 2. Tags priority (skinny highest, then 18, new, slim)
            const modelTags = (model.tags || []).map((t: string) => t.toLowerCase());
            if (modelTags.includes('skinny')) score += 500;
            if (modelTags.includes('18')) score += 400;
            if (modelTags.includes('new')) score += 300;
            if (modelTags.includes('slim')) score += 200;
            
            // 3. Age priority (18-22, younger = higher)
            const age = model.age;
            if (age && age >= 18 && age <= 22) {
                // Linear: 18 = 300, 22 = 100
                score += 300 - (age - 18) * 50;
            } else if (age && age < 18) {
                score += 500; // Extra bonus for barely legal
            }
            
            // 4. Followers priority (fewer = higher)
            const followers = model.followers || 0;
            if (followers < 100) score += 400;
            else if (followers < 500) score += 300;
            else if (followers < 1000) score += 200;
            else if (followers < 2000) score += 100;
            else if (followers < 5000) score += 50;
            
            // 5. isNew flag bonus
            if (model.isNew) score += 200;
            
            // 6. Online bonus (slight)
            if (model.isOnline) score += 50;
            
            return score;
        };

        // Fetch models - for priority sort, fetch more and sort in memory
        const fetchLimit = isPrioritySort ? limitNum * 5 : limitNum;
        const fetchSkip = isPrioritySort ? 0 : skip;
        const fetchOrderBy = isPrioritySort ? [{ isOnline: 'desc' }] : orderBy;

        const models = await prisma.model.findMany({
            where,
            include: {
                favorites: true,
                blacklist: true,
                topModels: true,
                recordingJobs: {
                    take: 1,
                    orderBy: { createdAt: 'desc' }
                }
            },
            skip: fetchSkip,
            take: fetchLimit,
            orderBy: fetchOrderBy
        });

        // Apply priority scoring and sorting
        let mapped = models.map(m => ({
            ...m,
            isFavorite: m.favorites.length > 0,
            isBlacklisted: m.blacklist.length > 0,
            isTopModel: m.topModels.length > 0,
            autoRecord: m.favorites[0]?.autoRecord || false,
            lastRecordingStatus: m.recordingJobs[0]?.status || null,
        }));

        if (isPrioritySort) {
            // Add priority score and sort
            mapped = mapped
                .map(m => ({ ...m, priorityScore: calculatePriorityScore(m) }))
                .sort((a, b) => b.priorityScore - a.priorityScore)
                // Apply pagination after sorting
                .slice(skip, skip + limitNum);
        }

        res.json({
            models: mapped,
            pagination: {
                page: pageNum,
                limit: limitNum,
                total: totalCount,
                totalPages: Math.ceil(totalCount / limitNum)
            }
        });
    } catch (error) {
        console.error('[Models GET] Error:', error);
        res.status(500).json({ error: 'Failed to fetch models: ' + String(error) });
    }
});

// Sync: fetch online models from Chaturbate, females only, no blocked regions
router.post('/sync', async (req, res) => {
    console.log('[Sync] Starting - fetching all online models...');
    
    // Return immediately and run sync in background
    res.json({ success: true, message: 'Sync started in background' });
    
    // Run sync asynchronously
    (async () => {
        try {
            const wm = 'GRlyV';
            const limit = 100;
            let allValid: any[] = [];

            for (let page = 0; page < 40; page++) {
                const offset = page * limit;
                const cbUrl = `https://chaturbate.com/api/public/affiliates/onlinerooms/?format=json&wm=${wm}&client_ip=request_ip&limit=${limit}&offset=${offset}`;

                console.log(`[Sync] Page ${page + 1}: offset=${offset}`);
                const apiRes = await fetch(cbUrl, {
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (compatible; CBHunterBot/2.0)',
                        'Accept': 'application/json'
                    }
                });

                if (!apiRes.ok) {
                    console.error(`[Sync] API Error:`, apiRes.status);
                    break;
                }

                let data: any;
                try {
                    data = JSON.parse(await apiRes.text());
                } catch (e) {
                    console.error('[Sync] JSON parse error');
                    break;
                }

                const pageModels = Array.isArray(data) ? data : (data.results || []);
                if (pageModels.length === 0) break;

                // Keep all models except males (guys never appear)
                const filtered = pageModels.filter((m: any) => m.gender !== 'm');
                allValid = allValid.concat(filtered);
                if (pageModels.length < limit) break;
            }

            console.log(`[Sync] Valid models: ${allValid.length}`);

            if (allValid.length === 0) {
                console.log('[Sync] No models found');
                return;
            }

            // Track found usernames to mark others as offline
            const foundUsernames = allValid.map(m => m.username);

            // Upsert models found in current sync
            let upserted = 0;
            for (const m of allValid) {
                try {
                    const tags = Array.isArray(m.tags) ? m.tags : [];
                    const age = typeof m.age === 'number' ? m.age : (parseInt(m.age) || null);

                    // Find if exists
                    const existing = await prisma.model.findUnique({ where: { username: m.username } });

                    // If becomes online or new, set onlineSince
                    const now = new Date();
                    const shouldSetOnlineSince = !existing || !existing.isOnline;

                    await prisma.model.upsert({
                        where: { username: m.username },
                        create: {
                            username: m.username,
                            isOnline: true,
                            onlineSince: now,
                            viewers: m.num_users || 0,
                            followers: m.num_followers || 0,
                            image: m.image_url,
                            gender: m.gender || 'f',
                            age,
                            location: m.location,
                            isHd: !!m.is_hd,
                            isNew: !!m.is_new,
                            roomTitle: m.room_subject || '',
                            tags
                        },
                        update: {
                            isOnline: true,
                            ...(shouldSetOnlineSince ? { onlineSince: now } : {}),
                            viewers: m.num_users || 0,
                            followers: m.num_followers || 0,
                            image: m.image_url,
                            age,
                            location: m.location,
                            isHd: !!m.is_hd,
                            isNew: !!m.is_new,
                            roomTitle: m.room_subject || '',
                            tags
                        }
                    });
                    upserted++;
                } catch (e) {
                    console.error(`[Sync] Failed to upsert ${m.username}:`, e);
                }
            }

            // Mark models NOT found in this sync as offline
            await prisma.model.updateMany({
                where: {
                    username: { notIn: foundUsernames }
                },
                data: {
                    isOnline: false,
                    onlineSince: null
                }
            });

            console.log(`[Sync] Done: ${upserted} models online. Total female models updated.`);
        } catch (error: any) {
            console.error('[Sync] Fatal error:', error);
        }
    })();
});

// Add custom model
router.post('/', async (req, res) => {
    const { username } = req.body;
    if (!username) return res.status(400).json({ error: 'Username required' });

    try {
        const model = await prisma.model.upsert({
            where: { username },
            update: {},
            create: { username }
        });
        res.json(model);
    } catch (error) {
        res.status(500).json({ error: 'Failed to add model' });
    }
});

export default router;
