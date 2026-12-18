import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Whether the system asks for reduced motion, following changes while mounted. Call it once per screen. */
export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    // A change that arrives first is newer than the initial read.
    let changed = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => live && !changed && setReduce(on));
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => {
      changed = true;
      setReduce(on);
    });
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  return reduce;
}
