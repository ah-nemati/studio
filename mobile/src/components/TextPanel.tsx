import React, { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ParsedSubtitles, TextOverlay, TrimRange } from '../types/studio';
import { DEFAULT_TEXT_OVERLAY_STYLE } from '../types/studio';
import {
  formatTimeDisplay,
  parseFlexibleTimeInput,
  resolveTextDirection,
} from '../utils/subtitleParser';

interface TextPanelProps {
  originalRaw: string;
  originalParsed: ParsedSubtitles;
  translationRaw: string;
  translationParsed: ParsedSubtitles;
  overlays: TextOverlay[];
  selectedOverlayId: string | null;
  currentTime: number;
  audioDuration: number;
  audioTrim: TrimRange;
  disabled: boolean;
  onOriginalChange: (raw: string, fileName?: string) => void;
  onTranslationChange: (raw: string, fileName?: string) => void;
  onPickSubtitleFile: (track: 'original' | 'translation') => void;
  onAddOverlay: (overlay: TextOverlay) => void;
  onUpdateOverlay: (id: string, patch: Partial<TextOverlay>) => void;
  onDeleteOverlay: (id: string) => void;
  onSelectOverlay: (id: string | null) => void;
}

let ovSeq = 1;

function TimeField({
  label,
  value,
  disabled,
  onCommit,
  onSetHere,
}: {
  label: string;
  value: number;
  disabled: boolean;
  onCommit: (seconds: number) => void;
  onSetHere: () => void;
}) {
  const [draft, setDraft] = useState(() => formatTimeDisplay(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(formatTimeDisplay(value));
  }, [value, focused]);

  const commit = () => {
    setFocused(false);
    const parsed = parseFlexibleTimeInput(draft);
    if (parsed !== null) {
      onCommit(parsed);
      setDraft(formatTimeDisplay(parsed));
    } else {
      setDraft(formatTimeDisplay(value));
    }
  };

  return (
    <View style={styles.timeField}>
      <Text style={styles.timeLabel}>{label}</Text>
      <TextInput
        value={draft}
        editable={!disabled}
        placeholder="00:00"
        placeholderTextColor="#52525b"
        keyboardType="numbers-and-punctuation"
        onFocus={() => setFocused(true)}
        onChangeText={setDraft}
        onBlur={commit}
        onSubmitEditing={commit}
        style={styles.timeInput}
      />
      <Pressable onPress={onSetHere} disabled={disabled} style={styles.hereBtn}>
        <Text style={styles.hereText}>اینجا</Text>
      </Pressable>
    </View>
  );
}

export function TextPanel({
  originalRaw,
  originalParsed,
  translationRaw,
  translationParsed,
  overlays,
  selectedOverlayId,
  currentTime,
  audioDuration,
  audioTrim,
  disabled,
  onOriginalChange,
  onTranslationChange,
  onPickSubtitleFile,
  onAddOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
  onSelectOverlay,
}: TextPanelProps) {
  const [tab, setTab] = useState<'text' | 'subtitle'>('text');
  const [subTrack, setSubTrack] = useState<'original' | 'translation'>('original');

  const safeDur = Math.max(1, audioDuration || 30);
  const clipStart = Math.max(0, audioTrim.start);
  const clipEnd = audioTrim.end > clipStart ? audioTrim.end : safeDur;

  const handleAdd = () => {
    ovSeq += 1;
    const id = `ov-${Date.now().toString(36)}-${ovSeq}`;
    const start = Math.max(0, Math.min(safeDur - 1, currentTime || clipStart));
    const end = Math.min(safeDur, Math.max(start + 3, clipEnd));
    onAddOverlay({
      id,
      text: '',
      alwaysVisible: true,
      startTime: Number(start.toFixed(1)),
      endTime: Number(end.toFixed(1)),
      position: { x: 0.5, y: 0.45 },
      style: { ...DEFAULT_TEXT_OVERLAY_STYLE },
      direction: 'auto',
    });
    onSelectOverlay(id);
  };

  const activeRaw = subTrack === 'original' ? originalRaw : translationRaw;
  const activeParsed = subTrack === 'original' ? originalParsed : translationParsed;
  const onActiveChange = subTrack === 'original' ? onOriginalChange : onTranslationChange;

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* Top 2 tabs: متن | زیرنویس */}
      <View style={styles.segment}>
        <Pressable
          onPress={() => setTab('text')}
          style={[styles.segBtn, tab === 'text' && styles.segBtnActive]}
        >
          <Text style={[styles.segText, tab === 'text' && styles.segTextActive]}>متن</Text>
        </Pressable>
        <Pressable
          onPress={() => setTab('subtitle')}
          style={[styles.segBtn, tab === 'subtitle' && styles.segBtnActive]}
        >
          <Text style={[styles.segText, tab === 'subtitle' && styles.segTextActive]}>زیرنویس</Text>
        </Pressable>
      </View>

      {tab === 'text' ? (
        <View style={styles.stack}>
          <Pressable onPress={handleAdd} disabled={disabled} style={styles.addBtn}>
            <Text style={styles.addBtnText}>+ افزودن متن جدید روی ویدیو</Text>
          </Pressable>

          {overlays.length === 0 ? (
            <Text style={styles.emptyHint}>
              برای نوشتن عنوان یا متن دلخواه روی ویدیو، دکمه بالا را بزنید.
            </Text>
          ) : (
            overlays.map((ov, idx) => {
              const selected = ov.id === selectedOverlayId;
              const isRtl = resolveTextDirection(ov.text, ov.direction, true);
              return (
                <Pressable
                  key={ov.id}
                  onPress={() => onSelectOverlay(ov.id)}
                  style={[styles.ovCard, selected && styles.ovCardSelected]}
                >
                  <View style={styles.ovHeader}>
                    <Text style={styles.ovTitle}>متن {idx + 1}</Text>
                    <Pressable
                      onPress={() => onDeleteOverlay(ov.id)}
                      disabled={disabled}
                      style={styles.delBtn}
                    >
                      <Text style={styles.delText}>حذف</Text>
                    </Pressable>
                  </View>

                  <TextInput
                    value={ov.text}
                    editable={!disabled}
                    multiline
                    placeholder="متن خود را اینجا بنویسید…"
                    placeholderTextColor="#71717a"
                    onFocus={() => onSelectOverlay(ov.id)}
                    onChangeText={(txt) => onUpdateOverlay(ov.id, { text: txt })}
                    style={[styles.ovInput, { textAlign: isRtl ? 'right' : 'left' }]}
                  />

                  <View style={styles.timingToggle}>
                    <Pressable
                      onPress={() => onUpdateOverlay(ov.id, { alwaysVisible: true })}
                      style={[
                        styles.timingPill,
                        ov.alwaysVisible && styles.timingPillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.timingPillText,
                          ov.alwaysVisible && styles.timingPillTextActive,
                        ]}
                      >
                        همیشه
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => onUpdateOverlay(ov.id, { alwaysVisible: false })}
                      style={[
                        styles.timingPill,
                        !ov.alwaysVisible && styles.timingPillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.timingPillText,
                          !ov.alwaysVisible && styles.timingPillTextActive,
                        ]}
                      >
                        زمان دلخواه
                      </Text>
                    </Pressable>
                  </View>

                  {!ov.alwaysVisible && (
                    <View style={styles.timeRow}>
                      <TimeField
                        label="از"
                        value={ov.startTime}
                        disabled={disabled}
                        onCommit={(s) =>
                          onUpdateOverlay(ov.id, {
                            startTime: s,
                            endTime: Math.max(s + 0.5, ov.endTime),
                          })
                        }
                        onSetHere={() => {
                          const s = Number(currentTime.toFixed(1));
                          onUpdateOverlay(ov.id, {
                            startTime: s,
                            endTime: Math.max(s + 0.5, ov.endTime),
                          });
                        }}
                      />
                      <TimeField
                        label="تا"
                        value={ov.endTime}
                        disabled={disabled}
                        onCommit={(e) =>
                          onUpdateOverlay(ov.id, {
                            endTime: Math.max(ov.startTime + 0.5, e),
                          })
                        }
                        onSetHere={() => {
                          const e = Number(Math.max(ov.startTime + 0.5, currentTime).toFixed(1));
                          onUpdateOverlay(ov.id, { endTime: e });
                        }}
                      />
                    </View>
                  )}
                </Pressable>
              );
            })
          )}
        </View>
      ) : (
        <View style={styles.stack}>
          {/* Subtitle track switcher: اصلی | ترجمه */}
          <View style={styles.segment}>
            <Pressable
              onPress={() => setSubTrack('original')}
              style={[styles.segBtn, subTrack === 'original' && styles.segBtnActiveAmber]}
            >
              <Text
                style={[styles.segText, subTrack === 'original' && styles.segTextActive]}
              >
                زیرنویس اصلی
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setSubTrack('translation')}
              style={[styles.segBtn, subTrack === 'translation' && styles.segBtnActiveAmber]}
            >
              <Text
                style={[styles.segText, subTrack === 'translation' && styles.segTextActive]}
              >
                ترجمه زیرنویس
              </Text>
            </Pressable>
          </View>

          <View style={styles.subActionRow}>
            <Pressable
              onPress={() => onPickSubtitleFile(subTrack)}
              disabled={disabled}
              style={styles.uploadSubBtn}
            >
              <Text style={styles.uploadSubText}>آپلود فایل SRT / VTT / LRC</Text>
            </Pressable>
            {activeRaw.trim().length > 0 ? (
              <Pressable
                onPress={() => onActiveChange('')}
                disabled={disabled}
                style={styles.clearSubBtn}
              >
                <Text style={styles.clearSubText}>پاک کردن</Text>
              </Pressable>
            ) : null}
          </View>

          <TextInput
            value={activeRaw}
            editable={!disabled}
            multiline
            textAlignVertical="top"
            placeholder={
              subTrack === 'original'
                ? 'متن زیرنویس زمان‌دار (SRT / VTT / LRC) را اینجا پیست کنید…'
                : 'متن ترجمه زمان‌دار (SRT / VTT / LRC) را اینجا پیست کنید…'
            }
            placeholderTextColor="#71717a"
            onChangeText={(txt) => onActiveChange(txt)}
            style={styles.subTextarea}
          />

          {activeRaw.trim().length > 0 ? (
            <View
              style={[
                styles.statusBox,
                activeParsed.cues.length > 0 ? styles.statusOk : styles.statusErr,
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  activeParsed.cues.length > 0 ? styles.statusOkText : styles.statusErrText,
                ]}
              >
                {activeParsed.cues.length > 0
                  ? `✓ ${activeParsed.cues.length} خط زیرنویس (${activeParsed.format.toUpperCase()}) خوانده شد`
                  : activeParsed.warnings[0] ?? 'فرمت زمان‌بندی معتبر نیست.'}
              </Text>
            </View>
          ) : null}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 14,
    gap: 12,
    paddingBottom: 28,
  },
  stack: {
    gap: 10,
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
    minHeight: 40,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segBtnActive: {
    backgroundColor: '#38bdf8',
  },
  segBtnActiveAmber: {
    backgroundColor: '#fbbf24',
  },
  segText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 12,
    color: '#a1a1aa',
  },
  segTextActive: {
    color: '#090a0e',
  },
  addBtn: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(56,189,248,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 13,
    color: '#e0f2fe',
  },
  emptyHint: {
    fontFamily: 'Vazirmatn',
    fontSize: 12,
    color: '#71717a',
    textAlign: 'center',
    paddingVertical: 16,
  },
  ovCard: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  ovCardSelected: {
    borderColor: '#38bdf8',
    backgroundColor: 'rgba(56,189,248,0.06)',
  },
  ovHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ovTitle: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 12,
    color: '#d4d4d8',
  },
  delBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(244,63,94,0.16)',
  },
  delText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 11,
    color: '#fda4af',
  },
  ovInput: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(0,0,0,0.4)',
    color: '#f8fafc',
    fontFamily: 'Vazirmatn',
    fontSize: 13,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  timingToggle: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: 10,
    padding: 2,
    gap: 2,
  },
  timingPill: {
    flex: 1,
    minHeight: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timingPillActive: {
    backgroundColor: 'rgba(56,189,248,0.22)',
  },
  timingPillText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 11,
    color: '#a1a1aa',
  },
  timingPillTextActive: {
    color: '#7dd3fc',
  },
  timeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  timeField: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(0,0,0,0.4)',
    paddingHorizontal: 8,
    minHeight: 42,
  },
  timeLabel: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 11,
    color: '#a1a1aa',
  },
  timeInput: {
    flex: 1,
    color: '#bae6fd',
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 13,
    textAlign: 'center',
    writingDirection: 'ltr',
    paddingVertical: 4,
  },
  hereBtn: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  hereText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 10,
    color: '#e4e4e7',
  },
  subActionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  uploadSubBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(251,191,36,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadSubText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 12,
    color: '#fef08a',
  },
  clearSubBtn: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(244,63,94,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearSubText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 12,
    color: '#fda4af',
  },
  subTextarea: {
    minHeight: 140,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(0,0,0,0.4)',
    color: '#f8fafc',
    fontFamily: 'Vazirmatn',
    fontSize: 12,
    padding: 12,
    textAlign: 'right',
    lineHeight: 20,
  },
  statusBox: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
  },
  statusOk: {
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderColor: 'rgba(16,185,129,0.35)',
  },
  statusErr: {
    backgroundColor: 'rgba(244,63,94,0.12)',
    borderColor: 'rgba(244,63,94,0.35)',
  },
  statusText: {
    fontFamily: 'Vazirmatn-Bold',
    fontSize: 11,
    textAlign: 'right',
  },
  statusOkText: {
    color: '#6ee7b7',
  },
  statusErrText: {
    color: '#fda4af',
  },
});
