import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import {
  useSharedValue,
  useAnimatedReaction,
  withTiming,
  runOnJS
} from 'react-native-reanimated';

export default function CountUpNumber({ targetValue = 0, duration = 1000, style }) {
  const safeTarget = Number.isFinite(Number(targetValue)) ? Number(targetValue) : 0;
  const [number, setNumber] = useState(safeTarget);
  const count = useSharedValue(safeTarget);

  useEffect(() => {
    count.value = withTiming(safeTarget, { duration }, (finished) => {
      if (finished) {
        runOnJS(setNumber)(safeTarget);
      }
    });
  }, [safeTarget, duration]);

  useAnimatedReaction(
    () => Math.floor(count.value),
    (current, previous) => {
      if (current !== previous) {
        runOnJS(setNumber)(current);
      }
    },
    []
  );

  return <Text style={style}>{number}</Text>;
}
