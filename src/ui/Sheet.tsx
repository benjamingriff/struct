import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function Sheet({ cancel, children }: { cancel: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent onRequestClose={cancel}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.veil}>
        {/* VoiceOver reads by position, so an accessible backdrop above the sheet would be read first. It dismisses with escape. */}
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={cancel} />
        <View onAccessibilityEscape={cancel} style={[s.sheet, { paddingBottom: Math.max(12, insets.bottom) }]}>
          <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const s = StyleSheet.create({
  veil: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '90%', backgroundColor: '#101013', borderTopWidth: 1, borderColor: '#38343D', paddingHorizontal: 20 },
});
