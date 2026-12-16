import { Pressable, StyleSheet, View } from 'react-native';
import type { ChunkIcon } from '../domain/types.ts';
import { ChunkIconCircle } from './rows.tsx';
import { colors } from './theme.ts';

const lineup: ChunkIcon[] = ['laptop', 'bowl', 'mail', 'paw', 'pot', 'run', 'camera', 'video', 'star'];

/** The icon choices for a chunk or a block, used by settings and the block editor. */
export function IconChoices({ value, choose }: { value: ChunkIcon; choose: (icon: ChunkIcon) => void }) {
  return (
    <View style={s.lineup}>
      {lineup.map((key) => (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityLabel={key}
          accessibilityState={{ selected: value === key }}
          onPress={() => choose(key)}
          style={s.choice}
        >
          <View style={[s.ring, value === key && s.picked]}>
            <ChunkIconCircle block={{ icon: key }} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  lineup: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 14 },
  choice: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  ring: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  picked: { borderColor: colors.onDarkAccent },
});
