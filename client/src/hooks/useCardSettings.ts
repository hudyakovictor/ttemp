import { useState, useEffect } from 'react';

// Размер карточки в пикселях (ползунок). Меньше значение = меньше карточка.
export type CardSize = number;

export interface CardDisplaySettings {
    size: CardSize;
    showAge: boolean;
    showViewers: boolean;
    showFollowers: boolean;
    showOnlineTime: boolean;
    showBadges: boolean;
    showActions: boolean;
    showLocation: boolean;
}

export const MIN_CARD_SIZE = 120;
export const MAX_CARD_SIZE = 400;

const DEFAULT_SETTINGS: CardDisplaySettings = {
    size: 220,
    showAge: true,
    showViewers: true,
    showFollowers: true,
    showOnlineTime: true,
    showBadges: true,
    showActions: true,
    showLocation: true,
};

const STORAGE_KEY = 'cb_card_display_settings';

export function useCardSettings() {
    const [settings, setSettings] = useState<CardDisplaySettings>(DEFAULT_SETTINGS);

    // Load from localStorage on mount
    useEffect(() => {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved) {
                const parsed = JSON.parse(saved);
                setSettings({ ...DEFAULT_SETTINGS, ...parsed });
            }
        } catch (e) {
            console.error('Failed to load card settings', e);
        }
    }, []);

    // Save to localStorage on change
    useEffect(() => {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
        } catch (e) {
            console.error('Failed to save card settings', e);
        }
    }, [settings]);

    const updateSetting = <K extends keyof CardDisplaySettings>(key: K, value: CardDisplaySettings[K]) => {
        setSettings(prev => ({ ...prev, [key]: value }));
    };

    const resetSettings = () => {
        setSettings(DEFAULT_SETTINGS);
    };

    return { settings, updateSetting, resetSettings };
}
