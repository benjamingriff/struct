import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function Sheet({ cancel, children }: { cancel: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent onRequestClose={cancel}>
      {/* The sheet comes first so VoiceOver starts on its content. Reversed, it still sits at the bottom. */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.veil}>
        <View onAccessibilityEscape={cancel} style={[s.sheet, { paddingBottom: Math.max(12, insets.bottom) }]}>
          <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" style={s.backdrop} onPress={cancel} />
      </KeyboardAvoidingView>
    </Modal>
  );
}
const s = StyleSheet.create({
  veil: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', flexDirection: 'column-reverse' },
  backdrop: { flex: 1 },
  sheet: { maxHeight: '90%', backgroundColor: '#101013', borderTopWidth: 1, borderColor: '#38343D', paddingHorizontal: 20 },
});
