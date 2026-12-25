import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Slider from '@react-native-community/slider';
import {
  COLOR_SWATCHES,
  FONT_OPTIONS,
  type TextOverlay,
  type TrackStyle,
} from '../types/studio';
import { resolvePreviewFontName } from '../utils/fonts';

type FontFilter = 'calligraphy' | 'persian' | 'latin' | 'all';

interface FontPanelProps {
  hasOriginalCues: boolean;
  hasTranslationCues: boolean;
  originalStyle: TrackStyle;
  translationStyle: TrackStyle;
  overlays: TextOverlay[];
  selectedTarget: string;
  disabled: boolean;
  onSelectTarget: (target: string) => void;
  onChangeOriginalStyle: (patch: Partial<TrackStyle>) => void;
  onChangeTranslationStyle: (patch: Partial<TrackStyle>) => void;
  onChangeOverlayStyle: (id: string, patch: Partial<TrackStyle>) => void;
}

export function FontPanel({
  hasOriginalCues,
  hasTranslationCues,
  originalStyle,
  translationStyle,
  overlays,
  selectedTarget,
  disabled,
  onSelectTarget,
  onChangeOriginalStyle,
  onChangeTranslationStyle,
  onChangeOverlayStyle,
}: FontPanelProps) {
  const [filter, setFilter] = useState<FontFilter>('calligraphy');

  const targets = useMemo(() => {
    const list: { key: string; label: string; dot: string }[] = [];
    if (hasOriginalCues || (!hasTranslationCues && overlays.length === 0)) {
      list.push({ key: 'original', label: 'زیرنویس اصلی', dot: '#38bdf8' });
    }
    if (hasTranslationCues) {
      list.push({ key: 'translation', label: 'ترجمه', dot: '#fbbf24' });
    }
    overlays.forEach((ov, i) => {
      list.push({
        key: ov.id,
        label: ov.text.trim() ? ov.text.trim().slice(0, 12) : `متن ${i + 1}`,
        dot: '#c084fc',
      });
    });
    if (list.length === 0) {
      list.push({ key: 'original', label: 'زیرنویس اصلی', dot: '#38bdf8' });
    }
    return list;
  }, [hasOriginalCues, hasTranslationCues, overlays]);

  const effectiveTarget = targets.some((t) => t.key === selectedTarget)
    ? selectedTarget
    : targets[0].key;

  const activeStyle: TrackStyle =
    effectiveTarget === 'original'
      ? originalStyle
      : effectiveTarget === 'translation'
        ? translationStyle
        : overlays.find((o) => o.id === effectiveTarget)?.style ?? originalStyle;

  const applyPatch = (patch: Partial<TrackStyle>) => {
    if (effectiveTarget === 'original') onChangeOriginalStyle(patch);
    else if (effectiveTarget === 'translation') onChangeTranslationStyle(patch);
    else onChangeOverlayStyle(effectiveTarget, patch);
  };

  const filteredFonts = useMemo(() => {
    if (filter === 'all') return FONT_OPTIONS;
    if (filter === 'calligraphy') return FONT_OPTIONS.filter((f) => f.isCalligraphy);
    return FONT_OPTIONS.filter((f) => f.category === filter);
  }, [filter]);

  const boxMode =
    activeStyle.boxOpacity <= 1 ? 'none' : activeStyle.boxOpacity < 70 ? 'glass' : 'solid';

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      {/* Layer target selector */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.targetRow}>
        {targets.map((t) => {
          const active = t.key === effectiveTarget;
          return (
            <Pressable
              key={t.key}
              onPress={() => onSelectTarget(t.key)}
              style={[styles.targetChip, active && styles.targetChipActive]}
            >
              <View style={[styles.targetDot, { backgroundColor: t.dot }]} />
              <Text style={[styles.targetText, active && styles.targetTextActive]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Single visual font picker */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>فونت</Text>
        <View style={styles.filterRow}>
          {(
            [
              { id: 'calligraphy', label: 'نستعلیق' },
              { id: 'persian', label: 'فارسی' },
              { id: 'latin', label: 'انگلیسی' },
              { id: 'all', label: 'همه' },
            ] as { id: FontFilter; label: string }[]
          ).map((f) => (
            <Pressable
              key={f.id}
              onPress={() => setFilter(f.id)}
              style={[styles.filterBtn, filter === f.id && styles.filterBtnActive]}
            >
              <Text style={[styles.filterText, filter === f.id && styles.filterTextActive]}>
                {f.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.fontGrid}>
          {filteredFonts.map((opt) => {
            const isSelected = activeStyle.fontFamily === opt.value;
            const isPersian = opt.category === 'persian';
            const fontKey = resolvePreviewFontName(opt.value, opt.weights[0]);
            return (
              <Pressable
                key={opt.value}
                disabled={disabled}
                onPress={() =>
                  applyPatch({
                    fontFamily: opt.value,
                    fontWeight: opt.weights.includes(activeStyle.fontWeight)
                      ? activeStyle.fontWeight
                      : opt.weights[0],
                  })
                }
                style={[styles.fontTile, isSelected && styles.fontTileActive]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.fontSample,
                    {
                      fontFamily: fontKey,
                      fontSize: opt.isTall ? 18 : 14,
                      lineHeight: opt.isTall ? 32 : 22,
                    },
                  ]}
                >
                  {isPersian ? 'زیبایی متن' : 'Music Lyric'}
                </Text>
                <Text numberOfLines={1} style={styles.fontName}>
                  {opt.persianName}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Size + Colors + Box */}
      <View style={styles.card}>
        <View style={styles.sliderHeader}>
          <Text style={styles.sectionTitle}>اندازه</Text>
          <Text style={styles.sliderVal}>{Math.round(activeStyle.fontSize)}</Text>
        </View>
        <Slider
          minimumValue={22}
          maximumValue={100}
          step={1}
          value={activeStyle.fontSize}
          disabled={disabled}
          onValueChange={(v) => applyPatch({ fontSize: Math.round(v) })}
          minimumTrackTintColor="#38bdf8"
          maximumTrackTintColor="#27272a"
          thumbTintColor="#38bdf8"
        />

        <Text style={styles.sectionTitle}>رنگ</Text>
        <View style={styles.swatchesRow}>
          {COLOR_SWATCHES.map((hex) => {
            const active = activeStyle.textColor.toLowerCase() === hex.toLowerCase();
            return (
              <Pressable
                key={hex}
                disabled={disabled}
                onPress={() => applyPatch({ textColor: hex })}
                style={[
                  styles.swatch,
                  { backgroundColor: hex },
                  active && styles.swatchActive,
                ]}
              />
            );
          })}
        </View>

        <Text style={styles.sectionTitle}>کادر پشت متن</Text>
        <View style={styles.boxRow}>
          <Pressable
            disabled={disabled}
            onPress={() => applyPatch({ boxOpacity: 0 })}
            style={[styles.boxBtn, boxMode === 'none' && styles.boxBtnActive]}
          >
            <Text style={[styles.boxText, boxMode === 'none' && styles.boxTextActive]}>بدون</Text>
          </Pressable>
          <Pressable
            disabled={disabled}
            onPress={() => applyPatch({ boxOpacity: 50, boxColor: '#09090b' })}
            style={[styles.boxBtn, boxMode === 'glass' && styles.boxBtnActive]}
          >
            <Text style={[styles.boxText, boxMode === 'glass' && styles.boxTextActive]}>شیشه‌ای</Text>
          </Pressable>
          <Pressable
            disabled={disabled}
            onPress={() => applyPatch({ boxOpacity: 85, boxColor: '#09090b' })}
            style={[styles.boxBtn, boxMode === 'solid' && styles.boxBtnActive]}
          >
            <Text style={[styles.boxText, boxMode === 'solid' && styles.boxTextActive]}>مشکی</Text>
          </Pressable>
          <Pressable
            disabled={disabled}
            onPress={() => applyPatch({ textShadow: !activeStyle.textShadow })}
            style={[styles.boxBtn, activeStyle.textShadow && styles.shadowBtnActive]}
          >
            <Text style={[styles.boxText, activeStyle.textShadow && styles.shadowTextActive]}>
              سایه
            </Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 14,
    gap: 12,
    paddingBottom: 28,
  },
  targetRow: {
    gap: 8,
    paddingVertical: 2,
  },
  targetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  targetChipActive: {
    borderColor: '#38bdf8',
    backgroundColor: 'rgba(56,189,248,0.18)',
  },
  targetDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  targetText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 12,
    color: '#a1a1aa',
  },
  targetTextActive: {
    color: '#f8fafc',
  },
  card: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 16,
    padding: 12,
    gap: 10,
  },
  sectionTitle: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 12,
    color: '#e4e4e7',
    textAlign: 'right',
  },
  filterRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 10,
    padding: 3,
    gap: 3,
  },
  filterBtn: {
    flex: 1,
    minHeight: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBtnActive: {
    backgroundColor: '#38bdf8',
  },
  filterText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 11,
    color: '#a1a1aa',
  },
  filterTextActive: {
    color: '#090a0e',
  },
  fontGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  fontTile: {
    width: '48%',
    minHeight: 58,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(0,0,0,0.32)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 2,
  },
  fontTileActive: {
    borderColor: '#38bdf8',
    backgroundColor: 'rgba(56,189,248,0.16)',
  },
  fontSample: {
    color: '#f8fafc',
    textAlign: 'center',
  },
  fontName: {
    fontFamily: 'Vazirmatn',
    fontSize: 10,
    color: '#a1a1aa',
  },
  sliderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sliderVal: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 12,
    color: '#7dd3fc',
  },
  swatchesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  swatch: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  swatchActive: {
    borderColor: '#38bdf8',
    transform: [{ scale: 1.12 }],
  },
  boxRow: {
    flexDirection: 'row',
    gap: 6,
  },
  boxBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(0,0,0,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxBtnActive: {
    backgroundColor: '#38bdf8',
    borderColor: '#38bdf8',
  },
  shadowBtnActive: {
    backgroundColor: 'rgba(251,191,36,0.22)',
    borderColor: '#fbbf24',
  },
  boxText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 11,
    color: '#d4d4d8',
  },
  boxTextActive: {
    color: '#090a0e',
  },
  shadowTextActive: {
    color: '#fde68a',
  },
});
