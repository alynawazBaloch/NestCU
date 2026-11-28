import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import Animated, { 
  useSharedValue, 
  useDerivedValue,
  withTiming,
  runOnJS
} from 'react-native-reanimated';

export default function CountUpNumber({ targetValue, duration = 1000, style }) {
  const [number, setNumber] = useState(0);
  const count = useSharedValue(0);

  useEffect(() => {
    count.value = withTiming(targetValue, { duration });
  }, [targetValue]);

  useDerivedValue(() => {
    runOnJS(setNumber)(Math.floor(count.value));
  });

  return <Text style={style}>{number}</Text>;
}
