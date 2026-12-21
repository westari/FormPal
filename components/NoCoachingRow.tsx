/**
 * components/NoCoachingRow.tsx (round 16) The note under a search that found nothing (or an exercise with no camera coaching):
 * "No camera coaching for this one yet. You can still log it." and a button "Ask us to add it". After the tap: "Got it! Thanks for helping make FormPal better."
 * The request (name + date) is saved to the person's account data (lib/exerciseRequests.ts).
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import * as Haptics from '../lib/haptics';
import { requestExercise, NO_COACHING_NOTE, REQUEST_BUTTON, REQUEST_THANKS } from '../lib/exerciseRequests';

export function NoCoachingRow({ query }: { query: string }) {
  const [sent, setSent] = useState(false);
  useEffect(() => { setSent(false); }, [query]);
  return (
    <View style={s.wrap} testID="no-coaching">
      <Text style={s.note}>{sent ? REQUEST_THANKS : NO_COACHING_NOTE}</Text>
      {!sent ? (
        <Pressable
          style={s.btn} accessibilityRole="button" testID="ask-add-exercise"
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); void requestExercise(query); setSent(true); }}
        >
          <Text style={s.btnTxt}>{REQUEST_BUTTON}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: 18 },
  note: { fontSize: 14, fontWeight: '500', color: '#5f5f69', textAlign: 'center', lineHeight: 20 },
  btn: { marginTop: 12, height: 40, paddingHorizontal: 18, borderRadius: 20, backgroundColor: '#111114', alignItems: 'center', justifyContent: 'center' },
  btnTxt: { fontSize: 14, fontWeight: '700', color: '#ffffff', letterSpacing: -0.1 },
});
