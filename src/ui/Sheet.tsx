import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from './theme.ts';

export function Sheet({ title, cancel, children }: { title: string; cancel: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent onRequestClose={cancel}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.veil}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={cancel} />
        <View style={[s.sheet, { paddingBottom: Math.max(16, insets.bottom) }]}>
          <View style={s.bar}>
            <Pressable accessibilityRole="button" onPress={cancel}>
              <Text style={s.cancel}>Cancel</Text>
            </Pressable>
            <Text accessibilityRole="header" numberOfLines={1} style={s.title}>
              {title}
            </Text>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const s = StyleSheet.create({
  veil: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '90%', backgroundColor: '#101013', borderTopWidth: 1, borderColor: '#38343D', paddingHorizontal: 20 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  cancel: { paddingVertical: 16, fontFamily: fonts.semibold, fontSize: 15, color: colors.onDarkAccent },
  title: { flex: 1, color: '#fff', fontSize: 17, fontFamily: fonts.bold },
});
