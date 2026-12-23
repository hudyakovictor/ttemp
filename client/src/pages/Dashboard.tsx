import { useState, useEffect, useRef } from 'react';
import {
    Search, RefreshCw, X, Plus, AlertCircle, Shield, CheckSquare,
    ChevronLeft, ChevronRight, Globe2, Users, Tag, Calendar, Maximize2, Minus, ArrowUpDown
} from 'lucide-react';
import { ModelCard } from '@/components/ModelCard';
import { useModels, useSyncModels, useBulkBlacklist } from '@/lib/api';
import type { ModelFilters } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { useCardSettings, MIN_CARD_SIZE, MAX_CARD_SIZE } from '@/hooks/useCardSettings';

// Всегда только онлайн-девушки; регионы Азия/ЛатАм/СевАмерика исключены на сервере
const DEFAULT_FILTERS: ModelFilters = {
    search: '', excludeHidden: true, onlineOnly: true, gender: 'f',
    location: '', region: '', roomSize: '', minAge: 18, maxAge: 25, minFollowers: undefined, maxFollowers: undefined, tags: [], sortBy: 'priority', sortOrder: 'desc',
    page: 1, limit: 200
};

// Размер комнаты в стиле Chaturbate
const ROOM_SIZES = [
    { id: '', label: 'Любой размер', icon: '📊' },
    { id: 'intimate', label: 'Intimate', icon: '🕯️' },
    { id: 'mid-sized', label: 'Mid-Sized', icon: '📺' },
    { id: 'high-traffic', label: 'High-Traffic', icon: '🔥' },
];

// Популярные теги как на Chaturbate
const AVAILABLE_TAGS = [
    { id: '18', label: '18', icon: '🔞' },
    { id: 'teen', label: 'Teen', icon: '🌸' },
    { id: 'young', label: 'Young', icon: '🌱' },
    { id: 'skinny', label: 'Skinny', icon: '💃' },
    { id: 'slim', label: 'Slim', icon: '✨' },
    { id: 'new', label: 'New', icon: '🆕' },
];

// Возрастные диапазоны
const AGE_RANGES = [
    { id: '18-25', label: '18-25', min: 18, max: 25 },
    { id: 'any', label: 'Любой', min: undefined, max: undefined },
    { id: '18-21', label: '18-21', min: 18, max: 22 },
    { id: '20-30', label: '20-30', min: 20, max: 30 },
    { id: '30-50', label: '30-50', min: 30, max: 50 },
    { id: '50+', label: '50+', min: 50, max: undefined },
];

// Сортировка
const SORT_OPTIONS = [
    { id: 'priority', label: '🎯 Приоритет (RU/new/skinny/18/young)' },
    { id: 'viewers', label: '👁 Зрители' },
    { id: 'age', label: '👶 Возраст (моложе)' },
    { id: 'followers', label: '⭐ Фолловеры (меньше)' },
    { id: 'createdAt', label: '📅 Новые в базе' },
];

export default function Dashboard() {
    const [searchInput, setSearchInput] = useState('');
    const [filters, setFilters] = useState<ModelFilters>(DEFAULT_FILTERS);
    const [autoSync, setAutoSync] = useState(false);
    const [selectionMode, setSelectionMode] = useState(false);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [tagInput, setTagInput] = useState('');
    const [openFilter, setOpenFilter] = useState<string | null>(null);
    const { settings: displaySettings, updateSetting: updateDisplaySetting } = useCardSettings();

    const { data, isLoading, isError, refetch } = useModels(filters);
    const models = data?.models || [];
    const pagination = data?.pagination;
    const syncModels = useSyncModels();
    const bulkBlacklist = useBulkBlacklist();
    const { toast } = useToast();
    const initializedRef = useRef(false);

    // FIXED: Use ref to prevent double initialization
    useEffect(() => {
        if (!initializedRef.current) {
            initializedRef.current = true;
            syncModels.mutate();
        }
    }, []);

    // Auto-sync interval
    useEffect(() => {
        if (!autoSync) return;
        const interval = setInterval(() => {
            syncModels.mutate(undefined, {
                onSuccess: () => toast({ title: '🔄 Auto-sync successful' })
            });
        }, 5 * 60 * 1000);
        return () => clearInterval(interval);
    }, [autoSync, syncModels, toast]);

    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        setFilters(prev => ({ ...prev, search: searchInput }));
    };

    const handleSync = () => {
        syncModels.mutate(undefined, {
            onSuccess: (data) => toast({ title: `⚡ Synchronized: ${data.count} models online` }),
            onError: (err: any) => toast({ title: 'Sync Error', description: String(err), variant: "destructive" })
        });
    };

    const toggleSelectionMode = () => {
        setSelectionMode((prev) => {
            if (prev) setSelectedIds([]);
            return !prev;
        });
    };

    const handleSelectionChange = (modelId: string, checked: boolean) => {
        setSelectedIds((prev) => {
            if (checked) return prev.includes(modelId) ? prev : [...prev, modelId];
            return prev.filter((id) => id !== modelId);
        });
    };

    const handleHideSelected = () => {
        if (!selectedIds.length) return;
        bulkBlacklist.mutate(selectedIds, {
            onSuccess: () => {
                toast({ title: `🛡️ Скрыто моделей: ${selectedIds.length}` });
                setSelectedIds([]);
                setSelectionMode(false);
            },
            onError: (err: any) => toast({ title: 'Ошибка скрытия', description: String(err), variant: 'destructive' })
        });
    };

    const handleCancelSelection = () => {
        setSelectedIds([]);
        setSelectionMode(false);
    };

    const handleTagToggle = (tagId: string) => {
        setFilters(prev => {
            const currentTags = prev.tags || [];
            let newTags: string[];
            if (currentTags.includes(tagId)) {
                newTags = currentTags.filter(t => t !== tagId);
            } else {
                newTags = [...currentTags, tagId];
            }
            return { ...prev, tags: newTags };
        });
    };

    const handleAddCustomTag = () => {
        const tag = tagInput.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!tag) return;
        setFilters(prev => {
            const currentTags = prev.tags || [];
            if (currentTags.includes(tag)) return prev;
            return { ...prev, tags: [...currentTags, tag] };
        });
        setTagInput('');
    };

    const handleRemoveTag = (tagId: string) => {
        setFilters(prev => ({
            ...prev,
            tags: (prev.tags || []).filter(t => t !== tagId)
        }));
    };

    const toggleFilter = (id: string) => {
        setOpenFilter(prev => prev === id ? null : id);
    };

    const cardSize = displaySettings.size;

    return (
        <div className="flex flex-col gap-4 max-w-[1600px] mx-auto pb-20">
            {/* Compact top bar */}
            <div className="flex items-center justify-between gap-3 relative z-10 glass-card px-4 py-3 rounded-2xl border border-white/5 shadow-xl backdrop-blur-2xl">
                <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse shrink-0" />
                    <span className="text-xs font-bold text-white/60 uppercase tracking-widest truncate">
                        Онлайн: <span className="text-white">{models.length}</span>
                    </span>
                </div>

                <div className="flex items-center gap-2">
                    {/* Filter icons */}
                    <FilterIcon
                        icon={<Globe2 className="w-4 h-4" />}
                        title="Регион"
                        active={!!filters.region}
                        onClick={() => toggleFilter('region')}
                    />
                    <FilterIcon
                        icon={<Users className="w-4 h-4" />}
                        title="Размер комнаты"
                        active={!!filters.roomSize}
                        onClick={() => toggleFilter('roomSize')}
                    />
                    <FilterIcon
                        icon={<Calendar className="w-4 h-4" />}
                        title="Возраст"
                        active={!!(filters.minAge || filters.maxAge)}
                        onClick={() => toggleFilter('age')}
                    />
                    <FilterIcon
                        icon={<Tag className="w-4 h-4" />}
                        title="Теги"
                        active={(filters.tags?.length || 0) > 0}
                        onClick={() => toggleFilter('tags')}
                    />
                    <FilterIcon
                        icon={<ArrowUpDown className="w-4 h-4" />}
                        title="Сортировка"
                        active={filters.sortBy !== 'priority'}
                        onClick={() => toggleFilter('sort')}
                    />
                    <FilterIcon
                        icon={<Search className="w-4 h-4" />}
                        title="Поиск"
                        active={!!filters.search}
                        onClick={() => toggleFilter('search')}
                    />

                    {/* Card size slider */}
                    <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10">
                        <Minus className="w-3.5 h-3.5 text-white/40" />
                        <input
                            type="range"
                            min={MIN_CARD_SIZE}
                            max={MAX_CARD_SIZE}
                            step={10}
                            value={cardSize}
                            onChange={(e) => updateDisplaySetting('size', Number(e.target.value))}
                            className="w-24 accent-[#ff2a6d]"
                            title="Размер карточек"
                        />
                        <Maximize2 className="w-3.5 h-3.5 text-white/40" />
                    </div>

                    <button
                        onClick={() => { setAutoSync(!autoSync); toast({ title: autoSync ? '⏹ Auto-sync disabled' : '⚡ Auto-sync enabled (every 5m)' }); }}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all border ${autoSync ? 'bg-[#ff2a6d]/20 text-[#ff2a6d] border-[#ff2a6d]/50' : 'bg-white/5 text-white/70 border-white/10 hover:bg-white/10 hover:text-white'}`}
                        title="Авто-синхронизация"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${autoSync ? 'animate-spin' : ''}`} /> AUTO
                    </button>
                    <button
                        onClick={handleSync}
                        disabled={syncModels.isPending}
                        className="btn-super flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold"
                        title="Синхронизировать"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${syncModels.isPending ? 'animate-spin' : ''}`} />
                        {syncModels.isPending ? 'SYNC' : 'SYNC'}
                    </button>
                </div>
            </div>

            {/* Expandable filter panels */}
            {openFilter && (
                <div className="bg-[#0f0f12]/60 backdrop-blur-2xl border border-white/5 rounded-2xl p-4 shadow-xl">
                    {openFilter === 'region' && (
                        <div className="flex flex-wrap gap-2">
                            <FilterBtn active={!filters.region} onClick={() => setFilters(prev => ({ ...prev, region: '' }))} label="🌍 Все регионы" />
                            <FilterBtn active={filters.region === 'europe-russia'} onClick={() => setFilters(prev => ({ ...prev, region: 'europe-russia' }))} label="🌍 Европа/Россия" />
                            <FilterBtn active={filters.region === 'other'} onClick={() => setFilters(prev => ({ ...prev, region: 'other' }))} label="🌐 Другое" />
                            <p className="w-full text-[10px] text-white/30 mt-1">Азия, Латинская и Северная Америка исключены</p>
                        </div>
                    )}
                    {openFilter === 'roomSize' && (
                        <div className="flex flex-wrap gap-2">
                            {ROOM_SIZES.map(s => (
                                <FilterBtn
                                    key={s.id || 'all'}
                                    active={filters.roomSize === s.id}
                                    onClick={() => setFilters(prev => ({ ...prev, roomSize: s.id }))}
                                    label={`${s.icon} ${s.label}`}
                                />
                            ))}
                        </div>
                    )}
                    {openFilter === 'age' && (
                        <div className="flex flex-wrap gap-2">
                            {AGE_RANGES.map(a => (
                                <FilterBtn
                                    key={a.id}
                                    active={filters.minAge === a.min && filters.maxAge === a.max}
                                    onClick={() => setFilters(prev => ({ ...prev, minAge: a.min, maxAge: a.max }))}
                                    label={a.label}
                                />
                            ))}
                        </div>
                    )}
                    {openFilter === 'sort' && (
                        <div className="flex flex-wrap gap-2">
                            {SORT_OPTIONS.map(s => (
                                <FilterBtn
                                    key={s.id}
                                    active={filters.sortBy === s.id}
                                    onClick={() => setFilters(prev => ({ ...prev, sortBy: s.id }))}
                                    label={s.label}
                                />
                            ))}
                        </div>
                    )}
                    {openFilter === 'tags' && (
                        <div className="space-y-3">
                            <div className="flex flex-wrap gap-2">
                                {AVAILABLE_TAGS.map(tag => (
                                    <FilterBtn
                                        key={tag.id}
                                        active={filters.tags?.includes(tag.id) || false}
                                        onClick={() => handleTagToggle(tag.id)}
                                        label={`${tag.icon} ${tag.label}`}
                                    />
                                ))}
                            </div>
                            <form onSubmit={(e) => { e.preventDefault(); handleAddCustomTag(); }} className="relative max-w-xs">
                                <input
                                    type="text"
                                    placeholder="Введите тег и нажмите Enter..."
                                    className="w-full pl-3 pr-8 py-2 rounded-lg bg-white/[0.03] border border-white/10 text-xs font-medium text-white placeholder-white/20 focus:outline-none focus:border-[#ff2a6d]/50 transition-all"
                                    value={tagInput}
                                    onChange={(e) => setTagInput(e.target.value)}
                                />
                                <button type="submit" className="absolute right-2 top-1/2 -translate-y-1/2 text-white/30 hover:text-white p-0.5">
                                    <Plus className="w-3.5 h-3.5" />
                                </button>
                            </form>
                            {(filters.tags || []).filter(t => !AVAILABLE_TAGS.some(a => a.id === t)).length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                    {(filters.tags || []).filter(t => !AVAILABLE_TAGS.some(a => a.id === t)).map(t => (
                                        <span key={t} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#ff2a6d]/10 border border-[#ff2a6d]/30 text-[11px] font-bold text-white">
                                            #{t}
                                            <button onClick={() => handleRemoveTag(t)} className="text-white/40 hover:text-white">
                                                <X className="w-3 h-3" />
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                    {openFilter === 'search' && (
                        <form onSubmit={handleSearch} className="relative max-w-md">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/20" />
                            <input
                                type="text"
                                placeholder="Поиск по имени..."
                                className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-xs font-medium text-white placeholder-white/20 focus:outline-none focus:border-[#ff2a6d]/50 transition-all"
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                            />
                            {searchInput && (
                                <button type="button" onClick={() => { setSearchInput(''); setFilters(prev => ({ ...prev, search: '' })); }} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/20 hover:text-white p-0.5">
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </form>
                    )}
                </div>
            )}

            {/* Content Results */}
            <div className="relative z-10 w-full">
                {isLoading ? (
                    <div className="flex flex-col items-center justify-center py-32 gap-6 glass-card rounded-3xl border border-white/5">
                        <div className="relative w-20 h-20">
                            <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-[#ff2a6d] to-[#a855f7] animate-spin blur-md opacity-70" />
                            <div className="absolute inset-1 rounded-full bg-[#0a0a0c] flex items-center justify-center">
                                <RefreshCw className="w-8 h-8 text-[#ff2a6d] animate-pulse" />
                            </div>
                        </div>
                        <div className="flex flex-col items-center">
                            <p className="text-xl font-extrabold text-white tracking-wide">Загрузка каталога...</p>
                            <p className="text-sm font-medium text-white/40 mt-1 uppercase tracking-widest">Awaiting Chaturbate Matrix</p>
                        </div>
                    </div>
                ) : isError ? (
                    <div className="flex flex-col items-center justify-center py-20 px-4 glass-card rounded-3xl border border-red-500/20 bg-red-500/5 backdrop-blur-md">
                        <AlertCircle className="w-16 h-16 text-red-500 mb-4 opacity-80" />
                        <h3 className="text-xl font-bold text-white mb-2">Connection Interrupted</h3>
                        <p className="text-white/50 mb-6 text-center max-w-sm">Cannot establish link to local server matrix. Check connection parameters.</p>
                        <button className="btn-super px-8 py-3 rounded-xl text-sm" onClick={() => refetch()}>RETRY CONNECTION</button>
                    </div>
                ) : Array.isArray(models) && models.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-24 glass-card rounded-3xl border border-white/5 text-center px-4">
                        <div className="w-24 h-24 rounded-full border-2 border-dashed border-white/10 flex items-center justify-center mb-6 bg-black/20">
                            <Search className="w-10 h-10 text-white/20" />
                        </div>
                        <h3 className="text-2xl font-bold text-white mb-2">Zero Subjects Found</h3>
                        <p className="text-white/40 mb-8 max-w-sm">No models currently match these intricate search parameters.</p>
                        <div className="flex gap-3">
                            <button onClick={handleSync} className="btn-super px-6 py-3 rounded-xl shadow-lg font-bold text-sm">INITIATE SYNC</button>
                            <button onClick={() => { setFilters(DEFAULT_FILTERS); }} className="px-6 py-3 rounded-xl bg-white/5 border border-white/10 text-white font-bold text-sm hover:bg-white/10 transition">CLEAR PARAMETERS</button>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-4">
                        <div className="flex flex-col gap-3 lg:flex-row lg:justify-between lg:items-center px-1">
                            <p className="text-xs font-bold text-white/40 uppercase tracking-widest">
                                Показано <span className="text-white mx-1">{models.length}</span> из <span className="text-white">{pagination?.total || 0}</span>
                            </p>
                            <div className="flex flex-wrap gap-2 text-xs font-bold">
                                {selectionMode ? (
                                    <>
                                        <button
                                            onClick={handleHideSelected}
                                            disabled={!selectedIds.length || bulkBlacklist.isPending}
                                            className={`flex items-center gap-2 px-3 py-2 rounded-xl border transition-all ${selectedIds.length && !bulkBlacklist.isPending
                                                ? 'bg-[#ff2a6d]/20 border-[#ff2a6d]/40 text-white hover:bg-[#ff2a6d]/30'
                                                : 'bg-white/5 border-white/10 text-white/40 cursor-not-allowed'
                                                }`}
                                        >
                                            <Shield className="w-4 h-4" />
                                            {bulkBlacklist.isPending ? 'Скрываю...' : `Скрыть (${selectedIds.length})`}
                                        </button>
                                        <button
                                            onClick={handleCancelSelection}
                                            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-white/10 text-white/70 hover:text-white hover:border-white/40 transition-all"
                                        >
                                            <X className="w-4 h-4" /> Отмена
                                        </button>
                                    </>
                                ) : (
                                    <button
                                        onClick={toggleSelectionMode}
                                        className="flex items-center gap-2 px-3 py-2 rounded-xl border border-white/10 text-white/70 hover:text-white hover:border-white/40 transition-all"
                                    >
                                        <CheckSquare className="w-4 h-4" /> Массовое скрытие
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Grid: no gaps between cards */}
                        <div className="flex flex-wrap">
                            {models.map((model: any) => (
                                <div
                                    key={model.id}
                                    style={{ width: cardSize }}
                                    className="shrink-0"
                                >
                                    <ModelCard
                                        model={model}
                                        selectionMode={selectionMode}
                                        selected={selectedIds.includes(model.id)}
                                        onSelectionToggle={(checked) => handleSelectionChange(model.id, checked)}
                                        display={displaySettings}
                                    />
                                </div>
                            ))}
                        </div>

                        {/* Pagination */}
                        {pagination && pagination.totalPages > 1 && (
                            <div className="flex items-center justify-center gap-4 pt-6 pb-4">
                                <button
                                    onClick={() => setFilters(prev => ({ ...prev, page: (prev.page || 1) - 1 }))}
                                    disabled={pagination.page <= 1}
                                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                                >
                                    <ChevronLeft className="w-4 h-4" /> Prev
                                </button>
                                <div className="flex items-center gap-2">
                                    {Array.from({ length: Math.min(5, pagination.totalPages) }, (_, i) => {
                                        const pageNum = i + 1;
                                        const isActive = pageNum === pagination.page;
                                        return (
                                            <button
                                                key={pageNum}
                                                onClick={() => setFilters(prev => ({ ...prev, page: pageNum }))}
                                                className={`w-10 h-10 rounded-xl text-sm font-bold transition-all ${
                                                    isActive
                                                        ? 'bg-[#ff2a6d] text-white shadow-[0_0_15px_rgba(255,42,109,0.4)]'
                                                        : 'bg-white/5 text-white/60 border border-white/10 hover:bg-white/10 hover:text-white'
                                                }`}
                                            >
                                                {pageNum}
                                            </button>
                                        );
                                    })}
                                    {pagination.totalPages > 5 && (
                                        <span className="text-white/40 px-2">... {pagination.totalPages}</span>
                                    )}
                                </div>
                                <button
                                    onClick={() => setFilters(prev => ({ ...prev, page: (prev.page || 1) + 1 }))}
                                    disabled={pagination.page >= pagination.totalPages}
                                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                                >
                                    Next <ChevronRight className="w-4 h-4" />
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

function FilterIcon({ icon, title, active, onClick }: { icon: React.ReactNode; title: string; active: boolean; onClick: () => void }) {
    return (
        <button
            onClick={onClick}
            title={title}
            className={`flex items-center justify-center w-9 h-9 rounded-xl border transition-all ${active
                ? 'bg-[#ff2a6d]/20 border-[#ff2a6d]/50 text-[#ff2a6d]'
                : 'bg-white/5 border-white/10 text-white/60 hover:text-white hover:border-white/30'
                }`}
        >
            {icon}
        </button>
    );
}

function FilterBtn({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
    return (
        <button
            onClick={onClick}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl text-[11px] font-bold transition-all border ${active
                ? 'bg-[#ff2a6d]/10 text-white border-[#ff2a6d]/30 shadow-[0_0_15px_rgba(255,42,109,0.1)]'
                : 'bg-transparent text-white/40 border-white/10 hover:bg-white/5 hover:text-white/70'
                }`}
        >
            {label}
        </button>
    );
}
