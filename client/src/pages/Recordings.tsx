import {
    Loader2, Video, Calendar, HardDrive, AlertCircle,
    Clock, Square, Trash2, ExternalLink, Play,
    CheckCircle2, XCircle, Timer
} from 'lucide-react';
import { useRecordings, useStopRecording, useDeleteRecording } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { useState } from 'react';

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
    recording: { label: 'ЗАПИСЬ', color: '#ef4444', bg: 'hsla(0, 70%, 15%, 0.5)', icon: <span className="w-2 h-2 rounded-full bg-red-500 rec-dot inline-block" /> },
    waiting: { label: 'ОЖИДАНИЕ', color: '#f97316', bg: 'hsla(25, 70%, 15%, 0.5)', icon: <Timer className="w-3 h-3" /> },
    processing: { label: 'ОБРАБОТКА', color: '#3b82f6', bg: 'hsla(220, 70%, 15%, 0.5)', icon: <Loader2 className="w-3 h-3 animate-spin" /> },
    completed: { label: 'ГОТОВО', color: '#22c55e', bg: 'hsla(140, 60%, 12%, 0.5)', icon: <CheckCircle2 className="w-3 h-3" /> },
    stopped: { label: 'ОСТАНОВЛЕНО', color: '#6b7280', bg: 'hsla(217, 10%, 15%, 0.5)', icon: <Square className="w-3 h-3" /> },
    error: { label: 'ОШИБКА', color: '#ef4444', bg: 'hsla(0, 70%, 12%, 0.5)', icon: <XCircle className="w-3 h-3" /> },
};

const formatSize = (bytes: number) => {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

const formatDuration = (start: string, end?: string) => {
    const s = new Date(start).getTime();
    const e = end ? new Date(end).getTime() : Date.now();
    const diff = Math.floor((e - s) / 1000);
    const h = Math.floor(diff / 3600);
    const m = Math.floor((diff % 3600) / 60);
    const sec = diff % 60;
    if (h > 0) return `${h}ч ${m}м`;
    if (m > 0) return `${m}м ${sec}с`;
    return `${sec}с`;
};

const formatFileSize = (bytes: number) => {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

const getVideoUrl = (filePath: string) => {
    if (!filePath) return '';
    const normalized = filePath.replace(/\\/g, '/');
    const searchStr = '/recordings/';
    const index = normalized.lastIndexOf(searchStr);
    if (index === -1) {
        const parts = normalized.split('/');
        const filename = parts.pop();
        const modelDir = parts.pop();
        return `/recordings/${modelDir}/${filename}`;
    }
    const relative = normalized.substring(index + searchStr.length);
    return `/recordings/${relative}`;
};

export default function Recordings() {
    const { data: recordings, isLoading, isError } = useRecordings({
        refetchInterval: (data: any) =>
            Array.isArray(data) && data.some((j: any) => ['recording', 'waiting'].includes(j.status)) ? 3000 : 10000
    });
    const stopRecording = useStopRecording();
    const deleteRecording = useDeleteRecording();
    const { toast } = useToast();
    const [playingVideo, setPlayingVideo] = useState<{ url: string; title: string } | null>(null);
    const [hoverPreview, setHoverPreview] = useState<string | null>(null);
    const [filterStatus, setFilterStatus] = useState<string>('all');
    const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

    const handleStop = (id: string) => {
        stopRecording.mutate(id, {
            onSuccess: () => toast({ title: '⏹ Запись остановлена' })
        });
    };

    const handleDelete = (id: string) => {
        if (confirmDelete === id) {
            deleteRecording.mutate(id, {
                onSuccess: () => { toast({ title: '🗑 Задача удалена' }); setConfirmDelete(null); }
            });
        } else {
            setConfirmDelete(id);
            setTimeout(() => setConfirmDelete(null), 3000);
        }
    };

    const recs = Array.isArray(recordings) ? recordings : [];
    const filtered = filterStatus === 'all' ? recs : recs.filter((j: any) => j.status === filterStatus);

    const activeCount = recs.filter((j: any) => j.status === 'recording').length;
    const waitingCount = recs.filter((j: any) => j.status === 'waiting').length;
    const completedCount = recs.filter((j: any) => j.status === 'completed').length;
    const totalSize = recs.reduce((acc: number, j: any) => acc + (j.fileSize || 0), 0);

    return (
        <div className="flex flex-col gap-5">
            {/* Header */}
            <div>
                <h1 className="text-2xl font-bold flex items-center gap-2">
                    <Video className="w-6 h-6" style={{ color: 'hsl(340, 90%, 60%)' }} />
                    Записи
                </h1>
                <p className="text-sm text-muted-foreground mt-0.5">Управление захватом трансляций</p>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                    { label: 'Записывается', val: activeCount, color: '#ef4444', icon: <span className="w-2.5 h-2.5 rounded-full bg-red-500 rec-dot" /> },
                    { label: 'Ожидание', val: waitingCount, color: '#f97316', icon: <Timer className="w-4 h-4" /> },
                    { label: 'Завершено', val: completedCount, color: '#22c55e', icon: <CheckCircle2 className="w-4 h-4" /> },
                    { label: 'Всего данных', val: formatSize(totalSize), color: '#60a5fa', icon: <HardDrive className="w-4 h-4" />, isString: true },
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

            {/* Filter tabs */}
            <div className="flex gap-2 flex-wrap">
                {[
                    { key: 'all', label: 'Все' },
                    { key: 'recording', label: '🔴 Запись' },
                    { key: 'waiting', label: '⏳ Ожидание' },
                    { key: 'completed', label: '✅ Готово' },
                    { key: 'error', label: '❌ Ошибки' },
                ].map(tab => (
                    <button
                        key={tab.key}
                        onClick={() => setFilterStatus(tab.key)}
                        className="px-3 py-1.5 rounded-xl text-xs font-medium transition-all"
                        style={filterStatus === tab.key
                            ? { background: 'hsla(340, 70%, 25%, 0.6)', border: '1px solid hsla(340, 80%, 55%, 0.5)', color: 'hsl(340, 90%, 80%)' }
                            : { background: 'hsla(217, 25%, 13%, 0.8)', border: '1px solid hsla(217, 25%, 22%, 0.5)', color: '#94a3b8' }}>
                        {tab.label}
                        {tab.key !== 'all' && recs.filter((j: any) => j.status === tab.key).length > 0 && (
                            <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: 'hsla(0,0%,100%,0.1)' }}>
                                {recs.filter((j: any) => j.status === tab.key).length}
                            </span>
                        )}
                    </button>
                ))}
            </div>

            {isLoading ? (
                <div className="flex py-24 justify-center">
                    <Loader2 className="h-8 w-8 animate-spin" style={{ color: 'hsl(340, 90%, 60%)' }} />
                </div>
            ) : isError ? (
                <p className="text-red-400">Ошибка загрузки истории записей.</p>
            ) : filtered.length === 0 ? (
                <div className="text-center py-24 flex flex-col items-center gap-5 rounded-2xl" style={{ border: '1px dashed hsla(217, 25%, 22%, 0.5)' }}>
                    <div className="w-20 h-20 rounded-full flex items-center justify-center" style={{ background: 'hsla(340, 50%, 10%, 0.5)' }}>
                        <Video className="h-10 w-10 opacity-30" style={{ color: 'hsl(340, 90%, 60%)' }} />
                    </div>
                    <div>
                        <h3 className="text-lg font-semibold">Записей нет</h3>
                        <p className="text-sm text-muted-foreground mt-1">
                            {filterStatus === 'all'
                                ? 'Запускайте запись из каталога или включите авто-запись для избранных моделей'
                                : `Нет записей со статусом «${STATUS_CONFIG[filterStatus]?.label || filterStatus}»`
                            }
                        </p>
                    </div>
                </div>
            ) : (
                <div className="flex flex-col gap-3">
                    {filtered.map((job: any) => {
                        const status = STATUS_CONFIG[job.status] || STATUS_CONFIG.error;
                        return (
                            <div
                                key={job.id}
                                className="rounded-2xl overflow-hidden transition-all"
                                style={{
                                    background: 'hsl(222, 22%, 11%)',
                                    border: job.status === 'recording'
                                        ? '1px solid hsla(0, 70%, 40%, 0.4)'
                                        : '1px solid hsla(217, 25%, 18%, 0.7)',
                                    borderLeft: `4px solid ${status.color}`,
                                }}
                            >
                                <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                                    {/* Left: preview + info */}
                                    <div className="flex items-center gap-4">
                                        {/* Thumbnail */}
                                        <div className="relative w-20 h-20 rounded-xl overflow-hidden flex-shrink-0 flex items-center justify-center cursor-pointer group/thumb"
                                            style={{ background: 'hsla(217, 25%, 15%, 0.8)' }}
                                            onClick={() => (job.status === 'completed' || job.status === 'recording') && job.filePath && setPlayingVideo({ url: getVideoUrl(job.filePath), title: `${job.model?.username} · ${new Date(job.createdAt).toLocaleDateString('ru')}` })}
                                            onMouseEnter={() => (job.status === 'completed' || job.status === 'recording') && job.filePath && setHoverPreview(getVideoUrl(job.filePath))}
                                            onMouseLeave={() => setHoverPreview(null)}>
                                            {job.model?.image ? (
                                                <>
                                                    <img 
                                                        src={job.model.image} 
                                                        alt={job.model?.username || 'Model'}
                                                        className="w-full h-full object-cover"
                                                        onError={(e) => {
                                                            e.currentTarget.style.display = 'none';
                                                            const fallback = e.currentTarget.nextElementSibling as HTMLElement;
                                                            if (fallback) fallback.style.display = 'flex';
                                                        }}
                                                    />
                                                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 transition-opacity" style={{ background: 'hsla(0,0%,0%,0.6)' }}>
                                                        <Play className="w-5 h-5 text-white fill-current" />
                                                    </div>
                                                    {job.status === 'recording' && (
                                                        <div className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500 rec-dot animate-pulse" />
                                                    )}
                                                </>
                                            ) : job.status === 'recording' ? (
                                                <div className="flex flex-col items-center gap-1">
                                                    <span className="w-3 h-3 rounded-full bg-red-500 rec-dot animate-pulse" />
                                                    <span className="text-[8px] text-red-400 font-bold">LIVE</span>
                                                </div>
                                            ) : (job.status === 'completed' || job.status === 'recording') ? (
                                                <>
                                                    <Play className="w-5 h-5 text-muted-foreground" />
                                                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 transition-opacity" style={{ background: 'hsla(0,0%,0%,0.6)' }}>
                                                        <Play className="w-5 h-5 text-white fill-current" />
                                                    </div>
                                                    {job.status === 'recording' && (
                                                        <div className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500 rec-dot animate-pulse" />
                                                    )}
                                                </>
                                            ) : (
                                                <Video className="w-5 h-5 text-muted-foreground opacity-40" />
                                            )}

                                            {/* Video preview on hover */}
                                            {hoverPreview === getVideoUrl(job.filePath) && job.filePath && (
                                                <video
                                                    src={getVideoUrl(job.filePath)}
                                                    className="absolute inset-0 w-full h-full object-cover"
                                                    muted
                                                    loop
                                                    autoPlay
                                                    playsInline
                                                    preload="metadata"
                                                />
                                            )}
                                        </div>

                                        {/* Info */}
                                        <div>
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <h3 className="font-semibold text-sm">
                                                    {job.model?.username || 'Неизвестная модель'}
                                                </h3>
                                                <span className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold" style={{ background: status.bg, color: status.color }}>
                                                    {status.icon}
                                                    <span className="ml-1">{status.label}</span>
                                                </span>
                                            </div>
                                            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-xs text-muted-foreground">
                                                <span className="flex items-center gap-1">
                                                    <Calendar className="w-3 h-3" />
                                                    {new Date(job.createdAt).toLocaleString('ru')}
                                                </span>
                                                {job.startTime && (
                                                    <span className="flex items-center gap-1">
                                                        <Clock className="w-3 h-3" />
                                                        {formatDuration(job.startTime, job.endTime)}
                                                    </span>
                                                )}
                                                {job.fileSize > 0 && (
                                                    <span className="flex items-center gap-1">
                                                        <HardDrive className="w-3 h-3" />
                                                        {formatFileSize(job.fileSize)}
                                                    </span>
                                                )}
                                                {job.status === 'recording' && (
                                                    <span className="flex items-center gap-1 text-red-400 animate-pulse">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-red-500" /> Запись в прогрессе...
                                                    </span>
                                                    {job.filePath && (
                                                        <button
                                                            onClick={() => setPlayingVideo({ url: getVideoUrl(job.filePath), title: `${job.model?.username} · Запись в прогрессе` })}
                                                            className="ml-2 text-[10px] text-red-400 hover:text-red-500 transition-colors"
                                                            title="Посмотреть запись"
                                                        >
                                                            
                                                        </button>
                                                    )}
                                                )}
                                            </div>
                                            {job.filePath && (
                                                <p className="text-[10px] text-muted-foreground mt-0.5 truncate max-w-xs" title={job.filePath}>
                                                    {job.filePath.split('/').pop()}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    {/* Actions */}
                                    <div className="flex items-center gap-2 shrink-0">
                                        {(job.status === 'recording' || job.status === 'waiting') && (
                                            <button onClick={() => handleStop(job.id)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all"
                                                style={{ background: 'hsla(0, 70%, 20%, 0.5)', border: '1px solid hsla(0, 70%, 35%, 0.5)', color: '#f87171' }}>
                                                <Square className="w-3.5 h-3.5" /> Стоп
                                            </button>
                                        )}
                                        {job.status === 'completed' && job.filePath && (
                                            <button onClick={() => setPlayingVideo({ url: getVideoUrl(job.filePath), title: `${job.model?.username} · ${new Date(job.createdAt).toLocaleDateString('ru')}` })}
                                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all"
                                                style={{ background: 'hsla(140, 60%, 15%, 0.5)', border: '1px solid hsla(140, 60%, 30%, 0.5)', color: '#4ade80' }}>
                                                <Play className="w-3.5 h-3.5 fill-current" /> Смотреть
                                            </button>
                                        )}
                                        {job.status === 'recording' && job.filePath && (
                                            <button onClick={() => setPlayingVideo({ url: getVideoUrl(job.filePath), title: `${job.model?.username} · Запись в прогрессе` })}
                                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all"
                                                style={{ background: 'hsla(0, 70%, 20%, 0.5)', border: '1px solid hsla(0, 70%, 35%, 0.5)', color: '#f87171' }}>
                                                <Play className="w-3.5 h-3.5 fill-current" /> Прямой эфир
                                            </button>
                                        )}
                                        {job.filePath && (
                                            <a href={getVideoUrl(job.filePath)} download target="_blank" rel="noreferrer">
                                                <button className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs transition-all"
                                                    style={{ background: 'hsla(217, 25%, 14%, 0.6)', border: '1px solid hsla(217, 25%, 22%, 0.5)', color: '#94a3b8' }}>
                                                    <ExternalLink className="w-3.5 h-3.5" />
                                                </button>
                                            </a>
                                        )}
                                        <button onClick={() => handleDelete(job.id)}
                                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs transition-all"
                                            style={confirmDelete === job.id
                                                ? { background: 'hsla(0, 70%, 20%, 0.6)', border: '1px solid hsla(0, 70%, 40%, 0.5)', color: '#f87171' }
                                                : { background: 'hsla(217, 25%, 14%, 0.6)', border: '1px solid hsla(217, 25%, 22%, 0.5)', color: '#6b7280' }}
                                            title={confirmDelete === job.id ? 'Нажмите ещё раз для подтверждения' : 'Удалить'}>
                                            <Trash2 className="w-3.5 h-3.5" />
                                            {confirmDelete === job.id && <span className="ml-1">Точно?</span>}
                                        </button>
                                    </div>
                                </div>

                                {/* Error log */}
                                {job.status === 'error' && (job.log || job.segments?.[0]?.error) && (
                                    <div className="px-4 pb-3 flex items-start gap-2 text-xs" style={{ color: '#f87171' }}>
                                        <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                                        <span className="font-mono text-[10px] break-all">{job.log || job.segments[0]?.error}</span>
                                        {job.segments?.[0]?.errorStage && (
                                            <span className="text-[8px] ml-2 text-red-400">{job.segments[0].errorStage}</span>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Video player modal */}
            {playingVideo && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)' }}
                    onClick={() => setPlayingVideo(null)}>
                    <div className="w-full max-w-5xl rounded-2xl overflow-hidden" style={{ border: '1px solid hsla(217, 25%, 22%, 0.6)' }} onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between px-4 py-3" style={{ background: 'hsl(222, 25%, 10%)' }}>
                            <div className="flex items-center gap-2">
                                <Video className="w-4 h-4 text-muted-foreground" />
                                <span className="text-sm font-medium">{playingVideo.title}</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <a href={playingVideo.url} target="_blank" download className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs" style={{ background: 'hsla(217, 25%, 16%, 0.8)', color: '#94a3b8' }}>
                                    <ExternalLink className="w-3 h-3" /> Скачать
                                </a>
                                <button onClick={() => setPlayingVideo(null)} className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors" style={{ background: 'hsla(217, 25%, 18%, 0.6)' }}>
                                    ✕
                                </button>
                            </div>
                        </div>
                        <div className="aspect-video bg-black">
                            <video src={playingVideo.url} controls autoPlay className="w-full h-full" />
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
