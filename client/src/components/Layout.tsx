import { Link, useLocation } from 'react-router-dom';
import { LayoutGrid, Heart, Video, ShieldX, Settings, Zap, Activity, Crown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useRecordings } from '@/lib/api';

export default function Layout({ children }: { children: React.ReactNode }) {
    const location = useLocation();
    const { data: recordings } = useRecordings();

    const activeRecordings = Array.isArray(recordings)
        ? recordings.filter((j: { status: string }) => j.status === 'recording').length
        : 0;

    const navItems = [
        { name: 'Каталог', path: '/dashboard', icon: LayoutGrid },
        { name: 'Избранное', path: '/favorites', icon: Heart },
        { name: 'ТОП', path: '/topmodels', icon: Crown },
        { name: 'Записи', path: '/recordings', icon: Video, badge: activeRecordings > 0 ? activeRecordings : undefined },
        { name: 'Блеклист', path: '/blacklist', icon: ShieldX },
        { name: 'Настройки', path: '/settings', icon: Settings },
    ];

    return (
        <div className="flex min-h-screen w-full relative">
            {/* Background elements (aurora) */}
            <div className="fixed top-0 left-0 w-full h-[500px] overflow-hidden -z-10 pointer-events-none opacity-40">
                <div className="absolute -top-[50%] -left-[20%] w-[100%] h-[200%] bg-gradient-to-br from-[#ff2a6d]/20 to-transparent blur-[120px] rounded-full mix-blend-screen" />
                <div className="absolute top-[10%] left-[60%] w-[100%] h-[200%] bg-gradient-to-bl from-[#a855f7]/20 to-transparent blur-[120px] rounded-full mix-blend-screen" />
            </div>

            {/* Topbar */}
            <header className="fixed top-0 left-0 right-0 z-40 h-16 glass-nav border-b border-white/10 backdrop-blur-xl">
                <div className="flex items-center h-full px-4 md:px-6 gap-4">
                    {/* Logo */}
                    <Link to="/" className="flex items-center gap-2.5 shrink-0">
                        <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-gradient-to-tr from-[#ff2a6d] to-[#d31027] shadow-[0_0_20px_rgba(255,42,109,0.5)] border border-white/20">
                            <Zap className="w-4 h-4 text-white animate-pulse" />
                        </div>
                        <div className="hidden sm:flex flex-col justify-center">
                            <div className="font-extrabold text-base tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-red-400 to-pink-600 leading-none">
                                CB Hunter
                            </div>
                            <div className="text-[9px] text-white/50 uppercase tracking-widest font-semibold mt-0.5">Dashboard v2.0</div>
                        </div>
                    </Link>

                    {/* Horizontal Nav */}
                    <nav className="flex items-center gap-1 ml-2 md:ml-6 overflow-x-auto flex-1 min-w-0">
                        {navItems.map((item) => {
                            const isActive = location.pathname.startsWith(item.path);
                            const Icon = item.icon;
                            return (
                                <Link
                                    key={item.path}
                                    to={item.path}
                                    className={cn(
                                        'group flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition-all whitespace-nowrap relative',
                                        isActive
                                            ? 'bg-gradient-to-r from-[#ff2a6d]/10 to-transparent text-white'
                                            : 'text-white/60 hover:bg-white/5 hover:text-white'
                                    )}
                                >
                                    <Icon className={cn("h-4 w-4 flex-shrink-0 transition-colors", isActive ? "text-[#ff2a6d]" : "group-hover:text-white/90")} />
                                    <span className="hidden lg:inline">{item.name}</span>
                                    {item.badge && (
                                        <span className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]">
                                            {item.badge}
                                        </span>
                                    )}
                                </Link>
                            );
                        })}
                    </nav>

                    {/* Worker Status */}
                    <div className="hidden md:flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 shrink-0">
                        <div className="p-1 bg-green-500/20 rounded-lg">
                            <Activity className="w-3.5 h-3.5 text-green-400" />
                        </div>
                        <div className="leading-none">
                            <div className="text-[11px] text-white font-bold">Worker: Active</div>
                            <div className="text-[9px] text-green-400 font-medium mt-0.5">Monitoring loop running</div>
                        </div>
                    </div>
                </div>
            </header>

            {/* Main Content Area */}
            <div className="flex flex-col flex-1 min-h-screen pt-16">
                <main className="flex-1 p-4 sm:p-8 animate-fade-in-up">
                    {children}
                </main>
            </div>
        </div>
    );
}
