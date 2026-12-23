import { useState } from 'react';
import { Loader2, Star, Video, Plus, Crown, Radio, Circle } from 'lucide-react';
import { ModelCard } from '@/components/ModelCard';
import { useTopModels, useAddTopModelByUsername, type TopModelItem } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export default function TopModels() {
    const { data: topModels, isLoading, isError } = useTopModels();
    const addTopModel = useAddTopModelByUsername();
    const { toast } = useToast();
    const [usernameInput, setUsernameInput] = useState('');
    const [activeTab, setActiveTab] = useState<'online' | 'offline'>('online');

    const handleAddUsername = (e: React.FormEvent) => {
        e.preventDefault();
        const username = usernameInput.trim();
        if (!username) return;

        addTopModel.mutate(username, {
            onSuccess: () => {
                toast({ title: '⭐ Модель добавлена в ТОП' });
                setUsernameInput('');
            },
            onError: () => {
                toast({ title: '❌ Ошибка', description: 'Не удалось добавить модель', variant: 'destructive' });
            }
        });
    };

    // Сортируем модели: онлайн первыми
    const sortedTopModels = Array.isArray(topModels)
        ? [...topModels].sort((a: TopModelItem, b: TopModelItem) => {
            if (a.model.isOnline && !b.model.isOnline) return -1;
            if (!a.model.isOnline && b.model.isOnline) return 1;
            return b.model.followers - a.model.followers;
        })
        : [];

    return (
        <div className="flex flex-col gap-5">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold flex items-center gap-2">
                        <Crown className="w-6 h-6 text-yellow-400 fill-current" />
                        ТОП Модели
                    </h1>
                    <p className="text-sm text-muted-foreground mt-0.5">Автоматическая запись при выходе онлайн</p>
                </div>

                <div className="flex items-center gap-3">
                    <form onSubmit={handleAddUsername} className="flex gap-2 relative z-10">
                        <Input
                            placeholder="Ник модели..."
                            value={usernameInput}
                            onChange={(e) => setUsernameInput(e.target.value)}
                            className="bg-background/50 border-white/10 w-full sm:w-48"
                        />
                        <Button type="submit" variant="secondary" disabled={addTopModel.isPending || !usernameInput.trim()}>
                            {addTopModel.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4 mr-1" />}
                            Добавить
                        </Button>
                    </form>
                </div>
            </div>

            {/* Info card */}
            {Array.isArray(topModels) && topModels.length > 0 && (
                <div className="p-4 rounded-2xl" style={{ background: 'hsla(45, 50%, 12%, 0.4)', border: '1px solid hsla(45, 50%, 30%, 0.3)' }}>
                    <div className="flex items-start gap-3">
                        <Crown className="w-5 h-5 text-yellow-400 mt-0.5 shrink-0" />
                        <div>
                            <p className="text-sm font-medium text-yellow-300">Как работает ТОП список</p>
                            <p className="text-xs text-muted-foreground mt-1">
                                Модели из ТОП списка автоматически начинают записываться, как только появляются онлайн.
                                Не требуется ручной запуск — воркер проверяет статус каждые 20 секунд.
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {isLoading ? (
                <div className="flex py-24 justify-center">
                    <Loader2 className="h-8 w-8 animate-spin" style={{ color: 'hsl(45, 90%, 60%)' }} />
                </div>
            ) : isError ? (
                <p className="text-red-400">Ошибка загрузки ТОП моделей.</p>
            ) : !Array.isArray(topModels) || topModels.length === 0 ? (
                <div className="text-center py-24 flex flex-col items-center gap-5 rounded-2xl" style={{ border: '1px dashed hsla(217, 25%, 22%, 0.5)' }}>
                    <div className="w-20 h-20 rounded-full flex items-center justify-center" style={{ background: 'hsla(45, 50%, 10%, 0.5)' }}>
                        <Crown className="h-10 w-10 text-yellow-400/30" />
                    </div>
                    <div>
                        <h3 className="text-lg font-semibold">ТОП список пуст</h3>
                        <p className="text-sm text-muted-foreground mt-1">Добавляйте VIP моделей для авто-записи</p>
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
                                {sortedTopModels.filter((t: TopModelItem) => t.model.isOnline).length}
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
                                {sortedTopModels.filter((t: TopModelItem) => !t.model.isOnline).length}
                            </span>
                        </button>
                    </div>

                    {/* Online models */}
                    {activeTab === 'online' && (
                        <div className="space-y-6">
                            {/* Online and Recording */}
                            {sortedTopModels.filter((t: TopModelItem) => t.model.isOnline || t.model.lastRecordingStatus === 'recording').length > 0 ? (
                                <>
                                    {/* Recording now */}
                                    {sortedTopModels.filter((t: TopModelItem) => t.model.lastRecordingStatus === 'recording').length > 0 && (
                                        <div>
                                            <div className="flex items-center gap-2 mb-3">
                                                <Video className="w-4 h-4 text-red-400" />
                                                <h2 className="text-sm font-semibold text-red-400">Сейчас записываются</h2>
                                                <span className="text-xs text-muted-foreground">({sortedTopModels.filter((t: TopModelItem) => t.model.lastRecordingStatus === 'recording').length})</span>
                                            </div>
                                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                                                {sortedTopModels.filter((t: TopModelItem) => t.model.lastRecordingStatus === 'recording').map((top: TopModelItem) => (
                                                    <div key={top.model.id} className="relative">
                                                        <ModelCard model={{ ...top.model, isTopModel: true }} />
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Online only */}
                                    {sortedTopModels.filter((t: TopModelItem) => t.model.isOnline && t.model.lastRecordingStatus !== 'recording').length > 0 && (
                                        <div>
                                            <div className="flex items-center gap-2 mb-3">
                                                <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                                                <h2 className="text-sm font-semibold text-green-400">Сейчас онлайн</h2>
                                                <span className="text-xs text-muted-foreground">({sortedTopModels.filter((t: TopModelItem) => t.model.isOnline && t.model.lastRecordingStatus !== 'recording').length})</span>
                                            </div>
                                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                                                {sortedTopModels.filter((t: TopModelItem) => t.model.isOnline && t.model.lastRecordingStatus !== 'recording').map((top: TopModelItem) => (
                                                    <div key={top.model.id} className="relative">
                                                        <ModelCard model={{ ...top.model, isTopModel: true }} />
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </>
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
                        <div>
                            {sortedTopModels.filter((t: TopModelItem) => !t.model.isOnline && t.model.lastRecordingStatus !== 'recording').length > 0 ? (
                                <div>
                                    <div className="flex items-center gap-2 mb-3">
                                        <Star className="w-4 h-4 text-yellow-400" />
                                        <h2 className="text-sm font-semibold text-yellow-400">Оффлайн (ожидание)</h2>
                                        <span className="text-xs text-muted-foreground">({sortedTopModels.filter((t: TopModelItem) => !t.model.isOnline && t.model.lastRecordingStatus !== 'recording').length})</span>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                                        {sortedTopModels.filter((t: TopModelItem) => !t.model.isOnline && t.model.lastRecordingStatus !== 'recording').map((top: TopModelItem) => (
                                            <div key={top.model.id} className="relative">
                                                <ModelCard model={{ ...top.model, isTopModel: true }} />
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ) : (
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
                            { icon: <Crown className="w-4 h-4" />, val: topModels.length, label: 'Всего в ТОП', color: '#facc15' },
                            { icon: <Video className="w-4 h-4" />, val: topModels.filter((t: TopModelItem) => t.model.lastRecordingStatus === 'recording').length, label: 'Сейчас записываются', color: '#f87171' },
                            { icon: <div className="w-2 h-2 rounded-full bg-green-500" />, val: topModels.filter((t: TopModelItem) => t.model.isOnline).length, label: 'Сейчас онлайн', color: '#4ade80' },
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
