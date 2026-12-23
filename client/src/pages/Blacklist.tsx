import { Loader2, ShieldX, ShieldCheck, Search } from 'lucide-react';
import { ModelCard } from '@/components/ModelCard';
import { useBlacklist, useToggleBlacklist, type BlacklistItem } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { useState } from 'react';

export default function Blacklist() {
    const { data: blacklist, isLoading, isError } = useBlacklist();
    const toggleBlacklist = useToggleBlacklist();
    const { toast } = useToast();
    const [search, setSearch] = useState('');

    const handleRestore = (modelId: string, username: string) => {
        toggleBlacklist.mutate(
            { modelId, isBlacklisted: true },
            {
                onSuccess: () => toast({ title: `✅ ${username} восстановлен` })
            }
        );
    };

    const filtered = Array.isArray(blacklist)
        ? blacklist.filter((item: BlacklistItem) =>
            !search || item.model.username.toLowerCase().includes(search.toLowerCase())
        )
        : [];

    return (
        <div className="flex flex-col gap-5">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold flex items-center gap-2">
                        <ShieldX className="w-6 h-6 text-red-400" />
                        Блеклист
                    </h1>
                    <p className="text-sm text-muted-foreground mt-0.5">Модели, скрытые из каталога навсегда</p>
                </div>
                {Array.isArray(blacklist) && blacklist.length > 0 && (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl w-fit" style={{ background: 'hsla(0, 60%, 15%, 0.4)', border: '1px solid hsla(0, 60%, 30%, 0.3)' }}>
                        <ShieldX className="w-4 h-4 text-red-400" />
                        <span className="text-xs text-red-400 font-medium">{Array.isArray(blacklist) ? blacklist.length : 0} скрыто</span>
                    </div>
                )}
            </div>

            {isLoading ? (
                <div className="flex py-24 justify-center">
                    <Loader2 className="h-8 w-8 animate-spin text-red-400" />
                </div>
            ) : isError ? (
                <p className="text-red-400">Ошибка загрузки блеклиста.</p>
            ) : !Array.isArray(blacklist) || blacklist.length === 0 ? (
                <div className="text-center py-24 flex flex-col items-center gap-5 rounded-2xl" style={{ border: '1px dashed hsla(217, 25%, 22%, 0.5)' }}>
                    <div className="w-20 h-20 rounded-full flex items-center justify-center" style={{ background: 'hsla(140, 50%, 10%, 0.5)' }}>
                        <ShieldCheck className="h-10 w-10 text-green-400/40" />
                    </div>
                    <div>
                        <h3 className="text-lg font-semibold">Блеклист пуст</h3>
                        <p className="text-sm text-muted-foreground mt-1">Скрывайте неинтересных моделей через кнопку 🛡 в каталоге</p>
                    </div>
                </div>
            ) : (
                <div className="flex flex-col gap-5">
                    {/* Search */}
                    <div className="relative">
                        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                        <input
                            type="text"
                            placeholder="Поиск в блеклисте..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="w-full pl-9 pr-4 py-2 rounded-xl text-sm focus:outline-none"
                            style={{ background: 'hsl(222, 22%, 11%)', border: '1px solid hsla(217, 25%, 22%, 0.6)', color: '#e2e8f0' }}
                        />
                    </div>

                    {/* Info */}
                    <div className="p-3 rounded-xl flex items-center gap-2" style={{ background: 'hsla(0, 60%, 12%, 0.3)', border: '1px solid hsla(0, 60%, 25%, 0.3)' }}>
                        <ShieldX className="w-4 h-4 text-red-400 shrink-0" />
                        <p className="text-xs text-red-300">
                            Нажмите на карточку модели и выберите 🛡 чтобы восстановить её в каталог.
                            Всего скрыто: <span className="font-semibold">{blacklist.length}</span>
                        </p>
                    </div>

                    {/* Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                        {filtered.map((item: BlacklistItem) => (
                            <div key={item.model.id} className="relative" style={{ opacity: 0.65 }}>
                                <ModelCard model={{ ...item.model, isBlacklisted: true }} />
                                {/* Restore overlay at top */}
                                <div className="absolute top-0 left-0 right-0 flex justify-end p-2 z-10">
                                    <button
                                        onClick={() => handleRestore(item.model.id, item.model.username)}
                                        className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium transition-all"
                                        style={{ background: 'hsla(140, 60%, 15%, 0.9)', border: '1px solid hsla(140, 60%, 30%, 0.5)', color: '#4ade80', backdropFilter: 'blur(4px)' }}
                                        title="Восстановить"
                                    >
                                        <ShieldCheck className="w-3 h-3" /> Восст.
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>

                    {filtered.length === 0 && search && (
                        <div className="text-center py-8 text-muted-foreground text-sm">
                            Ничего не найдено по запросу «{search}»
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
