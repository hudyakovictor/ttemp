import { useEffect, useState } from 'react';
import { Loader2, Save, HardDrive, Zap, MessageCircle, Clock, Shield, Info, Cog } from 'lucide-react';
import { useSettings, useSaveSettings } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';

interface SettingField {
    key: string;
    label: string;
    description?: string;
    type?: string;
    placeholder?: string;
}

const SETTING_GROUPS: { title: string; icon: React.ReactNode; color: string; fields: SettingField[] }[] = [
    {
        title: 'Хранилище и качество',
        icon: <HardDrive className="w-4 h-4" />,
        color: '#60a5fa',
        fields: [
            { key: 'directory', label: 'Папка для записей', placeholder: '/path/to/recordings', description: 'Абсолютный путь для сохранения MP4 файлов' },
            { key: 'quality', label: 'Качество видео', placeholder: 'best', description: 'best, 1080p, 720p — streamlink качество' },
        ]
    },
    {
        title: 'Параметры захвата',
        icon: <Clock className="w-4 h-4" />,
        color: '#f97316',
        fields: [
            { key: 'checkIntervalSeconds', label: 'Интервал проверки (сек)', placeholder: '30', type: 'number', description: 'Как часто воркер проверяет статус модели (мин. 10)' },
            { key: 'segment_time', label: 'Длина сегмента (сек)', placeholder: '300', type: 'number', description: '300 с ≈ 5 мин ≈ 150–350 MB на сегмент' },
            { key: 'maxParallelJobs', label: 'Макс. одновременных записей', placeholder: '10', type: 'number', description: 'Сколько моделей можно записывать одновременно' },
            { key: 'max_local_segments', label: 'Макс. локальных сегментов', placeholder: '10', type: 'number', description: 'При превышении запись останавливается (защита от переполнения диска)' },
        ]
    },
    {
        title: 'Telegram загрузка',
        icon: <MessageCircle className="w-4 h-4" />,
        color: '#22c55e',
        fields: [
            { key: 'telegram_token', label: 'Bot Token', placeholder: '123456:ABC-DEF...', type: 'password', description: 'Из @BotFather в Telegram' },
            { key: 'telegram_chat_id', label: 'Chat ID', placeholder: '-100...', description: 'ID чата или группы для отправки видео' },
        ]
    },
    {
        title: 'Постобработка',
        icon: <Zap className="w-4 h-4" />,
        color: '#c084fc',
        fields: [
            { key: 'postprocess', label: 'FFmpeg постобработка', placeholder: 'ffmpeg -i {input} -c copy {output}', description: 'Команда запускается после завершения записи. Используйте {input} и {output}' },
        ]
    },
    {
        title: 'Фильтрация каталога',
        icon: <Shield className="w-4 h-4" />,
        color: '#f43f5e',
        fields: [
            { key: 'ignored_tags', label: 'Игнорируемые теги', placeholder: 'bbw, curvy, milf, mature', description: 'Модели с этими тегами не будут появляться в каталоге. Перечислите через запятую.' },
        ]
    },
];

export default function Settings() {
    const { data: settings, isLoading } = useSettings();
    const saveMutation = useSaveSettings();
    const { toast } = useToast();
    const [form, setForm] = useState<Record<string, string>>({});
    const [uploadToTelegram, setUploadToTelegram] = useState(false);

    useEffect(() => {
        if (settings) {
            setForm(settings);
            setUploadToTelegram(settings.upload_to_telegram === 'true');
        }
    }, [settings]);

    const handleChange = (key: string, value: string) => {
        setForm(prev => ({ ...prev, [key]: value }));
    };

    const handleSave = () => {
        const payload = { ...form, upload_to_telegram: String(uploadToTelegram) };
        saveMutation.mutate(payload, {
            onSuccess: () => toast({ title: '✅ Настройки сохранены' }),
            onError: () => toast({ title: 'Ошибка сохранения', variant: "destructive" })
        });
    };

    if (isLoading) {
        return (
            <div className="flex py-24 justify-center">
                <Loader2 className="h-8 w-8 animate-spin" style={{ color: 'hsl(340, 90%, 60%)' }} />
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-5 max-w-2xl">
            {/* Header */}
            <div>
                <h1 className="text-2xl font-bold flex items-center gap-2">
                    <Cog className="w-6 h-6" style={{ color: 'hsl(340, 90%, 60%)' }} />
                    Настройки
                </h1>
                <p className="text-sm text-muted-foreground mt-0.5">Конфигурация воркера записи и уведомлений</p>
            </div>

            {/* Worker status */}
            <div className="p-4 rounded-2xl flex items-center gap-3" style={{ background: 'hsla(140, 60%, 10%, 0.4)', border: '1px solid hsla(140, 60%, 25%, 0.4)' }}>
                <div className="w-2 h-2 rounded-full bg-green-500 live-dot" />
                <div>
                    <p className="text-sm font-medium text-green-400">Python воркер запущен</p>
                    <p className="text-xs text-muted-foreground">Мониторит модели и управляет записями</p>
                </div>
            </div>

            {/* Settings groups */}
            {SETTING_GROUPS.map((group) => (
                <div key={group.title} className="rounded-2xl overflow-hidden" style={{ background: 'hsl(222, 22%, 11%)', border: '1px solid hsla(217, 25%, 18%, 0.7)' }}>
                    <div className="flex items-center gap-2 px-5 py-4" style={{ borderBottom: '1px solid hsla(217, 25%, 18%, 0.7)' }}>
                        <span style={{ color: group.color }}>{group.icon}</span>
                        <h3 className="text-sm font-semibold">{group.title}</h3>
                    </div>
                    <div className="p-5 space-y-4">
                        {/* Telegram toggle - special case */}
                        {group.title === 'Telegram загрузка' && (
                            <div className="flex items-center justify-between p-3 rounded-xl" style={{ background: 'hsla(217, 25%, 14%, 0.6)', border: '1px solid hsla(217, 25%, 22%, 0.4)' }}>
                                <div>
                                    <p className="text-sm font-medium">Авто-загрузка в Telegram</p>
                                    <p className="text-xs text-muted-foreground mt-0.5">Загружать сегменты и удалять локально</p>
                                </div>
                                <div
                                    className="relative w-11 h-6 rounded-full cursor-pointer transition-all"
                                    style={{ background: uploadToTelegram ? '#22c55e' : 'hsl(217, 25%, 20%)' }}
                                    onClick={() => setUploadToTelegram(!uploadToTelegram)}
                                >
                                    <div className="absolute top-1 transition-all w-4 h-4 rounded-full bg-white shadow" style={{ left: uploadToTelegram ? '22px' : '4px' }} />
                                </div>
                            </div>
                        )}
                        {group.fields.map((field) => (
                            <div key={field.key}>
                                <label className="block text-sm font-medium mb-1.5">{field.label}</label>
                                {field.description && (
                                    <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1">
                                        <Info className="w-3 h-3 shrink-0" />
                                        {field.description}
                                    </p>
                                )}
                                <input
                                    type={field.type || 'text'}
                                    value={form[field.key] || ''}
                                    onChange={(e) => handleChange(field.key, e.target.value)}
                                    placeholder={field.placeholder}
                                    className="w-full px-3 py-2.5 rounded-xl text-sm focus:outline-none transition-all"
                                    style={{
                                        background: 'hsl(222, 22%, 8%)',
                                        border: '1px solid hsla(217, 25%, 22%, 0.6)',
                                        color: '#e2e8f0',
                                    }}
                                />
                            </div>
                        ))}
                    </div>
                </div>
            ))}

            {/* Security note */}
            <div className="p-4 rounded-2xl flex items-start gap-3" style={{ background: 'hsla(30, 60%, 10%, 0.4)', border: '1px solid hsla(30, 60%, 25%, 0.4)' }}>
                <Shield className="w-4 h-4 text-orange-400 mt-0.5 shrink-0" />
                <div>
                    <p className="text-xs text-orange-300 font-medium">Безопасность</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                        Храните Bot Token в надёжном месте. После сохранения воркер перезагрузит конфигурацию при следующем цикле (до 30 сек).
                    </p>
                </div>
            </div>

            {/* Save button */}
            <button
                onClick={handleSave}
                disabled={saveMutation.isPending}
                className="flex items-center justify-center gap-2 w-full py-3 rounded-2xl text-sm font-semibold transition-all"
                style={{ background: 'linear-gradient(135deg, hsl(340, 80%, 50%), hsl(340, 70%, 38%))', color: 'white', opacity: saveMutation.isPending ? 0.7 : 1 }}
            >
                {saveMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                <Save className="w-4 h-4" />
                {saveMutation.isPending ? 'Сохранение...' : 'Сохранить конфигурацию'}
            </button>
        </div>
    );
}
