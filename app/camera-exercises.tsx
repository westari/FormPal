/**
 * app/camera-exercises.tsx (round 16) "See all N": every exercise with live camera coaching, grouped by muscle, so people can check BEFORE paying.
 * Reads the one list in constants/cameraExercises.ts (the count is the real count). Opened from the paywall's link under "Live camera coaching on N exercises".
 */
import React, { useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SymbolView } from 'expo-symbols';
import { cameraExercisesByMuscle, cameraCoachingLine } from '../lib/cameraExerciseList';
import { cameraExerciseCount } from '../constants/cameraExercises';

export default function CameraExercisesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const groups = useMemo(() => cameraExercisesByMuscle(), []);
  const count = cameraExerciseCount();
  return (
    <View style={[s.root, { paddingTop: insets.top }]} testID="camera-exercises">
      <View style={s.head}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={s.back} accessibilityLabel="Back" testID="camera-exercises-back">
          <SymbolView name="chevron.left" size={17} tintColor="#111114" type="monochrome" style={{ width: 17, height: 17 }} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
        <Text style={s.title}>{count} camera exercises</Text>
        <Text style={s.sub}>{cameraCoachingLine(count)}</Text>
        {groups.map((g) => (
          <View key={g.key} style={{ marginTop: 26 }}>
            <Text style={s.group}>{g.label}</Text>
            <View style={s.card}>
              {g.names.map((n, i) => (
                <View key={n} style={[s.row, i > 0 && s.line]}>
                  <Text style={s.name}>{n}</Text>
                  <SymbolView name="camera.fill" size={14} tintColor="#8e8e96" type="monochrome" style={{ width: 14, height: 14 }} />
                </View>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#ffffff' },
  head: { height: 52, justifyContent: 'center', paddingHorizontal: 16 },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#f4f4f7', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 30, fontWeight: '800', letterSpacing: -0.8, color: '#111114', marginTop: 4 },
  sub: { fontSize: 15, lineHeight: 21, color: '#5f5f69', marginTop: 8 },
  group: { fontSize: 13, fontWeight: '700', letterSpacing: 0.6, color: '#8e8e96', textTransform: 'uppercase', marginBottom: 8 },
  card: { backgroundColor: '#f7f7fa', borderRadius: 18, paddingHorizontal: 16 },
  row: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(17,17,20,0.12)' },
  name: { fontSize: 16, fontWeight: '600', color: '#111114', letterSpacing: -0.2 },
});
