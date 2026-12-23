import { Star, Video, Users, Heart, Zap, Shield, Check, Crown } from 'lucide-react';
import { useStartRecording, useToggleBlacklist, useToggleFavorite, useToggleAutoRecord, useToggleTopModel } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { useState, useRef, useEffect } from 'react';
import Hls from 'hls.js';
import type { CardDisplaySettings } from '@/hooks/useCardSettings';

interface ModelCardProps {
    model: {
        id: string;
        username: string;
        isFavorite?: boolean;
        isBlacklisted?: boolean;
        isTopModel?: boolean;
        isOnline?: boolean;
        roomTitle?: string;
        viewers: number;
        followers: number;
        image?: string;
        lastRecordingStatus?: string;
        gender?: string;
        age?: number;
        location?: string;
        isHd?: boolean;
        isNew?: boolean;
        autoRecord?: boolean;
        tags?: string[];
        onlineSince?: string;
    };
    selectionMode?: boolean;
    selected?: boolean;
    onSelectionToggle?: (checked: boolean) => void;
    display?: Partial<CardDisplaySettings>;
}

const formatFollowers = (n: number) => {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
    return String(n);
};

const isNewModel = (followers: number, isNew?: boolean) => isNew || followers < 2000;
const isRussian = (location?: string) => location && (
    location.toLowerCase().includes('russia') ||
    location.toLowerCase().includes('россия') ||
    location.toLowerCase().includes('russian')
);

const formatOnlineTime = (since?: string) => {
    if (!since) return null;
    const start = new Date(since).getTime();
    const now = Date.now();
    const diff = Math.floor((now - start) / 60000);
    if (diff < 0) return '0m';
    if (diff < 60) return `${diff}m`;
    const h = Math.floor(diff / 60);
    const m = diff % 60;
    return `${h}h ${m}m`;
};

export function ModelCard({ model, selectionMode = false, selected = false, onSelectionToggle, display }: ModelCardProps) {
    const { toast } = useToast();
    const toggleFavoriteMutation = useToggleFavorite();
    const toggleBlacklistMutation = useToggleBlacklist();
    const toggleTopModelMutation = useToggleTopModel();
    const startRecordingMutation = useStartRecording();
    const toggleAutoRecord = useToggleAutoRecord();
    const [imgError, setImgError] = useState(false);

    // Display settings (defaults to showing everything)
    const showAge = display?.showAge !== false;
    const showViewers = display?.showViewers !== false;
    const showFollowers = display?.showFollowers !== false;
    const showOnlineTime = display?.showOnlineTime !== false;
    const showBadges = display?.showBadges !== false;
    const showActions = display?.showActions !== false;
    const showLocation = display?.showLocation !== false;

    // Live Preview State
    const [liveUrl, setLiveUrl] = useState<string | null>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [showThumbnail, setShowThumbnail] = useState(false);
    const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const videoRef = useRef<HTMLVideoElement>(null);
    const hlsRef = useRef<Hls | null>(null);
    const isMountedRef = useRef(true);

    // FIXED: Cleanup on unmount
    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            if (hlsRef.current) {
                hlsRef.current.destroy();
                hlsRef.current = null;
            }
            if (hoverTimeoutRef.current) {
                clearTimeout(hoverTimeoutRef.current);
                hoverTimeoutRef.current = null;
            }
        };
    }, []);

    const handleMouseEnter = () => {
        if (model.isOnline) {
            // Show quick thumbnail JPEG immediately on hover (loads in ~0.2s from CDN)
            setShowThumbnail(true);
            // Also fetch HLS URL for video player after a short delay (runs in background)
            hoverTimeoutRef.current = setTimeout(async () => {
                try {
                    const res = await fetch(`/api/proxy/hls/${model.username}`);
                    const data = await res.json();
                    if (data.url && isMountedRef.current) {
                        setLiveUrl(data.url);
                    }
                } catch (e) {
                    console.error('Failed to get HLS URL', e);
                }
            }, 300);
        }
    };

    const handleMouseLeave = () => {
        setLiveUrl(null);
        setIsPlaying(false);
        setShowThumbnail(false);
        if (hoverTimeoutRef.current) {
            clearTimeout(hoverTimeoutRef.current);
            hoverTimeoutRef.current = null;
        }
        if (hlsRef.current) {
            hlsRef.current.destroy();
            hlsRef.current = null;
        }
    };

    useEffect(() => {
        if (liveUrl && videoRef.current) {
            if (Hls.isSupported()) {
                const hls = new Hls({ enableWorker: true, lowLatencyMode: true });
                hlsRef.current = hls;
                hls.loadSource(liveUrl);
                hls.attachMedia(videoRef.current);
                hls.on(Hls.Events.MANIFEST_PARSED, () => {
                    videoRef.current?.play().then(() => setIsPlaying(true)).catch(() => console.error("Autoplay prevented"));
                });
            } else if (videoRef.current.canPlayType('application/vnd.apple.mpegurl')) {
                // For Safari natively supporting HLS
                videoRef.current.src = liveUrl;
                videoRef.current.play().then(() => setIsPlaying(true)).catch(() => console.error("Autoplay prevented"));
            }
        }
        return () => {
            if (hlsRef.current) {
                hlsRef.current.destroy();
            }
        };
    }, [liveUrl]);

    // Handlers
    const handleToggleFavorite = (e: React.MouseEvent) => {
        e.preventDefault(); e.stopPropagation();
        toggleFavoriteMutation.mutate(
            { modelId: model.id, isFavorite: !!model.isFavorite },
            { onSuccess: () => toast({ title: model.isFavorite ? '💔 Убрано из избранного' : '❤️ Добавлено в избранное' }) }
        );
    };

    const handleToggleHide = (e: React.MouseEvent) => {
        e.preventDefault(); e.stopPropagation();
        toggleBlacklistMutation.mutate(
            { modelId: model.id, isBlacklisted: !!model.isBlacklisted },
            { onSuccess: () => toast({ title: model.isBlacklisted ? '✅ Восстановлено' : '🚫 Скрыто навсегда' }) }
        );
    };

    const handleRecord = (e: React.MouseEvent) => {
        e.preventDefault(); e.stopPropagation();
        startRecordingMutation.mutate(model.id, {
            onSuccess: () => toast({ title: '🔴 Запись запущена!' }),
            onError: (err: Error) => toast({ title: 'Ошибка записи', description: err.message, variant: "destructive" })
        });
    };

    const handleAutoRecord = (e: React.MouseEvent) => {
        e.preventDefault(); e.stopPropagation();
        if (!model.isFavorite) {
            toggleFavoriteMutation.mutate(
                { modelId: model.id, isFavorite: false },
                { onSuccess: () => toast({ title: '⚡ Авто-запись включена' }) }
            );
        } else {
            toggleAutoRecord.mutate(
                { modelId: model.id, autoRecord: !model.autoRecord },
                { onSuccess: () => toast({ title: model.autoRecord ? '⏹ Авто-запись отключена' : '⚡ Авто-запись включена' }) }
            );
        }
    };

    const handleToggleTopModel = (e: React.MouseEvent) => {
        e.preventDefault(); e.stopPropagation();
        toggleTopModelMutation.mutate(
            { modelId: model.id, isTopModel: !!model.isTopModel },
            { onSuccess: () => toast({ title: model.isTopModel ? '⭐ Убрано из ТОПа' : '👑 Добавлено в ТОП' }) }
        );
    };

    const isRecording = model.lastRecordingStatus === 'recording';
    const isWaiting = model.lastRecordingStatus === 'waiting';
    const newModel = isNewModel(model.followers, model.isNew);
    const russian = isRussian(model.location);

    const imageUrl = !imgError
        ? (model.image || `https://cbjpeg.stream.highwebmedia.com/stream?room=${model.username}`)
        : `https://ui-avatars.com/api/?name=${model.username}&size=300&background=1a1030&color=ff6090&bold=true`;



    const handleSelectionToggle = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        onSelectionToggle?.(!selected);
    };

    const cardClassName = `model-card-redesign group relative overflow-hidden rounded-2xl aspect-square glass-card border-transparent block transition-all ${selectionMode
        ? selected
            ? 'ring-2 ring-[#ff2a6d] scale-[0.98]'
            : 'ring-1 ring-white/10'
        : ''}`;

    const handleCardClick = (e: React.MouseEvent) => {
        if (selectionMode) {
            handleSelectionToggle(e);
        }
    };

    return (
        <a href={`https://chaturbate.com/${model.username}`} target="_blank" rel="noreferrer"
            className={cardClassName}
            onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave}
            onClick={handleCardClick}
            style={{ border: isRecording ? '1px solid hsla(0, 80%, 50%, 0.6)' : undefined }}>

            {/* Square Image & Video Area (Now fills entire card) */}
            <div className="absolute inset-0 w-full h-full overflow-hidden bg-black/40">
                <img
                    src={imageUrl}
                    alt={model.username}
                    className="object-cover w-full h-full scale-100"
                    onError={() => setImgError(true)}
                />

                {/* Live Preview Container overlay */}
                <div className={`hls-player-container ${isPlaying ? 'playing' : ''}`}>
                    {showThumbnail && model.username && (
                        <img
                            src={`https://thumb.live.mmcdn.com/ri/${model.username}.jpg`}
                            alt={`${model.username} live preview`}
                            className="w-full h-full object-cover"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                        />
                    )}
                    <video ref={videoRef} className="w-full h-full object-cover absolute inset-0 opacity-0" muted playsInline />
                </div>

                {selectionMode && (
                    <button
                        type="button"
                        onClick={handleSelectionToggle}
                        className="absolute top-2.5 right-2.5 z-50 w-8 h-8 rounded-full border-2 flex items-center justify-center transition-all"
                        style={{
                            borderColor: selected ? 'rgba(255,42,109,0.9)' : 'rgba(255,255,255,0.4)',
                            background: selected ? 'rgba(255,42,109,0.2)' : 'rgba(0,0,0,0.4)'
                        }}
                    >
                        {selected && <Check className="w-4 h-4 text-white" />}
                    </button>
                )}

                {/* Dark gradient overlays (Top and Bottom) */}
                <div className="absolute inset-x-0 top-0 h-1/3 bg-gradient-to-b from-black/80 to-transparent opacity-60 z-20" />
                <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/90 via-black/40 to-transparent opacity-90 z-20" />

                {/* Top Left: Badges */}
                {showBadges && (
                <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 z-30">
                    <div className="flex gap-1 flex-wrap">
                        {model.isOnline && (
                            <span className="live-dot-new text-[9px] font-bold px-1.5 py-0.5 rounded flex items-center gap-1 text-white shadow-lg">
                                LIVE
                            </span>
                        )}
                        {newModel && (
                            <span className="bg-gradient-to-r from-purple-500 to-indigo-600 text-[9px] font-bold px-1.5 py-0.5 rounded text-white shadow-lg">NEW</span>
                        )}
                        {model.isHd && (
                            <span className="bg-gradient-to-r from-blue-600 to-cyan-500 text-[9px] font-bold px-1.5 py-0.5 rounded text-white shadow-lg">HD</span>
                        )}
                        {model.autoRecord && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded text-white flex items-center gap-1 shadow-lg" style={{ background: 'linear-gradient(135deg, #eab308, #d97706)' }}>
                                <Zap className="w-2.5 h-2.5 fill-current" /> AUTO
                            </span>
                        )}
                        {model.isTopModel && (
                            <span className="bg-gradient-to-r from-yellow-500 to-amber-600 text-[9px] font-bold px-1.5 py-0.5 rounded text-white shadow-lg flex items-center gap-1">
                                <Crown className="w-2.5 h-2.5 fill-current" /> TOP
                            </span>
                        )}
                        {showLocation && russian && (
                            <span className="bg-gradient-to-r from-blue-700 via-white to-red-600 text-[9px] font-bold px-1 py-0.5 rounded text-black shadow-lg">🇷🇺</span>
                        )}
                    </div>
                    {(isRecording || isWaiting) && (
                        <span className="rec-dot-new text-[9px] font-bold px-1.5 py-0.5 rounded flex items-center gap-1 w-fit text-white shadow-lg pointer-events-none">
                            {isRecording ? '⏺ REC' : '⏳ WAIT'}
                        </span>
                    )}
                </div>
                )}



                {/* Action Bar (Top Horizontal) */}
                {showActions && (
                <div className={`absolute top-0 right-0 left-0 h-8 bg-black/70 backdrop-blur-md z-40 flex items-center justify-end px-1.5 transition-opacity duration-300 border-b border-white/10 ${selectionMode ? 'opacity-0 pointer-events-none' : 'opacity-0 group-hover:opacity-100'}`}>
                    <div className="flex gap-1 items-center">
                        <ActionBtn onClick={handleToggleFavorite} active={!!model.isFavorite} tooltip="Fav">
                            <Heart className={`w-3 h-3 ${model.isFavorite ? 'fill-[#ff2a6d] text-[#ff2a6d]' : 'text-gray-400'}`} />
                        </ActionBtn>
                        <ActionBtn onClick={handleRecord} active={isRecording} tooltip="Rec">
                            <Video className={`w-3 h-3 ${isRecording ? 'text-[#ff2a6d]' : 'text-gray-400'}`} />
                        </ActionBtn>
                        <ActionBtn onClick={handleAutoRecord} active={!!model.autoRecord} tooltip="Auto">
                            <Zap className={`w-3 h-3 ${model.autoRecord ? 'fill-[#ff2a6d] text-[#ff2a6d]' : 'text-gray-400'}`} />
                        </ActionBtn>
                        <ActionBtn onClick={handleToggleTopModel} active={!!model.isTopModel} tooltip="TOP">
                            <Crown className={`w-3 h-3 ${model.isTopModel ? 'fill-[#ff2a6d] text-[#ff2a6d]' : 'text-gray-400'}`} />
                        </ActionBtn>
                        <ActionBtn onClick={handleToggleHide} active={!!model.isBlacklisted} tooltip="Hide">
                            <Shield className={`w-3 h-3 ${model.isBlacklisted ? 'text-[#ff2a6d]' : 'text-gray-400'}`} />
                        </ActionBtn>
                    </div>
                </div>
                )}

                {/* Bottom Stats & Info */}
                <div className="absolute inset-x-0 bottom-0 p-1.5 z-30 flex flex-col gap-1">
                    {/* Online Duration */}
                    {showOnlineTime && model.isOnline && model.onlineSince && (
                        <div className="text-[8px] font-bold text-green-400/90 ml-1 flex items-center gap-1 drop-shadow-lg">
                            <span className="w-1 h-1 rounded-full bg-green-500 animate-pulse" />
                            Online: {formatOnlineTime(model.onlineSince)}
                        </div>
                    )}

                    <div className="flex items-center justify-between bg-black/60 backdrop-blur-md rounded-lg px-2 py-1.5 border border-white/10">
                        <div className="flex items-center gap-1 truncate max-w-[55%]">
                            <span className="font-extrabold text-[11px] text-white truncate">{model.username}</span>
                            {showAge && model.age && <span className="text-[11px] font-bold text-white/70">{model.age}</span>}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            {showViewers && (
                            <div className="flex items-center gap-0.5 text-[10px] text-white font-bold">
                                <Users className="w-2.5 h-2.5 text-white/60" />
                                {model.viewers.toLocaleString()}
                            </div>
                            )}
                            {showFollowers && (
                            <div className="flex items-center gap-0.5 text-[11px] font-bold text-yellow-400">
                                <Star className="w-3 h-3 text-yellow-400 fill-current" />
                                {formatFollowers(model.followers)}
                            </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Glowing bottom border effect on hover */}
            <div className="absolute bottom-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-[#ff2a6d] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 z-50" />


        </a>
    );
}

function ActionBtn({ children, onClick, title, active, tooltip }: {
    children: React.ReactNode;
    onClick?: (e: React.MouseEvent) => void;
    title?: string;
    active?: boolean;
    tooltip?: string;
}) {
    const baseClass = "relative flex items-center justify-center w-6 h-6 rounded-lg transition-all duration-300 cursor-pointer shadow-lg outline-none group/btn";

    let bgClass = "bg-gray-700/50 hover:bg-gray-600/50 border border-gray-600/50";
    if (active) bgClass = "bg-[#ff2a6d]/20 hover:bg-[#ff2a6d]/30 border border-[#ff2a6d]/50 shadow-[0_0_10px_rgba(255,42,109,0.3)]";

    return (
        <button className={`${baseClass} ${bgClass}`} onClick={onClick} title={title}>
            {children}
            <div className="absolute -bottom-8 opacity-0 group-hover/btn:opacity-100 transition-opacity duration-200 text-[10px] font-bold text-white bg-black/80 px-2 py-1 rounded-md pointer-events-none whitespace-nowrap">
                {tooltip}
            </div>
        </button>
    );
}
