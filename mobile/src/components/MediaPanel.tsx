import React from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type {
  BackgroundMediaType,
  SelectedAudio,
  SelectedVisualMedia,
  VideoTailRepeatMode,
} from '../types/studio';
import { formatTimeDisplay } from '../utils/subtitleParser';

interface MediaPanelProps {
  audio: SelectedAudio | null;
  media: SelectedVisualMedia | null;
  mediaMode: BackgroundMediaType;
  tailRepeat: VideoTailRepeatMode;
  errorMessage: string | null;
  disabled: boolean;
  onPickAudio: () => void;
  onMediaModeChange: (mode: BackgroundMediaType) => void;
  onPickFromGallery: (mode: BackgroundMediaType) => void;
  onPickFromFiles: (mode: BackgroundMediaType) => void;
  onRemoveMedia: () => void;
  onTailRepeatChange: (mode: VideoTailRepeatMode) => void;
}

export function MediaPanel({
  audio,
  media,
  mediaMode,
  tailRepeat,
  errorMessage,
  disabled,
  onPickAudio,
  onMediaModeChange,
  onPickFromGallery,
  onPickFromFiles,
  onRemoveMedia,
  onTailRepeatChange,
}: MediaPanelProps) {
  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      {errorMessage ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      ) : null}

      {/* Step 1: Song */}
      <View style={styles.card}>
        <View style={styles.stepHeader}>
          <View style={styles.stepBadge}>
            <Text style={styles.stepBadgeText}>۱</Text>
          </View>
          <Text style={styles.stepTitle}>فایل آهنگ</Text>
        </View>

        <Pressable
          onPress={onPickAudio}
          disabled={disabled}
          style={[styles.primaryAction, audio ? styles.loadedAction : null]}
        >
          <Text style={styles.primaryActionText}>
            {audio ? `🎵  ${audio.name}` : 'انتخاب آهنگ (MP3 / WAV / M4A / FLAC)'}
          </Text>
          {audio ? (
            <Text style={styles.subMeta}>
              مدت: {formatTimeDisplay(audio.duration)}  •  برای تغییر ضربه بزنید
            </Text>
          ) : null}
        </Pressable>
      </View>

      {/* Step 2: Photo or Video / GIF */}
      <View style={styles.card}>
        <View style={styles.stepHeader}>
          <View style={[styles.stepBadge, styles.stepBadgeAmber]}>
            <Text style={styles.stepBadgeText}>۲</Text>
          </View>
          <Text style={styles.stepTitle}>عکس یا ویدیو</Text>
        </View>

        <View style={styles.segment}>
          <Pressable
            onPress={() => onMediaModeChange('video')}
            style={[styles.segBtn, mediaMode === 'video' && styles.segBtnActive]}
          >
            <Text style={[styles.segText, mediaMode === 'video' && styles.segTextActive]}>
              ویدیو / GIF
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onMediaModeChange('image')}
            style={[styles.segBtn, mediaMode === 'image' && styles.segBtnActive]}
          >
            <Text style={[styles.segText, mediaMode === 'image' && styles.segTextActive]}>
              عکس
            </Text>
          </Pressable>
        </View>

        <View style={styles.pickerRow}>
          <Pressable
            onPress={() => onPickFromGallery(mediaMode)}
            disabled={disabled}
            style={styles.pickerBtnPrimary}
          >
            <Text style={styles.pickerBtnPrimaryText}>
              {mediaMode === 'video' ? 'انتخاب از گالری' : 'انتخاب عکس از گالری'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onPickFromFiles(mediaMode)}
            disabled={disabled}
            style={styles.pickerBtnSecondary}
          >
            <Text style={styles.pickerBtnSecondaryText}>از فایل‌ها</Text>
          </Pressable>
        </View>

        {media ? (
          <View style={styles.mediaCard}>
            {media.kind === 'image' || media.kind === 'gif' ? (
              <Image source={{ uri: media.uri }} style={styles.thumb} resizeMode="cover" />
            ) : (
              <View style={styles.videoThumb}>
                <Text style={styles.videoThumbText}>🎬</Text>
              </View>
            )}
            <View style={styles.mediaInfo}>
              <Text numberOfLines={1} style={styles.mediaName}>
                {media.name}
              </Text>
              <Text style={styles.mediaMeta}>
                {media.width > 0 && media.height > 0 ? `${media.width}×${media.height}` : ''}
                {media.kind === 'video' && media.duration > 0
                  ? `  •  ${formatTimeDisplay(media.duration)}`
                  : media.kind === 'gif'
                    ? '  •  GIF متحرک'
                    : ''}
              </Text>
            </View>
            <Pressable onPress={onRemoveMedia} disabled={disabled} style={styles.removeBtn}>
              <Text style={styles.removeText}>حذف</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={styles.formatHint}>
            {mediaMode === 'video'
              ? 'فرمت‌های مجاز: MP4, MOV, WebM, MKV, GIF'
              : 'فرمت‌های مجاز: JPG, JPEG, PNG, WebP'}
          </Text>
        )}

        {media?.kind === 'video' ? (
          <View style={styles.repeatWrap}>
            <Text style={styles.repeatLabel}>پخش روی کل آهنگ</Text>
            <View style={styles.segment}>
              <Pressable
                onPress={() => onTailRepeatChange('loop')}
                style={[styles.segBtn, tailRepeat === 'loop' && styles.segBtnActive]}
              >
                <Text style={[styles.segText, tailRepeat === 'loop' && styles.segTextActive]}>
                  تکرار نرم (بدون پرش)
                </Text>
              </Pressable>
              <Pressable
                onPress={() => onTailRepeatChange('hold')}
                style={[styles.segBtn, tailRepeat === 'hold' && styles.segBtnActive]}
              >
                <Text style={[styles.segText, tailRepeat === 'hold' && styles.segTextActive]}>
                  یک بار
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}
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
  errorBox: {
    backgroundColor: 'rgba(244,63,94,0.14)',
    borderColor: 'rgba(244,63,94,0.4)',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  errorText: {
    fontFamily: 'Vazirmatn',
    fontSize: 12,
    color: '#fda4af',
    textAlign: 'right',
  },
  card: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  stepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#38bdf8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeAmber: {
    backgroundColor: '#fbbf24',
  },
  stepBadgeText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 12,
    color: '#090a0e',
  },
  stepTitle: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 14,
    color: '#f4f4f5',
  },
  primaryAction: {
    backgroundColor: 'rgba(56,189,248,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.45)',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
    alignItems: 'center',
    gap: 4,
  },
  loadedAction: {
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderColor: 'rgba(16,185,129,0.4)',
  },
  primaryActionText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 13,
    color: '#f8fafc',
    textAlign: 'center',
  },
  subMeta: {
    fontFamily: 'Vazirmatn',
    fontSize: 11,
    color: '#a1a1aa',
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 12,
    padding: 3,
    gap: 3,
  },
  segBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: {
    backgroundColor: '#38bdf8',
  },
  segText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 12,
    color: '#a1a1aa',
  },
  segTextActive: {
    color: '#090a0e',
  },
  pickerRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pickerBtnPrimary: {
    flex: 2,
    minHeight: 44,
    backgroundColor: '#fbbf24',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  pickerBtnPrimaryText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 13,
    color: '#090a0e',
  },
  pickerBtnSecondary: {
    flex: 1,
    minHeight: 44,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  pickerBtnSecondaryText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 12,
    color: '#e4e4e7',
  },
  mediaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: 12,
    padding: 8,
  },
  thumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
  },
  videoThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: '#1f2937',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoThumbText: {
    fontSize: 20,
  },
  mediaInfo: {
    flex: 1,
    gap: 2,
  },
  mediaName: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 12,
    color: '#f4f4f5',
    textAlign: 'right',
  },
  mediaMeta: {
    fontFamily: 'Vazirmatn',
    fontSize: 11,
    color: '#a1a1aa',
    textAlign: 'right',
  },
  removeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(244,63,94,0.16)',
  },
  removeText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 11,
    color: '#fda4af',
  },
  formatHint: {
    fontFamily: 'Vazirmatn',
    fontSize: 11,
    color: '#71717a',
    textAlign: 'center',
  },
  repeatWrap: {
    gap: 6,
    paddingTop: 4,
  },
  repeatLabel: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 12,
    color: '#d4d4d8',
    textAlign: 'right',
  },
});
