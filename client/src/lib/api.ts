import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

const API_BASE = '/api';
const MAX_RETRIES = 3;
const RETRY_DELAY = 1000;

// FIXED: Add retry logic for fetch requests
async function fetchWithRetry(url: string, options?: RequestInit, retries = MAX_RETRIES): Promise<Response> {
    try {
        const res = await fetch(url, options);
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        }
        return res;
    } catch (error) {
        if (retries > 0) {
            await new Promise(resolve => setTimeout(resolve, RETRY_DELAY));
            return fetchWithRetry(url, options, retries - 1);
        }
        throw error;
    }
}

export interface ModelFilters {
    search?: string;
    excludeHidden?: boolean;
    onlineOnly?: boolean;
    gender?: string;
    minAge?: number;
    maxAge?: number;
    location?: string;
    region?: string;
    roomSize?: string;
    tags?: string[];
    isNew?: boolean;
    minFollowers?: number;
    maxFollowers?: number;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    page?: number;
    limit?: number;
}

export interface PaginationInfo {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

export interface ModelsResponse {
    models: Model[];
    pagination: PaginationInfo;
}

export interface Model {
    id: string;
    username: string;
    followers: number;
    viewers: number;
    isOnline?: boolean;
    isFavorite?: boolean;
    isBlacklisted?: boolean;
    isTopModel?: boolean;
    autoRecord?: boolean;
    lastRecordingStatus?: string;
    roomTitle?: string;
    image?: string;
    gender?: string;
    age?: number;
    location?: string;
    isHd?: boolean;
    isNew?: boolean;
    tags?: string[];
    onlineSince?: string;
}

export interface FavoriteItem {
    model: Model;
    autoRecord: boolean;
}

export interface BlacklistItem {
    model: Model;
}

export interface TopModelItem {
    model: Model;
}

export const useModels = (filters: ModelFilters = { excludeHidden: true, onlineOnly: false, page: 1, limit: 20 }) => {
    return useQuery({
        queryKey: ['models', filters],
        queryFn: async (): Promise<ModelsResponse> => {
            const qs = new URLSearchParams();
            Object.entries(filters).forEach(([key, value]) => {
                if (value !== undefined && value !== null && value !== '') {
                    if (Array.isArray(value)) {
                        if (value.length > 0) qs.set(key, value.join(','));
                    } else {
                        qs.set(key, String(value));
                    }
                }
            });
            // FIXED: Use fetchWithRetry for reliability
            const res = await fetchWithRetry(`${API_BASE}/models?${qs.toString()}`);
            return res.json();
        },
        refetchInterval: 30000,
        staleTime: 10000, // FIXED: Add stale time to prevent unnecessary refetches
    });
};

export const useSyncModels = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async () => {
            // FIXED: Use fetchWithRetry
            const res = await fetchWithRetry(`${API_BASE}/models/sync`, { method: 'POST' });
            return res.json();
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['models'] });
        }
    });
};

export const useAddCustomModel = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (username: string) => {
            const res = await fetch(`${API_BASE}/models`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username })
            });
            if (!res.ok) throw new Error('Failed to add model');
            return res.json();
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['models'] });
        }
    });
};

// Favorites
export const useFavorites = () => {
    return useQuery({
        queryKey: ['favorites'],
        queryFn: async () => {
            // FIXED: Use fetchWithRetry
            const res = await fetchWithRetry(`${API_BASE}/favorites`);
            return res.json();
        },
        staleTime: 5000,
    });
};

export const useToggleFavorite = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ modelId, isFavorite }: { modelId: string, isFavorite: boolean }) => {
            if (isFavorite) {
                const res = await fetch(`${API_BASE}/favorites/${modelId}`, { method: 'DELETE' });
                if (!res.ok) throw new Error('Failed');
            } else {
                const res = await fetch(`${API_BASE}/favorites`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ modelId, autoRecord: false })
                });
                if (!res.ok) throw new Error('Failed');
            }
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['models'] });
            queryClient.invalidateQueries({ queryKey: ['favorites'] });
        }
    });
};

export const useAddFavoriteByUsername = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (username: string) => {
            const res = await fetch(`${API_BASE}/favorites`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, autoRecord: false })
            });
            if (!res.ok) throw new Error('Failed to add favorite');
            return res.json();
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['models'] });
            queryClient.invalidateQueries({ queryKey: ['favorites'] });
        }
    });
};

export const useToggleAutoRecord = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ modelId, autoRecord }: { modelId: string, autoRecord: boolean }) => {
            // First ensure model is in favorites
            const addRes = await fetch(`${API_BASE}/favorites`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ modelId, autoRecord })
            });
            if (!addRes.ok) throw new Error('Failed to update auto-record');
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['models'] });
            queryClient.invalidateQueries({ queryKey: ['favorites'] });
        }
    });
};

// Blacklist
export const useBlacklist = () => {
    return useQuery({
        queryKey: ['blacklist'],
        queryFn: async () => {
            // FIXED: Use fetchWithRetry
            const res = await fetchWithRetry(`${API_BASE}/blacklist`);
            return res.json();
        },
        staleTime: 5000,
    });
};

export const useToggleBlacklist = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ modelId, isBlacklisted }: { modelId: string, isBlacklisted: boolean }) => {
            if (isBlacklisted) {
                const res = await fetch(`${API_BASE}/blacklist/${modelId}`, { method: 'DELETE' });
                if (!res.ok) throw new Error('Failed');
            } else {
                const res = await fetch(`${API_BASE}/blacklist`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ modelId })
                });
                if (!res.ok) throw new Error('Failed');
            }
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['models'] });
            queryClient.invalidateQueries({ queryKey: ['blacklist'] });
        }
    });
};

export const useBulkBlacklist = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (modelIds: string[]) => {
            const uniqueIds = Array.from(new Set(modelIds));
            if (uniqueIds.length === 0) return;

            for (const modelId of uniqueIds) {
                const res = await fetch(`${API_BASE}/blacklist`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ modelId })
                });
                if (!res.ok) throw new Error('Failed to hide models');
            }
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['models'] });
            queryClient.invalidateQueries({ queryKey: ['blacklist'] });
        }
    });
};

// Top Models
export const useTopModels = () => {
    return useQuery({
        queryKey: ['topmodels'],
        queryFn: async () => {
            const res = await fetchWithRetry(`${API_BASE}/topmodels`);
            return res.json();
        },
        staleTime: 5000,
    });
};

export const useToggleTopModel = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ modelId, isTopModel }: { modelId: string, isTopModel: boolean }) => {
            if (isTopModel) {
                const res = await fetch(`${API_BASE}/topmodels/${modelId}`, { method: 'DELETE' });
                if (!res.ok) throw new Error('Failed');
            } else {
                const res = await fetch(`${API_BASE}/topmodels`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ modelId })
                });
                if (!res.ok) throw new Error('Failed');
            }
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['models'] });
            queryClient.invalidateQueries({ queryKey: ['topmodels'] });
        }
    });
};

export const useAddTopModelByUsername = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (username: string) => {
            const res = await fetch(`${API_BASE}/topmodels`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username })
            });
            if (!res.ok) throw new Error('Failed to add top model');
            return res.json();
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['models'] });
            queryClient.invalidateQueries({ queryKey: ['topmodels'] });
        }
    });
};

// Recordings
type UseRecordingsOptions = Partial<Parameters<typeof useQuery>[0]>;

export const useRecordings = (options?: UseRecordingsOptions) => {
    return useQuery({
        queryKey: ['recordings'],
        queryFn: async () => {
            // FIXED: Use fetchWithRetry
            const res = await fetchWithRetry(`${API_BASE}/recordings`);
            return res.json();
        },
        refetchInterval: 5000,
        staleTime: 2000,
        ...(options as object),
    });
};

export const useStopRecording = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            const res = await fetch(`${API_BASE}/recordings/${id}/stop`, { method: 'POST' });
            if (!res.ok) throw new Error('Failed to stop recording');
            return res.json();
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['recordings'] });
            queryClient.invalidateQueries({ queryKey: ['models'] });
        }
    });
};

export const useDeleteRecording = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => {
            const res = await fetch(`${API_BASE}/recordings/${id}`, { method: 'DELETE' });
            if (!res.ok) throw new Error('Failed to delete job');
            return res.json();
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['recordings'] });
        }
    });
};

export const useStartRecording = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (modelId: string) => {
            const res = await fetch(`${API_BASE}/recordings`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ modelId })
            });
            if (!res.ok) throw new Error('Failed to start recording');
            return res.json();
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['models'] });
            queryClient.invalidateQueries({ queryKey: ['recordings'] });
        }
    });
};

// Stats
export const useStats = () => {
    return useQuery({
        queryKey: ['stats'],
        queryFn: async () => {
            const res = await fetch(`${API_BASE}/models/stats`);
            if (!res.ok) throw new Error('Failed to fetch stats');
            return res.json();
        },
        refetchInterval: 30000,
    });
};

// Settings
export const useSettings = () => {
    return useQuery({
        queryKey: ['settings'],
        queryFn: async () => {
            // FIXED: Use fetchWithRetry
            const res = await fetchWithRetry(`${API_BASE}/settings`);
            return res.json();
        },
        staleTime: 30000,
    });
};

export const useSaveSettings = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (updates: Record<string, string>) => {
            const res = await fetch(`${API_BASE}/settings`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updates)
            });
            if (!res.ok) throw new Error('Failed to save settings');
            return res.json();
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['settings'] });
        }
    });
};
