import { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import { resolveMediaUrl } from '../../utils/api';

const BAR_COUNT = 26;
const SPEED_OPTIONS = [1, 1.5, 2];

// Module-level singleton controller so only one voice note plays at a time
let currentActiveController = null;

export async function stopAllVoicePlayback() {
  if (currentActiveController) {
    try {
      await currentActiveController.pause();
    } catch {
      // Ignore cleanup errors
    }
    currentActiveController = null;
  }
}

const formatDuration = (totalSeconds) => {
  const safe = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
};

const normalizeWaveformBars = (rawBars, targetCount = BAR_COUNT) => {
  if (Array.isArray(rawBars) && rawBars.length > 0) {
    const out = [];
    for (let i = 0; i < targetCount; i++) {
      const idx = Math.min(rawBars.length - 1, Math.floor((i / targetCount) * rawBars.length));
      const val = Number(rawBars[idx]);
      out.push(Number.isFinite(val) ? Math.max(0.18, Math.min(1, val)) : 0.35);
    }
    return out;
  }
  const fallback = [];
  for (let i = 0; i < targetCount; i++) {
    const wave = 0.3 + 0.55 * Math.abs(Math.sin(i * 0.65 + 0.4));
    fallback.push(Number(wave.toFixed(2)));
  }
  return fallback;
};

export default function VoiceMessageBubble({
  messageId,
  audioUrl,
  duration = 0,
  waveform = [],
  isMe = false,
  isDark = false,
  isSending = false,
  timestamp = '',
  tickIconName = 'checkmark',
  tickColor = 'rgba(226, 232, 240, 0.78)',
}) {
  const resolvedUrl = resolveMediaUrl(audioUrl) || audioUrl;
  const bars = useMemo(() => normalizeWaveformBars(waveform, BAR_COUNT), [waveform]);

  const playerRef = useRef(null);
  const subscriptionRef = useRef(null);
  const waveformWidthRef = useRef(0);
  const isMountedRef = useRef(true);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [positionSec, setPositionSec] = useState(0);
  const [durationSec, setDurationSec] = useState(Math.max(1, Number(duration) || 0));
  const [speedIndex, setSpeedIndex] = useState(0);

  const playbackRate = SPEED_OPTIONS[speedIndex];

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (currentActiveController?.id === messageId) {
        currentActiveController = null;
      }
      if (subscriptionRef.current) {
        try {
          subscriptionRef.current.remove();
        } catch {
          // Ignore
        }
        subscriptionRef.current = null;
      }
      if (playerRef.current) {
        try {
          playerRef.current.pause();
          playerRef.current.remove();
        } catch {
          // Ignore cleanup errors
        }
        playerRef.current = null;
      }
    };
  }, [messageId]);

  useEffect(() => {
    if (duration > 0 && positionSec === 0) {
      setDurationSec(Math.max(1, Number(duration) || 0));
    }
  }, [duration, positionSec]);

  const handlePlaybackStatus = (status) => {
    if (!isMountedRef.current || !status) return;

    if (typeof status.duration === 'number' && status.duration > 0) {
      setDurationSec(status.duration);
    }
    if (typeof status.currentTime === 'number') {
      setPositionSec(status.currentTime);
    }
    setIsPlaying(Boolean(status.playing));

    if (status.isLoaded && !status.isBuffering) {
      setIsLoadingAudio(false);
    }

    if (status.didJustFinish) {
      setIsPlaying(false);
      setPositionSec(0);
      try {
        playerRef.current?.seekTo?.(0);
      } catch {
        // Ignore seek reset error
      }
      if (currentActiveController?.id === messageId) {
        currentActiveController = null;
      }
    }
  };

  const pauseThis = async () => {
    if (playerRef.current) {
      try {
        playerRef.current.pause();
      } catch {
        // Ignore pause errors
      }
    }
    if (isMountedRef.current) {
      setIsPlaying(false);
    }
  };

  const ensureLoadedAndPlay = async () => {
    if (isSending || !resolvedUrl) return;

    if (currentActiveController && currentActiveController.id !== messageId) {
      try {
        await currentActiveController.pause();
      } catch {
        // Ignore
      }
    }

    if (!playerRef.current) {
      setIsLoadingAudio(true);
      try {
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
          shouldPlayInBackground: false,
          interruptionMode: 'doNotMix',
        });

        const player = createAudioPlayer(resolvedUrl, { updateInterval: 70 });
        if (!isMountedRef.current) {
          player.remove();
          return;
        }
        playerRef.current = player;
        subscriptionRef.current = player.addListener('playbackStatusUpdate', handlePlaybackStatus);
        player.setPlaybackRate(playbackRate, 'high');
        player.play();
        currentActiveController = { id: messageId, pause: pauseThis };
        setIsPlaying(true);
        setIsLoadingAudio(false);
      } catch (err) {
        console.warn('Voice note playback failed:', err?.message || err);
        if (isMountedRef.current) {
          setIsLoadingAudio(false);
        }
      }
      return;
    }

    try {
      const player = playerRef.current;
      if (player.playing) {
        player.pause();
        setIsPlaying(false);
        if (currentActiveController?.id === messageId) {
          currentActiveController = null;
        }
      } else {
        const effectiveDur = player.duration > 0 ? player.duration : durationSec;
        if (player.currentTime >= effectiveDur - 0.15) {
          await player.seekTo(0);
        }
        player.setPlaybackRate(playbackRate, 'high');
        player.play();
        currentActiveController = { id: messageId, pause: pauseThis };
        setIsPlaying(true);
      }
    } catch (err) {
      console.warn('Toggle voice playback error:', err?.message || err);
    }
  };

  const handleCycleSpeed = () => {
    const nextIdx = (speedIndex + 1) % SPEED_OPTIONS.length;
    const nextRate = SPEED_OPTIONS[nextIdx];
    setSpeedIndex(nextIdx);
    if (playerRef.current) {
      try {
        playerRef.current.setPlaybackRate(nextRate, 'high');
      } catch {
        // Ignore rate error before load
      }
    }
  };

  const handleSeekPress = async (evt) => {
    if (isSending || !waveformWidthRef.current) return;
    const x = evt?.nativeEvent?.locationX ?? 0;
    const ratio = Math.max(0, Math.min(1, x / waveformWidthRef.current));
    const targetSec = ratio * durationSec;
    setPositionSec(targetSec);
    if (playerRef.current) {
      try {
        await playerRef.current.seekTo(targetSec);
      } catch {
        // Ignore seek errors
      }
    }
  };

  const progress = durationSec > 0 ? Math.max(0, Math.min(1, positionSec / durationSec)) : 0;
  const displaySeconds = isPlaying || positionSec > 0
    ? Math.max(0, Math.round(durationSec - positionSec))
    : Math.max(0, Math.round(duration || durationSec));

  const iosBlue = isDark ? '#0A84FF' : '#007AFF';
  const playCircleBg = isMe
    ? 'rgba(255, 255, 255, 0.24)'
    : isDark
      ? 'rgba(10, 132, 255, 0.2)'
      : 'rgba(0, 122, 255, 0.12)';
  const playIconColor = isMe ? '#FFFFFF' : iosBlue;
  const activeBarColor = isMe ? '#FFFFFF' : iosBlue;
  const inactiveBarColor = isMe
    ? 'rgba(255, 255, 255, 0.36)'
    : isDark
      ? 'rgba(148, 163, 184, 0.42)'
      : 'rgba(100, 116, 139, 0.34)';
  const secondaryTextColor = isMe
    ? 'rgba(255, 255, 255, 0.85)'
    : isDark
      ? '#94A3B8'
      : '#64748B';
  const speedPillBg = isMe
    ? 'rgba(255, 255, 255, 0.2)'
    : isDark
      ? 'rgba(255, 255, 255, 0.1)'
      : 'rgba(15, 23, 42, 0.08)';
  const speedPillTextColor = isMe ? '#FFFFFF' : isDark ? '#E2E8F0' : '#0F172A';

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <TouchableOpacity
          activeOpacity={0.8}
          disabled={isSending || isLoadingAudio}
          onPress={ensureLoadedAndPlay}
          style={[styles.playBtn, { backgroundColor: playCircleBg }]}
        >
          {isSending || isLoadingAudio ? (
            <ActivityIndicator size="small" color={playIconColor} />
          ) : (
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={18}
              color={playIconColor}
              style={!isPlaying ? { marginLeft: 2 } : null}
            />
          )}
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.9}
          style={styles.waveformTouch}
          onLayout={(e) => {
            waveformWidthRef.current = e.nativeEvent.layout.width;
          }}
          onPress={handleSeekPress}
        >
          <View style={styles.waveformRow}>
            {bars.map((amp, idx) => {
              const barFraction = (idx + 0.5) / bars.length;
              const isFilled = progress > 0 && barFraction <= progress;
              return (
                <View
                  key={idx}
                  style={[
                    styles.waveBar,
                    {
                      height: Math.max(5, Math.round(amp * 26)),
                      backgroundColor: isFilled ? activeBarColor : inactiveBarColor,
                    },
                  ]}
                />
              );
            })}
          </View>
        </TouchableOpacity>
      </View>

      <View style={styles.bottomRow}>
        <View style={styles.leftMeta}>
          <Text style={[styles.durationText, { color: secondaryTextColor }]}>
            {isSending ? 'Sending...' : formatDuration(displaySeconds)}
          </Text>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={handleCycleSpeed}
            style={[styles.speedPill, { backgroundColor: speedPillBg }]}
          >
            <Text style={[styles.speedPillText, { color: speedPillTextColor }]}>
              {playbackRate}x
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.rightMeta}>
          {timestamp ? (
            <Text style={[styles.timeText, { color: secondaryTextColor }]}>{timestamp}</Text>
          ) : null}
          {isMe ? (
            <Ionicons
              name={isSending ? 'time-outline' : tickIconName}
              size={13}
              color={isSending ? secondaryTextColor : tickColor}
              style={{ marginLeft: 3 }}
            />
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 224,
    paddingTop: 2,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waveformTouch: {
    flex: 1,
    height: 32,
    justifyContent: 'center',
  },
  waveformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 28,
  },
  waveBar: {
    width: 3,
    borderRadius: 2,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  leftMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  durationText: {
    fontSize: 11,
    fontWeight: '600',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontVariant: ['tabular-nums'],
  },
  speedPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  speedPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  rightMeta: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timeText: {
    fontSize: 10,
    fontWeight: '500',
  },
});
