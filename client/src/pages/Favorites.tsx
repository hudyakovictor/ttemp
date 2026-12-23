import { useState } from 'react';
import { Loader2, Heart, Zap, Video, Plus, Radio, Circle } from 'lucide-react';
import { ModelCard } from '@/components/ModelCard';
import { useFavorites, useAddFavoriteByUsername, type FavoriteItem } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export default function Favorites() {
    const { data: favorites, isLoading, isError } = useFavorites();
    const addFavorite = useAddFavoriteByUsername();
    const { toast } = useToast();
    const [usernameInput, setUsernameInput] = useState('');
    const [activeTab, setActiveTab] = useState<'online' | 'offline'>('online');
    
    

    const handleAddUsername = (e: React.FormEvent) => {
        e.preventDefault();
        const username = usernameInput.trim();
        if (!username) return;

        addFavorite.mutate(username, {
            onSuccess: () => {
                toast({ title: '✅ Модель добавлена в избранное' });
                setUsernameInput('');
            },
            onError: () => {
                toast({ title: '❌ Ошибка', description: 'Не удалось добавить модель', variant: 'destructive' });
            }
        });
    };

    const autoRecordCount = Array.isArray(favorites) ? favorites.filter((f: FavoriteItem) => f.autoRecord).length : 0;

    // Сортируем модели: онлайн первыми, потом остальные
    const sortedFavorites = Array.isArray(favorites) 
        ? [...favorites].sort((a: FavoriteItem, b: FavoriteItem) => {
            // Онлайн модели всегда первыми
            if (a.model.isOnline && !b.model.isOnline) return -1;
            if (!a.model.isOnline && b.model.isOnline) return 1;
            // Внутри групп сортируем по фолловерам (убывание)
            return b.model.followers - a.model.followers;
        })
        : [];

    return (
        <div className="flex flex-col gap-5">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold flex items-center gap-2">
                        <Heart className="w-6 h-6 text-pink-400 fill-current" />
                        Избранное
                    </h1>
                    <p className="text-sm text-muted-foreground mt-0.5">Отслеживаемые модели с авто-записью</p>
                </div>
                
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <form onSubmit={handleAddUsername} className="flex gap-2 relative z-10">
                        <Input 
                            placeholder="Ник модели..." 
                            value={usernameInput}
                            onChange={(e) => setUsernameInput(e.target.value)}
                            className="bg-background/50 border-white/10 w-full sm:w-48"
                        />
                        <Button type="submit" variant="secondary" disabled={addFavorite.isPending || !usernameInput.trim()}>
                            {addFavorite.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4 mr-1" />}
                            Добавить
                        </Button>
                    </form>

                    {autoRecordCount > 0 && (
                        <div className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl w-fit" style={{ background: 'hsla(340, 70%, 15%, 0.5)', border: '1px solid hsla(340, 70%, 35%, 0.4)' }}>
                            <Zap className="w-4 h-4 text-pink-400" />
                            <span className="text-xs text-pink-400 font-medium">{autoRecordCount} с авто-записью</span>
                        </div>
                    )}
                </div>
            </div>

            {/* Info card */}
            {Array.isArray(favorites) && favorites.length > 0 && (
                <div className="p-4 rounded-2xl" style={{ background: 'hsla(270, 50%, 12%, 0.4)', border: '1px solid hsla(270, 50%, 30%, 0.3)' }}>
                    <div className="flex items-start gap-3">
                        <Zap className="w-5 h-5 text-purple-400 mt-0.5 shrink-0" />
                        <div>
                            <p className="text-sm font-medium text-purple-300">Как работает авто-запись</p>
                            <p className="text-xs text-muted-foreground mt-1">
                                Включите ⚡ для модели — воркер автоматически начнёт запись, как только она появится онлайн.
                                Следите за статусом в разделе «Записи».
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {isLoading ? (
                <div className="flex py-24 justify-center">
                    <Loader2 className="h-8 w-8 animate-spin" style={{ color: 'hsl(340, 90%, 60%)' }} />
                </div>
            ) : isError ? (
                <p className="text-red-400">Ошибка загрузки избранного.</p>
            ) : !Array.isArray(favorites) || favorites.length === 0 ? (
                <div className="text-center py-24 flex flex-col items-center gap-5 rounded-2xl" style={{ border: '1px dashed hsla(217, 25%, 22%, 0.5)' }}>
                    <div className="w-20 h-20 rounded-full flex items-center justify-center" style={{ background: 'hsla(340, 50%, 10%, 0.5)' }}>
                        <Heart className="h-10 w-10 text-pink-400/30" />
                    </div>
                    <div>
                        <h3 className="text-lg font-semibold">Избранное пусто</h3>
                        <p className="text-sm text-muted-foreground mt-1">Добавляйте модели через каталог, нажав ❤️</p>
                    </div>
                </div>
            ) : (
                <div>
                    {/* Tabs */}
                    <div className="flex items-center gap-2 mb-4 p-1 rounded-xl bg-white/5 border border-white/10 w-fit">
                        <button
                            onClick={() => setActiveTab('online')}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                                activeTab === 'online'
                                    ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                                    : 'text-white/60 hover:text-white hover:bg-white/5'
                            }`}
                        >
                            <Radio className="w-4 h-4" />
                            Онлайн
                            <span className="ml-1 px-1.5 py-0.5 text-[10px] rounded-full bg-green-500/20 text-green-400">
                                {sortedFavorites.filter((f: FavoriteItem) => f.model.isOnline).length}
                            </span>
                        </button>
                        <button
                            onClick={() => setActiveTab('offline')}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                                activeTab === 'offline'
                                    ? 'bg-white/10 text-white border border-white/20'
                                    : 'text-white/60 hover:text-white hover:bg-white/5'
                            }`}
                        >
                            <Circle className="w-4 h-4" />
                            Оффлайн
                            <span className="ml-1 px-1.5 py-0.5 text-[10px] rounded-full bg-white/10 text-white/60">
                                {sortedFavorites.filter((f: FavoriteItem) => !f.model.isOnline).length}
                            </span>
                        </button>
                    </div>

                    {/* Online models */}
                    {activeTab === 'online' && (
                        <div>
                            {sortedFavorites.filter((f: FavoriteItem) => f.model.isOnline).length > 0 ? (
                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                                    {sortedFavorites.filter((f: FavoriteItem) => f.model.isOnline).map((fav: FavoriteItem) => (
                                        <div key={fav.model.id} className="relative">
                                            <ModelCard model={{ ...fav.model, isFavorite: true, autoRecord: fav.autoRecord }} />
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-center py-16 flex flex-col items-center gap-3">
                                    <div className="w-16 h-16 rounded-full flex items-center justify-center bg-green-500/10">
                                        <Radio className="w-8 h-8 text-green-500/50" />
                                    </div>
                                    <p className="text-muted-foreground">Нет моделей онлайн</p>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Offline models */}
                    {activeTab === 'offline' && (
                        <div className="space-y-6">
                            {/* Auto-record models (offline) */}
                            {sortedFavorites.filter((f: FavoriteItem) => f.autoRecord && !f.model.isOnline).length > 0 && (
                                <div>
                                    <div className="flex items-center gap-2 mb-3">
                                        <Zap className="w-4 h-4 text-yellow-400" />
                                        <h2 className="text-sm font-semibold text-yellow-400">Авто-запись включена</h2>
                                        <span className="text-xs text-muted-foreground">({sortedFavorites.filter((f: FavoriteItem) => f.autoRecord && !f.model.isOnline).length})</span>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                                        {sortedFavorites.filter((f: FavoriteItem) => f.autoRecord && !f.model.isOnline).map((fav: FavoriteItem) => (
                                            <div key={fav.model.id} className="relative">
                                                <ModelCard model={{ ...fav.model, isFavorite: true, autoRecord: true }} />
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Other favorites (offline, no auto-record) */}
                            {sortedFavorites.filter((f: FavoriteItem) => !f.autoRecord && !f.model.isOnline).length > 0 && (
                                <div>
                                    <div className="flex items-center gap-2 mb-3">
                                        <Heart className="w-4 h-4 text-pink-400" />
                                        <h2 className="text-sm font-semibold text-pink-400">Отслеживаемые</h2>
                                        <span className="text-xs text-muted-foreground">({sortedFavorites.filter((f: FavoriteItem) => !f.autoRecord && !f.model.isOnline).length})</span>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                                        {sortedFavorites.filter((f: FavoriteItem) => !f.autoRecord && !f.model.isOnline).map((fav: FavoriteItem) => (
                                            <ModelCard key={fav.model.id} model={{ ...fav.model, isFavorite: true, autoRecord: false }} />
                                        ))}
                                    </div>
                                </div>
                            )}

                            {sortedFavorites.filter((f: FavoriteItem) => !f.model.isOnline).length === 0 && (
                                <div className="text-center py-16 flex flex-col items-center gap-3">
                                    <div className="w-16 h-16 rounded-full flex items-center justify-center bg-white/5">
                                        <Circle className="w-8 h-8 text-white/30" />
                                    </div>
                                    <p className="text-muted-foreground">Нет моделей оффлайн</p>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Stats */}
                    <div className="mt-6 grid grid-cols-3 gap-3">
                        {[
                            { icon: <Heart className="w-4 h-4" />, val: favorites.length, label: 'Всего в избранном', color: '#f472b6' },
                            { icon: <Zap className="w-4 h-4" />, val: autoRecordCount, label: 'Авто-запись', color: '#facc15' },
                            { icon: <Video className="w-4 h-4" />, val: favorites.filter((f: FavoriteItem) => f.model.lastRecordingStatus === 'recording').length, label: 'Сейчас записываются', color: '#f87171' },
                        ].map(s => (
                            <div key={s.label} className="p-4 rounded-2xl flex items-center gap-3" style={{ background: 'hsl(222, 22%, 11%)', border: '1px solid hsla(217, 25%, 18%, 0.7)' }}>
                                <span style={{ color: s.color }}>{s.icon}</span>
                                <div>
                                    <div className="text-xl font-bold" style={{ color: s.color }}>{s.val}</div>
                                    <div className="text-[10px] text-muted-foreground">{s.label}</div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
