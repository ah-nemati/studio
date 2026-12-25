import React from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { ExportResultPayload } from '../../modules/lyricforge-exporter';
import { formatTimeDisplay } from '../utils/subtitleParser';

export interface ExportUiState {
  visible: boolean;
  status: 'exporting' | 'done' | 'error';
  percent: number;
  stage: 'preparing' | 'rendering' | 'saving';
  outWidth: number;
  outHeight: number;
  durationSec: number;
  errorMessage: string | null;
  result: ExportResultPayload | null;
}

interface ExportModalProps {
  state: ExportUiState;
  onCancel: () => void;
  onShare: (localUri: string) => void;
  onClose: () => void;
}

export function ExportModal({ state, onCancel, onShare, onClose }: ExportModalProps) {
  const stageLabel =
    state.stage === 'preparing'
      ? 'در حال آماده‌سازی…'
      : state.stage === 'saving'
        ? 'در حال ذخیره در گالری…'
        : 'در حال ساخت ویدیوی MP4…';

  const sizeMb = state.result
    ? (state.result.sizeBytes / (1024 * 1024)).toFixed(1)
    : null;

  return (
    <Modal visible={state.visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          {state.status === 'exporting' ? (
            <>
              <Text style={styles.title}>{stageLabel}</Text>
              <Text style={styles.meta}>
                رزولوشن {state.outWidth}×{state.outHeight}  •  مدت {formatTimeDisplay(state.durationSec)}
              </Text>
              <View style={styles.progressBg}>
                <View style={[styles.progressFill, { width: `${Math.max(3, state.percent)}%` }]} />
              </View>
              <Text style={styles.pctText}>{state.percent}%</Text>
              <Pressable onPress={onCancel} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>لغو</Text>
              </Pressable>
            </>
          ) : state.status === 'done' && state.result ? (
            <>
              <Text style={styles.successTitle}>✓ ویدیو آماده شد!</Text>
              <Text style={styles.meta}>
                {state.result.galleryUri
                  ? 'در گالری گوشی (پوشه Movies/LyricForge) ذخیره شد.'
                  : 'فایل ویدیو ساخته شد و آماده اشتراک‌گذاری است.'}
              </Text>
              <Text style={styles.stats}>
                {state.result.width}×{state.result.height}  •  {sizeMb} MB  •  MP4 (H.264)
              </Text>
              <Pressable
                onPress={() => onShare(state.result!.localUri)}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>اشتراک‌گذاری در اینستاگرام / تلگرام</Text>
              </Pressable>
              <Pressable onPress={onClose} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>بستن</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.errorTitle}>خطا در ساخت ویدیو</Text>
              <Text style={styles.meta}>{state.errorMessage ?? 'مشکلی پیش آمد.'}</Text>
              <Pressable onPress={onClose} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>بستن</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#111218',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: 20,
    gap: 12,
    alignItems: 'center',
  },
  title: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 16,
    color: '#f8fafc',
    textAlign: 'center',
  },
  successTitle: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 17,
    color: '#34d399',
    textAlign: 'center',
  },
  errorTitle: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 16,
    color: '#fb7185',
    textAlign: 'center',
  },
  meta: {
    fontFamily: 'Vazirmatn',
    fontSize: 12,
    color: '#a1a1aa',
    textAlign: 'center',
  },
  stats: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 12,
    color: '#7dd3fc',
    writingDirection: 'ltr',
  },
  progressBg: {
    width: '100%',
    height: 10,
    borderRadius: 999,
    backgroundColor: '#27272a',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#38bdf8',
    borderRadius: 999,
  },
  pctText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 18,
    color: '#f8fafc',
  },
  primaryBtn: {
    width: '100%',
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: '#38bdf8',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  primaryBtnText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 13,
    color: '#090a0e',
  },
  secondaryBtn: {
    width: '100%',
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 13,
    color: '#e4e4e7',
  },
});
